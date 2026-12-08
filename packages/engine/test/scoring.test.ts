import { describe, expect, it } from 'vitest';
import { scoreHand } from '../src/scoring.js';
import { n, m } from './helpers.js';

const score = (numbers: number[], mods: Parameters<typeof m>[0][] = [], opts: { vault?: boolean; busted?: boolean } = {}) =>
  scoreHand({ numbers: numbers.map(n), modifiers: mods.map(m), vault: !!opts.vault, busted: !!opts.busted });

describe('scoring engine (spec examples)', () => {
  it('Example A: 5, 8, 12 = 25', () => expect(score([5, 8, 12]).total).toBe(25));
  it('Example B: 5, 8, x2, +10 = 36', () => expect(score([5, 8], ['times2', 'plus10']).total).toBe(36));
  it('Example C: 1,4,7,10,11,12,0,+4 with seven-card bonus = 64', () =>
    expect(score([1, 4, 7, 10, 11, 12, 0], ['plus4'], { vault: true }).total).toBe(64));
  it('Example D: 3, 5, 8, x2, +6 = 38', () => expect(score([3, 5, 8], ['times2', 'plus6']).total).toBe(38));
  it('Example E: a bust scores 0', () => expect(score([3, 5, 8], ['times2', 'plus6'], { busted: true }).total).toBe(0));
});

describe('scoring engine', () => {
  it('plain numbers', () => expect(score([0, 12, 7]).total).toBe(19));
  it('positive modifiers only', () => expect(score([], ['plus2', 'plus8']).total).toBe(10));
  it('multiple positive modifiers', () => expect(score([1], ['plus2', 'plus4', 'plus6', 'plus8', 'plus10']).total).toBe(31));
  it('x2 doubles only numbers, not modifiers or bonus', () => {
    const b = score([1, 2, 3, 4, 5, 6, 7], ['times2', 'plus10'], { vault: true });
    expect(b).toMatchObject({ numberSum: 28, multiplier: 2, modifierBonus: 10, vaultBonus: 15, total: 28 * 2 + 10 + 15 });
  });
  it('x2 alone with no numbers is 0', () => expect(score([], ['times2']).total).toBe(0));
  it('seven-card bonus is 15', () => expect(score([0, 1, 2, 3, 4, 5, 6], [], { vault: true }).total).toBe(21 + 15));
});
