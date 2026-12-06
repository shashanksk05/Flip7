import type { Card } from '@vault/engine';

export const NUMBER_ACCENTS = [
  '#c9c1ae', // 0 pearl
  '#e3c463', // 1 citrine
  '#eb9a4e', // 2 amber
  '#e8694f', // 3 coral
  '#dc4b6d', // 4 ruby
  '#c04a9e', // 5 orchid
  '#8e60dd', // 6 amethyst
  '#5d72e6', // 7 sapphire
  '#3e9fe3', // 8 azure
  '#2db8b2', // 9 teal
  '#3fc183', // 10 emerald
  '#93c853', // 11 peridot
  '#dfe3f0', // 12 platinum
];

export const ACTION_META = {
  freeze: {
    title: 'Freeze',
    accent: '#8fd6ff',
    short: 'Target banks their points and leaves the round.',
    long: 'Choose any player still in the round (you can pick yourself). They immediately bank their current points and stop drawing for this round.',
  },
  flipThree: {
    title: 'Flip Three',
    accent: '#ff7d5c',
    short: 'Target must draw the next three cards.',
    long: 'Choose any player still in the round (you can pick yourself). They draw three cards one at a time. A duplicate number busts them and stops the draw. Freeze or Flip Three cards revealed are played after the three cards, if they have not busted.',
  },
  secondChance: {
    title: 'Second Chance',
    accent: '#4fd8a4',
    short: 'Cancels one duplicate number.',
    long: 'Keep it in front of you. If you draw a number you already have, the duplicate and this card are discarded and you stay in. You can hold only one: a second one must be given to another player still in the round who has none.',
  },
} as const;

export const MOD_META = {
  title: 'Score Bonus',
  long: '+2 to +10 cards add their value to your round score. The x2 card doubles the total of your number cards only (not bonuses). They do not count toward the seven numbers.',
};

export function cardTitle(c: Card): string {
  if (c.type === 'number') return `Number ${c.value}`;
  if (c.type === 'action') return ACTION_META[c.action].title;
  return c.modifier === 'times2' ? 'x2 Multiplier' : `+${c.modifier.replace('plus', '')} Bonus`;
}

export function cardDescription(c: Card): string {
  if (c.type === 'number')
    return `Worth ${c.value} point${c.value === 1 ? '' : 's'}. Collect numbers without repeating one. Seven different numbers crack the vault for +15 and end the round.`;
  if (c.type === 'action') return ACTION_META[c.action].long;
  return MOD_META.long;
}

export function shortLabel(c: Card): string {
  if (c.type === 'number') return String(c.value);
  if (c.type === 'modifier') return c.modifier === 'times2' ? '×2' : `+${c.modifier.replace('plus', '')}`;
  return ACTION_META[c.action].title;
}
