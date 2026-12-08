import { afterAll, describe, expect, it } from 'vitest';
import pg from 'pg';
import { PgStore } from '../src/store.js';
import { aid, call, startServer, waitFor } from './helpers.js';

const url = process.env.TEST_DATABASE_URL;

/** Runs only when TEST_DATABASE_URL points at a disposable Postgres database. */
describe.skipIf(!url)('postgres persistence', () => {
  const pool = new pg.Pool({ connectionString: url });
  afterAll(async () => pool.end());

  it('migrates, saves rooms/games and restores them after a restart', async () => {
    const s1 = await startServer({ store: new PgStore(url!) as never, betweenRoundsMs: 30, rateBurst: 1000, ratePerSecond: 1000 });
    const a = await s1.connect();
    const created = await call(a, 'room:create', { name: 'Ana' });
    const b = await s1.connect();
    const joined = await call(b, 'room:join', { code: created.code, name: 'Ben' });
    await call(a, 'lobby:start', {});
    await waitFor(() => a.last()?.room.game);
    // Play until the first round is over (stay as soon as allowed).
    const clients = [a, b];
    let guard = 0;
    while (a.last().room.game!.round === 1 && a.last().room.game!.phase === 'round') {
      if (++guard > 200) throw new Error('round 1 did not end');
      const g = a.last().room.game!;
      const id = g.pending!.kind === 'turn' ? g.pending!.playerId : g.pending!.chooserId;
      const c = clients.find((x) => x.last().room.you === id)!;
      await waitFor(() => c.last()?.room.game?.version === g.version);
      const me = g.players.find((p) => p.id === id)!;
      const payload = g.pending!.kind === 'target'
        ? { type: 'chooseTarget', targetId: (g.pending as { eligible: string[] }).eligible[0] }
        : { type: me.canStay ? 'stay' : 'hit' };
      await call(c, 'game:action', { actionId: aid(), version: g.version, ...payload });
      await waitFor(() => a.last().room.game!.version > g.version);
    }
    await s1.gs.flush();
    const { rows: hist } = await pool.query('SELECT * FROM round_history WHERE round = 1');
    expect(hist.length).toBeGreaterThanOrEqual(2);
    const before = a.last().room.game!;
    await s1.stop();

    const s2 = await startServer({ store: new PgStore(url!) as never });
    expect(s2.restored).toBeGreaterThanOrEqual(1);
    const c = await s2.connect();
    expect((await call(c, 'room:resume', { code: created.code, playerId: joined.playerId, token: joined.token })).ok).toBe(true);
    const after = await waitFor(() => c.last()?.room.game);
    expect(after.round).toBeGreaterThanOrEqual(before.round);
    expect(after.players.map((p) => p.total)).toEqual(before.players.map((p) => p.total));
    await s2.stop();
  }, 30_000);
});
