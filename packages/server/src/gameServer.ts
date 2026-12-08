import type { Server, Socket } from 'socket.io';
import {
  applyAction,
  createGame,
  GameError,
  MAX_PLAYERS,
  MIN_PLAYERS,
  publicView,
  TURN_SECONDS_OPTIONS,
  type ClientToServer,
  type GameAction,
  type GameEvent,
  type RoomView,
  type ServerToClient,
} from '@vault/engine';
import {
  Bucket,
  hashToken,
  KeyedLimiter,
  newId,
  newRoomCode,
  newToken,
  normalizeCode,
  normalizeName,
  secureRng,
  tokenMatches,
} from './security.js';
import type { Store } from './store.js';
import type { RoomPlayer, RoomRecord } from './types.js';

type IO = Server<ClientToServer, ServerToClient>;
type Sock = Socket<ClientToServer, ServerToClient>;

export interface GameServerOptions {
  /** Grace period before a disconnected host loses host status. */
  hostGraceMs?: number;
  /** Lobby players disconnected for longer than this are removed. */
  lobbyDropMs?: number;
  /** Decision timer for a disconnected player. */
  disconnectedTurnMs?: number;
  /** Pause between rounds before the next one starts automatically. */
  betweenRoundsMs?: number;
  /** Rooms with nobody connected are closed after this long. */
  idleRoomMs?: number;
  /** Scale all timers (tests). */
  turnMsOverride?: number;
  /** Housekeeping interval. */
  sweepMs?: number;
  /** Per-socket message budget: burst size and refill per second. */
  rateBurst?: number;
  ratePerSecond?: number;
}

interface LiveRoom extends RoomRecord {
  timer: NodeJS.Timeout | null;
  deadline: number | null;
  timerPlayerId: string | null;
  timerSeconds: number;
  timerKey: string | null;
  recentActionIds: string[];
  saveChain: Promise<void>;
}

interface SockData {
  roomId?: string;
  playerId?: string;
}

export class GameServer {
  rooms = new Map<string, LiveRoom>();
  private byCode = new Map<string, string>();
  /** playerId -> socket id currently bound to that seat. */
  private sockets = new Map<string, string>();
  private joinLimiter = new KeyedLimiter(20, 0.3);
  private opts: Required<GameServerOptions>;
  private housekeeping: NodeJS.Timeout;

  constructor(
    private io: IO,
    private store: Store,
    opts: GameServerOptions = {},
  ) {
    this.opts = {
      hostGraceMs: 30_000,
      lobbyDropMs: 120_000,
      disconnectedTurnMs: 15_000,
      betweenRoundsMs: 20_000,
      idleRoomMs: 6 * 3600_000,
      turnMsOverride: 0,
      sweepMs: 5_000,
      rateBurst: 15,
      ratePerSecond: 6,
      ...opts,
    };
    io.on('connection', (s) => this.onConnection(s));
    this.housekeeping = setInterval(() => this.sweep(), this.opts.sweepMs);
    this.housekeeping.unref();
  }

  /** Restore rooms persisted before a restart. */
  async restore() {
    const records = await this.store.loadActiveRooms();
    for (const r of records) {
      const live: LiveRoom = {
        ...r,
        players: r.players.map((p) => ({ ...p, connected: false, disconnectedAt: Date.now() })),
        timer: null,
        deadline: null,
        timerPlayerId: null,
        timerSeconds: 0,
        timerKey: null,
        recentActionIds: [],
        saveChain: Promise.resolve(),
      };
      this.rooms.set(live.id, live);
      this.byCode.set(live.code, live.id);
      this.armTimer(live);
    }
    return records.length;
  }

  stop() {
    clearInterval(this.housekeeping);
    for (const r of this.rooms.values()) if (r.timer) clearTimeout(r.timer);
  }

  /** Wait for pending writes (used on shutdown and in tests). */
  async flush() {
    await Promise.all([...this.rooms.values()].map((r) => r.saveChain));
  }

  // -------------------------------------------------------------------------
  // Socket wiring
  // -------------------------------------------------------------------------

  private onConnection(sock: Sock) {
    const bucket = new Bucket(this.opts.rateBurst, this.opts.ratePerSecond);
    const ip =
      (sock.handshake.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim() || sock.handshake.address;
    const data = sock.data as SockData;

    const guard = <A extends unknown[]>(fn: (...args: A) => void) =>
      (...args: A) => {
        const ack = args[args.length - 1];
        const reply = typeof ack === 'function' ? (ack as (r: unknown) => void) : () => {};
        if (!bucket.take()) return reply({ ok: false, error: 'Slow down a little.', code: 'RATE_LIMIT' });
        try {
          fn(...args);
        } catch (e) {
          if (e instanceof GameError) return reply({ ok: false, error: e.message, code: e.code });
          console.error('[server] handler error', e);
          reply({ ok: false, error: 'Something went wrong.', code: 'SERVER' });
        }
      };

    sock.on('room:create', guard((p, ack) => {
      if (!this.joinLimiter.take(ip)) return ack({ ok: false, error: 'Too many attempts. Try again in a minute.', code: 'RATE_LIMIT' });
      const name = normalizeName(p?.name);
      if (!name) return ack({ ok: false, error: 'Enter a nickname (1-16 characters).', code: 'BAD_NAME' });
      this.detach(sock);
      let code = newRoomCode();
      while (this.byCode.has(code)) code = newRoomCode();
      const token = newToken();
      const player = this.newPlayer(name, 0, token);
      const room: LiveRoom = {
        id: newId('room'),
        code,
        hostId: player.id,
        status: 'lobby',
        settings: { turnSeconds: 45 },
        players: [player],
        gameId: null,
        game: null,
        continueVotes: [],
        createdAt: Date.now(),
        updatedAt: Date.now(),
        timer: null,
        deadline: null,
        timerPlayerId: null,
        timerSeconds: 0,
        timerKey: null,
        recentActionIds: [],
        saveChain: Promise.resolve(),
      };
      this.rooms.set(room.id, room);
      this.byCode.set(code, room.id);
      this.bind(sock, room, player);
      ack({ ok: true, code, playerId: player.id, token });
      this.commit(room, []);
    }));

    sock.on('room:join', guard((p, ack) => {
      if (!this.joinLimiter.take(ip)) return ack({ ok: false, error: 'Too many attempts. Try again in a minute.', code: 'RATE_LIMIT' });
      const name = normalizeName(p?.name);
      if (!name) return ack({ ok: false, error: 'Enter a nickname (1-16 characters).', code: 'BAD_NAME' });
      const code = normalizeCode(p?.code);
      const room = code ? this.roomByCode(code) : null;
      if (!room || room.status === 'closed') return ack({ ok: false, error: 'No room with that code.', code: 'NO_ROOM' });
      if (room.status !== 'lobby') return ack({ ok: false, error: 'That game has already started.', code: 'STARTED' });
      const seated = room.players.filter((x) => !x.left);
      if (seated.length >= MAX_PLAYERS) return ack({ ok: false, error: 'That room is full (10 players).', code: 'FULL' });
      if (seated.some((x) => x.name.toLowerCase() === name.toLowerCase()))
        return ack({ ok: false, error: 'Someone in the room already uses that nickname.', code: 'NAME_TAKEN' });
      this.detach(sock);
      const token = newToken();
      const player = this.newPlayer(name, seated.length, token);
      room.players.push(player);
      this.bind(sock, room, player);
      ack({ ok: true, code: room.code, playerId: player.id, token });
      this.commit(room, []);
    }));

    sock.on('room:resume', guard((p, ack) => {
      if (!this.joinLimiter.take(ip)) return ack({ ok: false, error: 'Too many attempts.', code: 'RATE_LIMIT' });
      const code = normalizeCode(p?.code);
      const room = code ? this.roomByCode(code) : null;
      const player = room?.players.find((x) => x.id === p?.playerId);
      if (!room || !player || typeof p?.token !== 'string' || !tokenMatches(p.token, player.tokenHash) || player.left) {
        return ack({ ok: false, error: 'That session is no longer valid.', code: 'BAD_SESSION' });
      }
      this.detach(sock);
      this.bind(sock, room, player);
      ack({ ok: true });
      this.commit(room, []);
    }));

    sock.on('room:leave', guard((_p, ack) => {
      const ctx = this.ctx(sock);
      if (!ctx) return ack({ ok: true });
      this.leave(ctx.room, ctx.player);
      this.sockets.delete(ctx.player.id);
      data.roomId = data.playerId = undefined;
      sock.leave(ctx.room.id);
      ack({ ok: true });
    }));

    sock.on('lobby:ready', guard((p, ack) => {
      const { room, player } = this.require(sock);
      if (room.status !== 'lobby') return ack({ ok: false, error: 'Game already started.' });
      player.ready = !!p?.ready;
      ack({ ok: true });
      this.commit(room, []);
    }));

    sock.on('lobby:settings', guard((p, ack) => {
      const { room, player } = this.require(sock);
      if (room.hostId !== player.id) return ack({ ok: false, error: 'Only the host can change settings.' });
      if (room.status !== 'lobby') return ack({ ok: false, error: 'Game already started.' });
      const t = Number(p?.turnSeconds);
      if (!(TURN_SECONDS_OPTIONS as readonly number[]).includes(t)) return ack({ ok: false, error: 'Invalid timer.' });
      room.settings.turnSeconds = t;
      ack({ ok: true });
      this.commit(room, []);
    }));

    sock.on('lobby:start', guard((_p, ack) => {
      const { room, player } = this.require(sock);
      if (room.hostId !== player.id) return ack({ ok: false, error: 'Only the host can start the game.', code: 'NOT_HOST' });
      if (room.status !== 'lobby') return ack({ ok: false, error: 'Game already started.' });
      const seated = room.players.filter((x) => !x.left);
      if (seated.length < MIN_PLAYERS) return ack({ ok: false, error: 'Waiting for at least one more player.', code: 'NOT_ENOUGH' });
      const { state, events } = createGame(seated.map((x) => ({ id: x.id, name: x.name })), secureRng);
      room.game = state;
      room.gameId = newId('game');
      room.status = 'playing';
      room.continueVotes = [];
      ack({ ok: true });
      this.commit(room, events);
    }));

    sock.on('game:action', guard((p, ack) => {
      const { room, player } = this.require(sock);
      if (!room.game || room.status === 'lobby') return ack({ ok: false, error: 'No game in progress.' });
      if (typeof p?.actionId !== 'string' || p.actionId.length > 64) return ack({ ok: false, error: 'Bad request.' });
      // Replay / double-click protection.
      if (room.recentActionIds.includes(p.actionId)) return ack({ ok: false, error: 'Already received.', code: 'DUPLICATE' });
      room.recentActionIds.push(p.actionId);
      if (room.recentActionIds.length > 300) room.recentActionIds.splice(0, 100);
      if (p.version !== room.game.version) {
        return ack({ ok: false, error: 'The table changed. Try again.', code: 'STALE' });
      }
      if (p.type === 'continue') {
        if (room.game.phase !== 'roundOver') return ack({ ok: false, error: 'Round still in progress.' });
        if (!room.continueVotes.includes(player.id)) room.continueVotes.push(player.id);
        ack({ ok: true });
        const waiting = room.players.filter((x) => !x.left && x.connected && !room.continueVotes.includes(x.id));
        if (waiting.length === 0) this.apply(room, { type: 'nextRound' });
        else this.commit(room, []);
        return;
      }
      let action: GameAction;
      if (p.type === 'hit') action = { type: 'hit', playerId: player.id };
      else if (p.type === 'stay') action = { type: 'stay', playerId: player.id };
      else if (p.type === 'chooseTarget' && typeof p.targetId === 'string')
        action = { type: 'chooseTarget', playerId: player.id, targetId: p.targetId };
      else return ack({ ok: false, error: 'Unknown action.' });
      this.apply(room, action); // throws GameError on illegal moves
      ack({ ok: true });
    }));

    sock.on('game:playAgain', guard((_p, ack) => {
      const { room, player } = this.require(sock);
      if (room.hostId !== player.id) return ack({ ok: false, error: 'Only the host can start a new game.' });
      if (room.game?.phase !== 'gameOver') return ack({ ok: false, error: 'The game is not over yet.' });
      this.persistFinished(room);
      room.status = 'lobby';
      room.game = null;
      room.gameId = null;
      room.continueVotes = [];
      room.players = room.players.filter((x) => !x.left);
      room.players.forEach((x, i) => {
        x.seat = i;
        x.ready = false;
      });
      ack({ ok: true });
      this.commit(room, []);
    }));

    sock.on('disconnect', () => {
      const ctx = this.ctx(sock);
      if (!ctx) return;
      if (this.sockets.get(ctx.player.id) === sock.id) {
        this.sockets.delete(ctx.player.id);
        ctx.player.connected = false;
        ctx.player.disconnectedAt = Date.now();
        this.commit(ctx.room, []);
      }
    });
  }

  // -------------------------------------------------------------------------
  // Helpers
  // -------------------------------------------------------------------------

  private newPlayer(name: string, seat: number, token: string): RoomPlayer {
    return {
      id: newId('p'),
      name,
      seat,
      tokenHash: hashToken(token),
      connected: true,
      ready: false,
      left: false,
      joinedAt: Date.now(),
      disconnectedAt: null,
    };
  }

  private roomByCode(code: string) {
    const id = this.byCode.get(code);
    return id ? (this.rooms.get(id) ?? null) : null;
  }

  private ctx(sock: Sock) {
    const d = sock.data as SockData;
    if (!d.roomId || !d.playerId) return null;
    const room = this.rooms.get(d.roomId);
    const player = room?.players.find((p) => p.id === d.playerId);
    if (!room || !player) return null;
    return { room, player };
  }

  private require(sock: Sock) {
    const c = this.ctx(sock);
    if (!c) throw new GameError('UNKNOWN_PLAYER', 'You are not in a room.');
    if (this.sockets.get(c.player.id) !== sock.id) throw new GameError('UNKNOWN_PLAYER', 'This tab was replaced by another one.');
    return c;
  }

  /** Bind a socket to a seat, replacing any older connection for that seat. */
  private bind(sock: Sock, room: LiveRoom, player: RoomPlayer) {
    const prev = this.sockets.get(player.id);
    if (prev && prev !== sock.id) {
      const old = this.io.sockets.sockets.get(prev);
      if (old) {
        old.emit('session:replaced');
        (old.data as SockData).roomId = undefined;
        (old.data as SockData).playerId = undefined;
        old.leave(room.id);
      }
    }
    this.sockets.set(player.id, sock.id);
    const d = sock.data as SockData;
    d.roomId = room.id;
    d.playerId = player.id;
    sock.join(room.id);
    player.connected = true;
    player.disconnectedAt = null;
  }

  /** Unbind a socket from whatever room it was in (switching rooms). */
  private detach(sock: Sock) {
    const c = this.ctx(sock);
    if (!c) return;
    if (this.sockets.get(c.player.id) === sock.id) {
      this.sockets.delete(c.player.id);
      c.player.connected = false;
      c.player.disconnectedAt = Date.now();
      this.commit(c.room, []);
    }
    sock.leave(c.room.id);
    (sock.data as SockData).roomId = undefined;
    (sock.data as SockData).playerId = undefined;
  }

  private leave(room: LiveRoom, player: RoomPlayer) {
    if (room.status === 'lobby') {
      room.players = room.players.filter((p) => p.id !== player.id);
      room.players.forEach((p, i) => (p.seat = i));
    } else {
      player.left = true;
      player.connected = false;
    }
    if (room.hostId === player.id) this.migrateHost(room);
    if (room.players.filter((p) => !p.left).length === 0) {
      this.close(room);
      return;
    }
    if (room.game && room.status === 'playing') {
      this.apply(room, { type: 'leave', playerId: player.id });
    } else {
      this.commit(room, []);
    }
  }

  private migrateHost(room: LiveRoom) {
    const candidates = room.players
      .filter((p) => !p.left && p.id !== room.hostId)
      .sort((a, b) => Number(b.connected) - Number(a.connected) || a.joinedAt - b.joinedAt);
    if (candidates[0]) room.hostId = candidates[0].id;
  }

  private close(room: LiveRoom) {
    if (room.timer) clearTimeout(room.timer);
    room.status = 'closed';
    this.rooms.delete(room.id);
    this.byCode.delete(room.code);
    room.saveChain = room.saveChain.then(() => this.store.saveRoom(this.record(room))).catch((e) => console.error('[db]', e));
  }

  /** Run an engine action, then persist and broadcast. */
  private apply(room: LiveRoom, action: GameAction) {
    if (!room.game) return;
    const before = room.game.phase;
    const { state, events } = applyAction(room.game, action, secureRng);
    room.game = state;
    if (state.phase !== 'roundOver') room.continueVotes = [];
    if (before !== 'roundOver' && state.phase !== 'round' && state.lastRound && room.gameId) {
      const gid = room.gameId;
      const res = state.lastRound;
      room.saveChain = room.saveChain.then(() => this.store.saveRound(gid, res)).catch((e) => console.error('[db]', e));
    }
    if (state.phase === 'gameOver') room.status = 'finished';
    if (state.phase === 'gameOver' && before !== 'gameOver') this.persistFinished(room);
    this.commit(room, events);
  }

  private persistFinished(room: LiveRoom) {
    const rec = this.record(room);
    room.saveChain = room.saveChain.then(() => this.store.saveGameFinished(rec)).catch((e) => console.error('[db]', e));
  }

  private record(room: LiveRoom): RoomRecord {
    return {
      id: room.id,
      code: room.code,
      hostId: room.hostId,
      status: room.status,
      settings: room.settings,
      players: room.players,
      gameId: room.gameId,
      game: room.game,
      continueVotes: room.continueVotes,
      createdAt: room.createdAt,
      updatedAt: room.updatedAt,
    };
  }

  /** Persist (serialized per room), re-arm the timer and broadcast. */
  private commit(room: LiveRoom, events: GameEvent[]) {
    room.updatedAt = Date.now();
    this.armTimer(room);
    const snapshot = structuredClone(this.record(room));
    room.saveChain = room.saveChain
      .then(() => this.store.saveRoom(snapshot))
      .catch((e) => console.error('[db] save failed', e));
    this.broadcast(room, events);
  }

  private broadcast(room: LiveRoom, events: GameEvent[]) {
    const game = room.game ? publicView(room.game) : null;
    for (const p of room.players) {
      const sid = this.sockets.get(p.id);
      if (!sid) continue;
      const sock = this.io.sockets.sockets.get(sid);
      if (!sock) continue;
      sock.emit('room:update', { room: this.view(room, p.id, game), events });
    }
  }

  private view(room: LiveRoom, you: string, game: RoomView['game']): RoomView {
    return {
      code: room.code,
      status: room.status === 'closed' ? 'finished' : room.status,
      hostId: room.hostId,
      you,
      settings: room.settings,
      players: room.players.map((p) => ({
        id: p.id,
        name: p.name,
        seat: p.seat,
        connected: p.connected,
        ready: p.ready,
        isHost: p.id === room.hostId,
        left: p.left,
      })),
      game,
      timer: room.deadline ? { deadline: room.deadline, playerId: room.timerPlayerId, seconds: room.timerSeconds } : null,
      continueVotes: room.continueVotes,
      serverTime: Date.now(),
    };
  }

  /** (Re)start the decision or between-round timer for the room. */
  private armTimer(room: LiveRoom) {
    const g = room.game;
    let key: string | null = null;
    let ms = 0;
    let who: string | null = null;
    if (g && g.phase === 'round' && g.pending) {
      who = g.pending.kind === 'turn' ? g.pending.playerId : g.pending.chooserId;
      const p = room.players.find((x) => x.id === who);
      const base = this.opts.turnMsOverride || room.settings.turnSeconds * 1000;
      ms = p && !p.connected ? Math.min(base, this.opts.disconnectedTurnMs) : base;
      key = `${g.version}:${who}:${p?.connected}`;
    } else if (g && g.phase === 'roundOver') {
      ms = this.opts.betweenRoundsMs;
      key = `${g.version}:between`;
    }
    if (key === room.timerKey && room.timer) return; // same decision, keep the running timer
    if (room.timer) clearTimeout(room.timer);
    room.timer = null;
    room.deadline = null;
    room.timerPlayerId = null;
    room.timerKey = key;
    if (!key || !g) return;
    room.deadline = Date.now() + ms;
    room.timerPlayerId = who;
    room.timerSeconds = Math.round(ms / 1000);
    const version = g.version;
    room.timer = setTimeout(() => {
      room.timer = null;
      if (!room.game || room.game.version !== version) return;
      try {
        if (room.game.phase === 'roundOver') this.apply(room, { type: 'nextRound' });
        else if (room.game.phase === 'round') this.apply(room, { type: 'timeout' });
      } catch (e) {
        console.error('[timer]', e);
      }
    }, ms);
    room.timer.unref?.();
  }

  /** Periodic housekeeping: host migration, lobby cleanup, idle rooms. */
  private sweep() {
    const now = Date.now();
    for (const room of [...this.rooms.values()]) {
      const host = room.players.find((p) => p.id === room.hostId);
      if (host && !host.connected && host.disconnectedAt && now - host.disconnectedAt > this.opts.hostGraceMs) {
        const before = room.hostId;
        this.migrateHost(room);
        if (room.hostId !== before) this.commit(room, []);
      }
      if (room.status === 'lobby') {
        const stale = room.players.filter((p) => !p.connected && p.disconnectedAt && now - p.disconnectedAt > this.opts.lobbyDropMs);
        for (const p of stale) this.leave(room, p);
        if (!this.rooms.has(room.id)) continue;
      }
      const anyone = room.players.some((p) => p.connected);
      if (!anyone && now - room.updatedAt > this.opts.idleRoomMs) this.close(room);
    }
  }
}
