import { describe, expect, it } from 'vitest';
import { applyAction, createGame } from '../src/engine.js';
import { seededRng } from '../src/rng.js';
import type { GameState } from '../src/types.js';

/** Random full games with invariant checks after every action. */
function invariants(s: GameState) {
  const all = [
    ...s.drawPile,
    ...s.discardPile,
    ...s.limbo,
    ...s.stack.flatMap((t) => (t.t === 'flipThree' ? t.held : t.t === 'resolveHeld' ? t.cards : [])),
    ...s.players.flatMap((p) => [...p.numbers, ...p.modifiers, ...p.actionsReceived, ...(p.secondChance ? [p.secondChance] : []), ...(p.bustCard ? [p.bustCard] : [])]),
  ];
  expect(all).toHaveLength(94);
  expect(new Set(all.map((c) => c.id)).size).toBe(94);
  for (const p of s.players) {
    const vals = p.numbers.map((c) => (c.type === 'number' ? c.value : -1));
    expect(new Set(vals).size).toBe(vals.length);
    expect(vals.length).toBeLessThanOrEqual(7);
  }
}

describe('random full-game simulation', () => {
  it('plays 150 complete games without breaking invariants', () => {
    for (let g = 0; g < 150; g++) {
      const rng = seededRng(1000 + g);
      const count = 2 + (g % 9);
      const players = Array.from({ length: count }, (_, i) => ({ id: `p${i}`, name: `P${i}` }));
      let { state } = createGame(players, rng);
      let steps = 0;
      while (state.phase !== 'gameOver') {
        invariants(state);
        if (++steps > 20000) throw new Error('game did not terminate');
        if (state.phase === 'roundOver') {
          ({ state } = applyAction(state, { type: 'nextRound' }, rng));
          continue;
        }
        const pend = state.pending!;
        if (pend.kind === 'target') {
          const t = pend.eligible[rng.int(pend.eligible.length)];
          ({ state } = applyAction(state, { type: 'chooseTarget', playerId: pend.chooserId, targetId: t }, rng));
        } else {
          const p = state.players.find((x) => x.id === pend.playerId)!;
          const stay = p.numbers.length >= 1 + rng.int(6) && (p.numbers.length + p.modifiers.length > 0);
          ({ state } = applyAction(state, { type: stay ? 'stay' : 'hit', playerId: p.id }, rng));
        }
      }
      // Totals equal the sum of round results and the winner is the unique leader >= 200.
      for (const p of state.players) {
        const sum = state.history.reduce((a, r) => a + (r.entries.find((e) => e.playerId === p.id)?.breakdown.total ?? 0), 0);
        expect(p.total).toBe(sum);
      }
      const best = Math.max(...state.players.map((p) => p.total));
      expect(best).toBeGreaterThanOrEqual(200);
      expect(state.players.filter((p) => p.total === best)).toHaveLength(1);
      expect(state.players.find((p) => p.id === state.winnerId)!.total).toBe(best);
    }
  }, 120_000);
});
