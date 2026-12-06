import { describe, expect, it } from 'vitest';
import { createDeck, shuffle, DECK_SIZE } from '../src/deck.js';
import { seededRng } from '../src/rng.js';

describe('deck', () => {
  const deck = createDeck();
  it('has exactly 94 cards', () => {
    expect(deck).toHaveLength(94);
    expect(DECK_SIZE).toBe(94);
  });
  it('has the correct number-card distribution (79 total)', () => {
    const numbers = deck.filter((c) => c.type === 'number');
    expect(numbers).toHaveLength(79);
    for (let v = 0; v <= 12; v++) {
      const expected = v === 0 ? 1 : v;
      expect(numbers.filter((c) => c.type === 'number' && c.value === v)).toHaveLength(expected);
    }
  });
  it('has exactly 9 action cards, 3 of each', () => {
    const actions = deck.filter((c) => c.type === 'action');
    expect(actions).toHaveLength(9);
    for (const a of ['freeze', 'flipThree', 'secondChance']) {
      expect(actions.filter((c) => c.type === 'action' && c.action === a)).toHaveLength(3);
    }
  });
  it('has exactly 6 modifiers', () => {
    const mods = deck.filter((c) => c.type === 'modifier').map((c) => (c.type === 'modifier' ? c.modifier : ''));
    expect(mods.sort()).toEqual(['plus10', 'plus2', 'plus4', 'plus6', 'plus8', 'times2']);
  });
  it('gives every card a unique id', () => {
    expect(new Set(deck.map((c) => c.id)).size).toBe(94);
  });
  it('shuffle returns a permutation and does not mutate the input', () => {
    const before = deck.map((c) => c.id);
    const s = shuffle(deck, seededRng(1));
    expect(deck.map((c) => c.id)).toEqual(before);
    expect(s.map((c) => c.id).sort()).toEqual(before.slice().sort());
    expect(s.map((c) => c.id)).not.toEqual(before);
  });
  it('shuffle is roughly uniform (position of a given card)', () => {
    const rng = seededRng(7);
    const items = [0, 1, 2, 3, 4];
    const counts = items.map(() => 0);
    const N = 20000;
    for (let i = 0; i < N; i++) counts[shuffle(items, rng).indexOf(0)]++;
    for (const c of counts) expect(Math.abs(c - N / 5)).toBeLessThan(N * 0.02);
  });
});
