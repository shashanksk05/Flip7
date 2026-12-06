import { modifierValue } from './deck.js';
import type { Card, ScoreBreakdown } from './types.js';

export const VAULT_SIZE = 7;
export const VAULT_BONUS = 15;

/**
 * Official scoring formula:
 *   (sum of number cards x multiplier) + positive modifiers + seven-card bonus
 * The x2 modifier doubles ONLY the number-card sum. A bust scores 0.
 */
export function scoreHand(input: {
  numbers: Card[];
  modifiers: Card[];
  busted: boolean;
  vault: boolean;
}): ScoreBreakdown {
  let numberSum = 0;
  for (const c of input.numbers) if (c.type === 'number') numberSum += c.value;
  let multiplier: 1 | 2 = 1;
  let modifierBonus = 0;
  for (const c of input.modifiers) {
    if (c.type !== 'modifier') continue;
    if (c.modifier === 'times2') multiplier = 2;
    else modifierBonus += modifierValue(c.modifier);
  }
  const vaultBonus = input.vault ? VAULT_BONUS : 0;
  if (input.busted) {
    return { numberSum, multiplier, modifierBonus, vaultBonus: 0, busted: true, total: 0 };
  }
  return {
    numberSum,
    multiplier,
    modifierBonus,
    vaultBonus,
    busted: false,
    total: numberSum * multiplier + modifierBonus + vaultBonus,
  };
}
