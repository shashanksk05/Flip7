import type { GameEvent } from '@vault/engine';
import { shortLabel } from './cards';

/** Turn an engine event into a short activity-feed sentence. */
export function narrate(e: GameEvent, name: (id: string) => string): { text: string; tone: 'info' | 'good' | 'bad' | 'action' | 'big' } | null {
  switch (e.e) {
    case 'roundStart':
      return { text: `Round ${e.round} begins. ${name(e.dealerId)} deals.`, tone: 'big' };
    case 'reshuffle':
      return { text: `Draw pile empty: ${e.count} discarded cards reshuffled.`, tone: 'info' };
    case 'draw':
      return { text: `${name(e.playerId)} ${e.source === 'deal' ? 'is dealt' : 'draws'} ${shortLabel(e.card)}${e.source === 'flipThree' ? ' (Flip Three)' : ''}.`, tone: 'info' };
    case 'bust':
      return { text: `${name(e.playerId)} busts with a second ${shortLabel(e.card)}!`, tone: 'bad' };
    case 'secondChanceUsed':
      return { text: `${name(e.playerId)}'s Second Chance cancels a duplicate ${shortLabel(e.card)}.`, tone: 'good' };
    case 'secondChanceKept':
      return { text: `${name(e.playerId)} keeps a Second Chance.`, tone: 'good' };
    case 'secondChanceGiven':
      return { text: `${name(e.fromId)} passes a Second Chance to ${name(e.toId)}.`, tone: 'action' };
    case 'secondChanceDiscarded':
      return { text: `No one can take ${name(e.playerId)}'s extra Second Chance: discarded.`, tone: 'info' };
    case 'actionHeld':
      return { text: `${name(e.playerId)} sets aside ${shortLabel(e.card)} until their three cards are done.`, tone: 'action' };
    case 'actionHeldDiscarded':
      return { text: `${shortLabel(e.card)} is discarded.`, tone: 'info' };
    case 'needTarget':
      return null;
    case 'freeze':
      return {
        text: e.fromId === e.targetId ? `${name(e.fromId)} freezes themselves, banking ${e.banked}.` : `${name(e.fromId)} freezes ${name(e.targetId)}, who banks ${e.banked}.`,
        tone: 'action',
      };
    case 'flipThreeStart':
      return { text: `${name(e.fromId)} plays Flip Three on ${e.fromId === e.targetId ? 'themselves' : name(e.targetId)}.`, tone: 'action' };
    case 'flipThreeEnd':
      return null;
    case 'stay':
      return { text: `${name(e.playerId)} stays and banks ${e.banked}.`, tone: 'good' };
    case 'vault':
      return { text: `${name(e.playerId)} cracks the vault! Seven numbers, +15.`, tone: 'big' };
    case 'turn':
      return null;
    case 'roundEnd':
      return { text: `Round ${e.result.round} over.`, tone: 'big' };
    case 'gameOver':
      return { text: `${name(e.winnerId)} wins the game!`, tone: 'big' };
    case 'playerLeft':
      return { text: `${name(e.playerId)} left the game.`, tone: 'bad' };
    case 'timeout':
      return { text: `${name(e.playerId)} ran out of time.`, tone: 'info' };
  }
}
