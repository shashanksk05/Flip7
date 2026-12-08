import type { Card, ModifierKind, NumberValue, Rng } from './types.js';

export const NUMBER_COUNTS: Record<NumberValue, number> = {
  0: 1, 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 7, 8: 8, 9: 9, 10: 10, 11: 11, 12: 12,
};
export const ACTION_COUNTS = { freeze: 3, flipThree: 3, secondChance: 3 } as const;
export const MODIFIERS: ModifierKind[] = ['plus2', 'plus4', 'plus6', 'plus8', 'plus10', 'times2'];
export const DECK_SIZE = 94;

/**
 * Builds the full 94-card deck in a fixed order. Every card gets a unique id
 * such as `n12-7` (the 7th twelve) or `a-freeze-2`.
 */
export function createDeck(): Card[] {
  const cards: Card[] = [];
  for (const [v, count] of Object.entries(NUMBER_COUNTS)) {
    const value = Number(v) as NumberValue;
    for (let i = 1; i <= count; i++) cards.push({ id: `n${value}-${i}`, type: 'number', value });
  }
  for (const [action, count] of Object.entries(ACTION_COUNTS)) {
    for (let i = 1; i <= count; i++) {
      cards.push({ id: `a-${action}-${i}`, type: 'action', action: action as keyof typeof ACTION_COUNTS });
    }
  }
  for (const m of MODIFIERS) cards.push({ id: `m-${m}`, type: 'modifier', modifier: m });
  return cards;
}

/** Unbiased Fisher-Yates shuffle. Returns a new array. */
export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function modifierValue(m: ModifierKind): number {
  switch (m) {
    case 'plus2': return 2;
    case 'plus4': return 4;
    case 'plus6': return 6;
    case 'plus8': return 8;
    case 'plus10': return 10;
    case 'times2': return 0;
  }
}

export function cardLabel(c: Card): string {
  if (c.type === 'number') return String(c.value);
  if (c.type === 'modifier') return c.modifier === 'times2' ? 'x2' : `+${modifierValue(c.modifier)}`;
  return c.action === 'freeze' ? 'Freeze' : c.action === 'flipThree' ? 'Flip Three' : 'Second Chance';
}
