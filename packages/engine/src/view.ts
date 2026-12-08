import { activePlayers, canStay, currentScore } from './engine.js';
import type { Card, GameState, Pending, PlayerState, RoundResult } from './types.js';

/**
 * What a client is allowed to see. All cards in front of players are face up
 * in this game, so the only hidden information is the draw pile order (and the
 * contents of the discard pile beyond its top card). Neither is ever sent.
 */
export interface PublicPlayer {
  id: string;
  name: string;
  seat: number;
  left: boolean;
  status: PlayerState['status'];
  numbers: Card[];
  modifiers: Card[];
  secondChance: Card | null;
  actionsReceived: Card[];
  bustCard: Card | null;
  vault: boolean;
  total: number;
  roundScore: number;
  canStay: boolean;
  stats: PlayerState['stats'];
}

export interface PublicGameView {
  version: number;
  phase: GameState['phase'];
  round: number;
  targetScore: number;
  dealerId: string;
  turnPlayerId: string | null;
  pending: (Pending & { card?: Card }) | null;
  drawCount: number;
  discardCount: number;
  discardTop: Card | null;
  players: PublicPlayer[];
  /** Active Flip Three sequence, if any (innermost first). */
  sequence: { targetId: string; remaining: number; held: Card[] } | null;
  activeCount: number;
  lastRound: RoundResult | null;
  history: RoundResult[];
  winnerId: string | null;
}

export function publicView(s: GameState): PublicGameView {
  let sequence: PublicGameView['sequence'] = null;
  for (let i = s.stack.length - 1; i >= 0; i--) {
    const t = s.stack[i];
    if (t.t === 'flipThree') {
      sequence = { targetId: t.targetId, remaining: t.remaining, held: t.held.slice() };
      break;
    }
  }
  const pending = s.pending
    ? s.pending.kind === 'target'
      ? { ...s.pending, card: s.limbo.find((c) => c.id === (s.pending as { cardId: string }).cardId) }
      : { ...s.pending }
    : null;
  return {
    version: s.version,
    phase: s.phase,
    round: s.round,
    targetScore: s.settings.targetScore,
    dealerId: s.players[s.dealerSeat].id,
    turnPlayerId: s.turnPlayerId,
    pending,
    drawCount: s.drawPile.length,
    discardCount: s.discardPile.length,
    discardTop: s.discardPile[s.discardPile.length - 1] ?? null,
    players: s.players.map((p) => ({
      id: p.id,
      name: p.name,
      seat: p.seat,
      left: p.left,
      status: p.status,
      numbers: p.numbers,
      modifiers: p.modifiers,
      secondChance: p.secondChance,
      actionsReceived: p.actionsReceived,
      bustCard: p.bustCard,
      vault: p.vault,
      total: p.total,
      roundScore: currentScore(p),
      canStay: canStay(p),
      stats: p.stats,
    })),
    sequence,
    activeCount: activePlayers(s).length,
    lastRound: s.lastRound,
    history: s.history,
    winnerId: s.winnerId,
  };
}
