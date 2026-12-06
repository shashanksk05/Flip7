import { afterEach, describe, expect, it } from 'vitest';
import { aid, call, startServer, waitFor, type Client } from './helpers.js';
import { MemoryStore } from '../src/store.js';

let servers: Awaited<ReturnType<typeof startServer>>[] = [];
afterEach(async () => {
  for (const s of servers) await s.stop();
  servers = [];
});
async function server(opts: Parameters<typeof startServer>[0] = {}) {
  const s = await startServer(opts);
  servers.push(s);
  return s;
}

async function room(s: Awaited<ReturnType<typeof startServer>>, count: number) {
  const host = await s.connect();
  const created = await call(host, 'room:create', { name: 'Host' });
  expect(created.ok).toBe(true);
  const clients: Client[] = [host];
  const sessions = [created];
  for (let i = 1; i < count; i++) {
    const c = await s.connect();
    const r = await call(c, 'room:join', { code: created.code.toLowerCase(), name: `Player ${i}` });
    expect(r.ok).toBe(true);
    clients.push(c);
    sessions.push(r);
  }
  return { code: created.code as string, clients, sessions };
}

/** Find the client whose decision the game is waiting for. */
function decider(clients: Client[]) {
  const g = clients[0].last().room.game!;
  const id = g.pending!.kind === 'turn' ? g.pending!.playerId : g.pending!.chooserId;
  return clients.find((c) => c.last().room.you === id)!;
}

describe('rooms', () => {
  it('two players can create, join, start and see the same table', async () => {
    const s = await server();
    const { clients } = await room(s, 2);
    await waitFor(() => clients[0].last()?.room.players.length === 2);
    const start = await call(clients[0], 'lobby:start', {});
    expect(start.ok).toBe(true);
    await waitFor(() => clients.every((c) => c.last().room.game));
    const v0 = clients[0].last().room.game!;
    const v1 = clients[1].last().room.game!;
    expect(v0.version).toBe(v1.version);
    expect(v0.drawCount + v0.players.reduce((a, p) => a + p.numbers.length + p.modifiers.length + p.actionsReceived.length + (p.secondChance ? 1 : 0), 0)).toBeLessThanOrEqual(94);
    // The draw pile itself is never sent.
    const raw = JSON.stringify(clients[1].last());
    expect(raw).not.toContain('drawPile');
    expect(raw).not.toContain('tokenHash');
    expect(raw).not.toContain('"stack"');
  });

  it('accepts ten players and rejects the eleventh', async () => {
    const s = await server();
    const { code } = await room(s, 10);
    const c = await s.connect();
    const r = await call(c, 'room:join', { code, name: 'Eleven' });
    expect(r).toMatchObject({ ok: false, code: 'FULL' });
  });

  it('rejects invalid codes, bad names and duplicate names', async () => {
    const s = await server();
    const { code } = await room(s, 1);
    const c = await s.connect();
    expect(await call(c, 'room:join', { code: 'ZZZZZZ', name: 'A' })).toMatchObject({ ok: false, code: 'NO_ROOM' });
    expect(await call(c, 'room:join', { code: 'bad!', name: 'A' })).toMatchObject({ ok: false, code: 'NO_ROOM' });
    expect(await call(c, 'room:join', { code, name: '   ' })).toMatchObject({ ok: false, code: 'BAD_NAME' });
    expect(await call(c, 'room:join', { code, name: 'host' })).toMatchObject({ ok: false, code: 'NAME_TAKEN' });
  });

  it('needs two players and only the host can start', async () => {
    const s = await server();
    const { clients } = await room(s, 1);
    expect(await call(clients[0], 'lobby:start', {})).toMatchObject({ ok: false, code: 'NOT_ENOUGH' });
    const c = await s.connect();
    await call(c, 'room:join', { code: clients[0].last().room.code, name: 'Two' });
    expect(await call(c, 'lobby:start', {})).toMatchObject({ ok: false, code: 'NOT_HOST' });
    const late = await s.connect();
    expect((await call(clients[0], 'lobby:start', {})).ok).toBe(true);
    expect(await call(late, 'room:join', { code: clients[0].last().room.code, name: 'Late' })).toMatchObject({ ok: false, code: 'STARTED' });
  });

  it('ready toggles and lobby leave are shared', async () => {
    const s = await server();
    const { clients } = await room(s, 3);
    await call(clients[1], 'lobby:ready', { ready: true });
    await waitFor(() => clients[0].last().room.players.find((p) => p.name === 'Player 1')?.ready);
    await call(clients[2], 'room:leave', {});
    await waitFor(() => clients[0].last().room.players.length === 2);
  });
});

describe('server-authoritative actions', () => {
  it('rejects wrong player, duplicates and stale versions', async () => {
    const s = await server();
    const { clients } = await room(s, 2);
    await call(clients[0], 'lobby:start', {});
    await waitFor(() => clients.every((c) => c.last().room.game));
    // If the deal started with a targeting decision, resolve it first.
    for (let i = 0; i < 5 && clients[0].last().room.game!.pending!.kind === 'target'; i++) {
      const d = decider(clients);
      const g = d.last().room.game!;
      const p = g.pending as { eligible: string[] };
      await call(d, 'game:action', { actionId: aid(), version: g.version, type: 'chooseTarget', targetId: p.eligible[0] });
      await waitFor(() => clients[0].last().room.game!.version > g.version);
    }
    const g = clients[0].last().room.game!;
    if (g.phase !== 'round') return; // extremely unlikely: round already over
    const d = decider(clients);
    const other = clients.find((c) => c !== d)!;
    const wrong = await call(other, 'game:action', { actionId: aid(), version: g.version, type: 'hit' });
    expect(wrong).toMatchObject({ ok: false, code: 'NOT_YOUR_TURN' });
    const stale = await call(d, 'game:action', { actionId: aid(), version: g.version - 1, type: 'hit' });
    expect(stale).toMatchObject({ ok: false, code: 'STALE' });
    const id = aid();
    const first = await call(d, 'game:action', { actionId: id, version: g.version, type: 'hit' });
    expect(first.ok).toBe(true);
    const dup = await call(d, 'game:action', { actionId: id, version: g.version + 1, type: 'hit' });
    expect(dup).toMatchObject({ ok: false, code: 'DUPLICATE' });
  });

  it('rate limits floods of messages', async () => {
    const s = await server();
    const { clients } = await room(s, 1);
    const results = await Promise.all(Array.from({ length: 60 }, () => call(clients[0], 'lobby:ready', { ready: true })));
    expect(results.some((r) => r.code === 'RATE_LIMIT')).toBe(true);
  });

  it('auto-plays when the turn timer expires', async () => {
    const s = await server({ turnMsOverride: 150 });
    const { clients } = await room(s, 2);
    await call(clients[0], 'lobby:start', {});
    // With nobody acting, timers drive the game forward on their own.
    await waitFor(() => (clients[0].last().room.game?.round ?? 0) >= 1 && clients[0].last().room.game!.phase !== 'round', 5000);
    expect(clients[0].last().events.length + clients[0].updates.length).toBeGreaterThan(1);
  });

  it('plays a whole two-player game to completion over sockets', async () => {
    const s = await server({ betweenRoundsMs: 50, rateBurst: 1000, ratePerSecond: 1000 });
    const { clients } = await room(s, 2);
    await call(clients[0], 'lobby:start', {});
    await waitFor(() => clients.every((c) => c.last().room.game));
    let guard = 0;
    while (clients[0].last().room.game!.phase !== 'gameOver') {
      if (++guard > 2000) throw new Error('game did not finish');
      const g = clients[0].last().room.game!;
      if (g.phase === 'roundOver') {
        await waitFor(() => clients[0].last().room.game!.version !== g.version, 3000);
        continue;
      }
      const d = decider(clients);
      const dv = d.last().room.game!;
      if (dv.version !== g.version) {
        await waitFor(() => clients[0].last().room.game!.version === d.last().room.game!.version);
        continue;
      }
      let res;
      if (dv.pending!.kind === 'target') {
        res = await call(d, 'game:action', { actionId: aid(), version: dv.version, type: 'chooseTarget', targetId: (dv.pending as { eligible: string[] }).eligible[0] });
      } else {
        const me = dv.players.find((p) => p.id === d.last().room.you)!;
        const type = me.canStay && me.numbers.length >= 3 ? 'stay' : 'hit';
        res = await call(d, 'game:action', { actionId: aid(), version: dv.version, type });
      }
      expect(res).toMatchObject({ ok: true });
      await waitFor(() => clients.every((c) => c.last().room.game!.version > dv.version));
    }
    const final = clients[1].last().room.game!;
    const best = Math.max(...final.players.map((p) => p.total));
    expect(best).toBeGreaterThanOrEqual(200);
    expect(final.players.find((p) => p.id === final.winnerId)!.total).toBe(best);
    expect(clients[0].last().room.status).toBe('finished');
    expect(s.store.rounds.length).toBe(final.round);
    // Host can return everyone to the lobby for another game.
    expect((await call(clients[0], 'game:playAgain', {})).ok).toBe(true);
    await waitFor(() => clients[1].last().room.status === 'lobby');
  }, 60_000);
});

describe('connections', () => {
  it('a player can reconnect to the same seat with their token; bad tokens fail', async () => {
    const s = await server();
    const { clients, sessions, code } = await room(s, 2);
    await call(clients[0], 'lobby:start', {});
    await waitFor(() => clients[1].last().room.game);
    clients[1].disconnect();
    await waitFor(() => clients[0].last().room.players.find((p) => p.id === sessions[1].playerId)?.connected === false);
    const again = await s.connect();
    expect(await call(again, 'room:resume', { code, playerId: sessions[1].playerId, token: 'nope' })).toMatchObject({ ok: false, code: 'BAD_SESSION' });
    expect((await call(again, 'room:resume', { code, playerId: sessions[1].playerId, token: sessions[1].token })).ok).toBe(true);
    await waitFor(() => again.last()?.room.game);
    expect(again.last().room.you).toBe(sessions[1].playerId);
    await waitFor(() => clients[0].last().room.players.find((p) => p.id === sessions[1].playerId)?.connected === true);
  });

  it('a duplicate connection replaces the older tab', async () => {
    const s = await server();
    const { clients, sessions, code } = await room(s, 2);
    let replaced = false;
    clients[1].on('session:replaced', () => (replaced = true));
    const tab2 = await s.connect();
    expect((await call(tab2, 'room:resume', { code, playerId: sessions[1].playerId, token: sessions[1].token })).ok).toBe(true);
    await waitFor(() => replaced);
    expect(await call(clients[1], 'lobby:ready', { ready: true })).toMatchObject({ ok: false });
  });

  it('migrates host after the host stays disconnected', async () => {
    const s = await server({ hostGraceMs: 100, sweepMs: 50 });
    const { clients, sessions } = await room(s, 3);
    await call(clients[0], 'lobby:start', {});
    clients[0].disconnect();
    await waitFor(() => clients[1].last().room.hostId === sessions[1].playerId, 3000);
    expect(clients[1].last().room.game).not.toBeNull();
  });

  it('host leaving the lobby hands host to the next player', async () => {
    const s = await server();
    const { clients, sessions } = await room(s, 2);
    await call(clients[0], 'room:leave', {});
    await waitFor(() => clients[1].last().room.hostId === sessions[1].playerId);
  });

  it('a player leaving mid-game keeps the game going for the rest', async () => {
    const s = await server();
    const { clients, sessions } = await room(s, 3);
    await call(clients[0], 'lobby:start', {});
    await waitFor(() => clients[2].last().room.game);
    await call(clients[2], 'room:leave', {});
    await waitFor(() => clients[0].last().room.game!.players.find((p) => p.id === sessions[2].playerId)?.left);
    expect(clients[0].last().room.status).toBe('playing');
  });

  it('recovers rooms and games after a server restart', async () => {
    const store = new MemoryStore();
    const s1 = await startServer({ store });
    const { clients, sessions, code } = await room(s1, 2);
    await call(clients[0], 'lobby:start', {});
    await waitFor(() => clients[0].last().room.game);
    const before = clients[0].last().room.game!;
    await s1.stop();

    const s2 = await server({ store });
    expect(s2.restored).toBe(1);
    const c = await s2.connect();
    expect((await call(c, 'room:resume', { code, playerId: sessions[0].playerId, token: sessions[0].token })).ok).toBe(true);
    const after = await waitFor(() => c.last()?.room.game);
    expect(after.version).toBe(before.version);
    expect(after.players.map((p) => p.numbers)).toEqual(before.players.map((p) => p.numbers));
    expect(after.drawCount).toBe(before.drawCount);
  });
});
