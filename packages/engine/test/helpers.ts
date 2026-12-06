import { createGame, applyAction } from '../src/engine.js';
import { seededRng } from '../src/rng.js';
import type { Card, GameAction, GameState, ModifierKind, NumberValue } from '../src/types.js';

let uid = 0;
export const n = (v: number): Card => ({ id: `t-n${v}-${uid++}`, type: 'number', value: v as NumberValue });
export const FZ = (): Card => ({ id: `t-fz-${uid++}`, type: 'action', action: 'freeze' });
export const F3 = (): Card => ({ id: `t-f3-${uid++}`, type: 'action', action: 'flipThree' });
export const SC = (): Card => ({ id: `t-sc-${uid++}`, type: 'action', action: 'secondChance' });
export const m = (k: ModifierKind): Card => ({ id: `t-m${k}-${uid++}`, type: 'modifier', modifier: k });

export const rng = seededRng(42);

/** Players p0..p(count-1). Dealer is the LAST seat so p0 is dealt first and plays first. */
export function game(count: number, deck: Card[], targetScore = 200) {
  const players = Array.from({ length: count }, (_, i) => ({ id: `p${i}`, name: `P${i}` }));
  return createGame(players, rng, { deck, dealerSeat: count - 1, settings: { targetScore } });
}

export function act(s: GameState, a: GameAction) {
  return applyAction(s, a, rng);
}

export const P = (s: GameState, id: string) => s.players.find((p) => p.id === id)!;
export const nums = (s: GameState, id: string) => P(s, id).numbers.map((c) => (c.type === 'number' ? c.value : -1));
