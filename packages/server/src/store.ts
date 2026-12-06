import { mkdir, readFile, readdir, rm, writeFile, rename } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import type { RoundResult } from '@vault/engine';
import type { RoomRecord } from './types.js';

/**
 * Persistence for rooms and games. The in-memory room is authoritative while
 * the process runs; every change is written here so a restart (or a free-tier
 * host waking from sleep) can restore all live rooms.
 */
export interface Store {
  init(): Promise<void>;
  loadActiveRooms(): Promise<RoomRecord[]>;
  saveRoom(r: RoomRecord): Promise<void>;
  saveRound(gameId: string, result: RoundResult): Promise<void>;
  saveGameFinished(r: RoomRecord): Promise<void>;
  close(): Promise<void>;
}

const ACTIVE_WINDOW_MS = 24 * 3600_000;

/** In-process store, used by tests (shared instance simulates a restart). */
export class MemoryStore implements Store {
  rooms = new Map<string, string>();
  rounds: { gameId: string; result: RoundResult }[] = [];
  async init() {}
  async loadActiveRooms() {
    return [...this.rooms.values()].map((s) => JSON.parse(s) as RoomRecord).filter((r) => r.status !== 'closed');
  }
  async saveRoom(r: RoomRecord) {
    this.rooms.set(r.id, JSON.stringify(r));
  }
  async saveRound(gameId: string, result: RoundResult) {
    this.rounds.push({ gameId, result });
  }
  async saveGameFinished() {}
  async close() {}
}

/** JSON files on disk: zero-setup persistence for local development. */
export class FileStore implements Store {
  constructor(private dir: string) {}
  async init() {
    await mkdir(join(this.dir, 'rooms'), { recursive: true });
  }
  async loadActiveRooms() {
    const out: RoomRecord[] = [];
    for (const f of await readdir(join(this.dir, 'rooms'))) {
      if (!f.endsWith('.json')) continue;
      try {
        const r = JSON.parse(await readFile(join(this.dir, 'rooms', f), 'utf8')) as RoomRecord;
        if (r.status !== 'closed' && Date.now() - r.updatedAt < ACTIVE_WINDOW_MS) out.push(r);
      } catch {
        /* ignore corrupt file */
      }
    }
    return out;
  }
  async saveRoom(r: RoomRecord) {
    const file = join(this.dir, 'rooms', `${r.id}.json`);
    if (r.status === 'closed') {
      await rm(file, { force: true });
      return;
    }
    const tmp = `${file}.tmp`;
    await writeFile(tmp, JSON.stringify(r));
    await rename(tmp, file);
  }
  async saveRound() {}
  async saveGameFinished() {}
  async close() {}
}

const here = dirname(fileURLToPath(import.meta.url));

export class PgStore implements Store {
  private pool: pg.Pool;
  constructor(url: string) {
    const local = /localhost|127\.0\.0\.1/.test(url);
    this.pool = new pg.Pool({
      connectionString: url,
      max: 5,
      ssl: local || /sslmode=disable/.test(url) ? undefined : { rejectUnauthorized: false },
      idleTimeoutMillis: 30_000,
    });
    // Serverless Postgres (Neon) may drop idle connections; never crash on that.
    this.pool.on('error', (e) => console.error('[db] idle client error', e.message));
  }

  async init() {
    const sql = readFileSync(join(here, '..', 'migrations', '001_init.sql'), 'utf8');
    await this.pool.query(sql);
  }

  async loadActiveRooms(): Promise<RoomRecord[]> {
    const { rows: rooms } = await this.pool.query(
      `SELECT * FROM rooms WHERE status IN ('lobby','playing','finished') AND updated_at > now() - interval '24 hours'`,
    );
    const out: RoomRecord[] = [];
    for (const r of rooms) {
      const { rows: players } = await this.pool.query('SELECT * FROM room_players WHERE room_id=$1 ORDER BY seat', [r.id]);
      const settings = r.settings ?? {};
      let game = null;
      if (settings.gameId) {
        const { rows } = await this.pool.query('SELECT state FROM game_states WHERE game_id=$1', [settings.gameId]);
        game = rows[0]?.state ?? null;
      }
      out.push({
        id: r.id,
        code: r.code,
        hostId: r.host_player_id,
        status: r.status,
        settings: { turnSeconds: settings.turnSeconds ?? 45 },
        players: players.map((p) => ({
          id: p.id,
          name: p.display_name,
          seat: p.seat,
          tokenHash: p.token_hash,
          connected: false,
          ready: p.ready,
          left: p.left_game,
          joinedAt: new Date(p.joined_at).getTime(),
          disconnectedAt: null,
        })),
        gameId: settings.gameId ?? null,
        game,
        continueVotes: [],
        createdAt: new Date(r.created_at).getTime(),
        updatedAt: new Date(r.updated_at).getTime(),
      });
    }
    return out;
  }

  async saveRoom(r: RoomRecord) {
    const c = await this.pool.connect();
    try {
      await c.query('BEGIN');
      await c.query(
        `INSERT INTO rooms (id, code, host_player_id, status, max_players, settings, created_at, updated_at)
         VALUES ($1,$2,$3,$4,10,$5,to_timestamp($6/1000.0),now())
         ON CONFLICT (id) DO UPDATE SET host_player_id=$3, status=$4, settings=$5, updated_at=now()`,
        [r.id, r.code, r.hostId, r.status, { turnSeconds: r.settings.turnSeconds, gameId: r.gameId }, r.createdAt],
      );
      const ids = r.players.map((p) => p.id);
      await c.query('DELETE FROM room_players WHERE room_id=$1 AND NOT (id = ANY($2::text[]))', [r.id, ids]);
      for (const p of r.players) {
        await c.query(
          `INSERT INTO room_players (id, room_id, display_name, seat, token_hash, connected, ready, left_game, joined_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,to_timestamp($9/1000.0))
           ON CONFLICT (id) DO UPDATE SET display_name=$3, seat=$4, connected=$6, ready=$7, left_game=$8`,
          [p.id, r.id, p.name, p.seat, p.tokenHash, p.connected, p.ready, p.left, p.joinedAt],
        );
      }
      if (r.gameId && r.game) {
        const g = r.game;
        await c.query(
          `INSERT INTO games (id, room_id, status, round, dealer_player_id, target_score, winner_player_id)
           VALUES ($1,$2,$3,$4,$5,$6,$7)
           ON CONFLICT (id) DO UPDATE SET status=$3, round=$4, dealer_player_id=$5, winner_player_id=$7,
             finished_at = CASE WHEN $3='gameOver' THEN COALESCE(games.finished_at, now()) ELSE NULL END`,
          [r.gameId, r.id, g.phase, g.round, g.players[g.dealerSeat]?.id ?? null, g.settings.targetScore, g.winnerId],
        );
        await c.query(
          `INSERT INTO game_states (game_id, version, state, updated_at) VALUES ($1,$2,$3,now())
           ON CONFLICT (game_id) DO UPDATE SET version=$2, state=$3, updated_at=now()`,
          [r.gameId, g.version, JSON.stringify(g)],
        );
      }
      await c.query('COMMIT');
    } catch (e) {
      await c.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      c.release();
    }
  }

  async saveRound(gameId: string, result: RoundResult) {
    for (const e of result.entries) {
      await this.pool.query(
        `INSERT INTO round_history (game_id, round, player_id, numbers, modifiers, result, round_score, total_after)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING`,
        [gameId, result.round, e.playerId, e.numbers, e.modifiers, result.vaultPlayerId === e.playerId ? 'vault' : e.status, e.breakdown.total, e.newTotal],
      );
    }
  }

  async saveGameFinished(r: RoomRecord) {
    if (!r.game) return;
    for (const p of r.game.players) {
      await this.pool.query(
        `INSERT INTO player_totals (player_id, room_id, display_name, cumulative_score, games_played, games_won)
         VALUES ($1,$2,$3,$4,1,$5)
         ON CONFLICT (player_id) DO UPDATE SET display_name=$3,
           cumulative_score = player_totals.cumulative_score + $4,
           games_played = player_totals.games_played + 1,
           games_won = player_totals.games_won + $5`,
        [p.id, r.id, p.name, p.total, r.game.winnerId === p.id ? 1 : 0],
      );
    }
  }

  async close() {
    await this.pool.end();
  }
}

export function storeFromEnv(): Store {
  const url = process.env.DATABASE_URL;
  if (url) return new PgStore(url);
  return new FileStore(process.env.DATA_DIR ?? join(process.cwd(), 'data'));
}
