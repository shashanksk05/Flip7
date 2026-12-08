/**
 * Shared types for the Seventh Vault game engine.
 *
 * The engine is a pure, deterministic state machine: given a state, an action
 * and a random source it produces the next state plus a list of events. It has
 * no I/O, no timers and no knowledge of sockets, so it can be tested in
 * isolation and run authoritatively on the server.
 */

export type NumberValue = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;
export type ActionKind = 'freeze' | 'flipThree' | 'secondChance';
export type ModifierKind = 'plus2' | 'plus4' | 'plus6' | 'plus8' | 'plus10' | 'times2';

export type Card =
  | { id: string; type: 'number'; value: NumberValue }
  | { id: string; type: 'action'; action: ActionKind }
  | { id: string; type: 'modifier'; modifier: ModifierKind };

/** Status of a player inside the current round. */
export type RoundStatus =
  | 'active' // still drawing
  | 'stayed' // chose to stay, score banked
  | 'frozen' // hit by Freeze, score banked
  | 'busted' // drew a duplicate number, scores 0
  | 'out'; // left the game, takes no part in rounds

export interface PlayerState {
  id: string;
  name: string;
  /** Seat index, clockwise order. */
  seat: number;
  /** True once the player has permanently left the game. */
  left: boolean;
  status: RoundStatus;
  /** Number cards in front of the player (all unique unless busted). */
  numbers: Card[];
  /** Score modifier cards (+2..+10, x2). */
  modifiers: Card[];
  /** Second Chance card currently held (max one). */
  secondChance: Card | null;
  /** Freeze / Flip Three cards that were played on this player (display only). */
  actionsReceived: Card[];
  /** The duplicate card that busted this player, kept for display. */
  bustCard: Card | null;
  /** True if this player collected seven unique number cards this round. */
  vault: boolean;
  /** Cumulative score before the current round. */
  total: number;
  stats: PlayerStats;
}

export interface PlayerStats {
  roundsPlayed: number;
  vaults: number; // seven-unique-number achievements
  busts: number;
  safeRounds: number; // stayed or frozen with a banked score
}

export interface ScoreBreakdown {
  numberSum: number;
  multiplier: 1 | 2;
  modifierBonus: number;
  vaultBonus: number;
  busted: boolean;
  total: number;
}

export interface RoundResultEntry {
  playerId: string;
  name: string;
  status: RoundStatus;
  numbers: number[];
  modifiers: ModifierKind[];
  /** The duplicate number that caused a bust, if any. */
  bustValue: number | null;
  hadSecondChance: boolean;
  breakdown: ScoreBreakdown;
  previousTotal: number;
  newTotal: number;
}

export interface RoundResult {
  round: number;
  dealerId: string;
  endedBy: 'allDone' | 'vault' | 'noCards' | 'forfeit';
  vaultPlayerId: string | null;
  entries: RoundResultEntry[];
}

/**
 * A decision the engine is waiting for. Exactly one decision is pending
 * whenever the game is waiting for player input.
 */
export type Pending =
  | { kind: 'turn'; playerId: string }
  | {
      kind: 'target';
      /** Which card is being targeted. */
      action: ActionKind;
      cardId: string;
      chooserId: string;
      eligible: string[];
    };

/**
 * Work items processed by the engine loop. Stored as a LIFO stack so nested
 * effects (e.g. a Flip Three triggered inside the initial deal) resume the
 * outer flow correctly once they finish.
 */
export type Task =
  /** Deal the opening card to the player at `order[index]`, then continue. */
  | { t: 'deal'; order: string[]; index: number }
  /** Target draws the next `remaining` cards for a Flip Three. */
  | { t: 'flipThree'; targetId: string; remaining: number; held: Card[] }
  /** Resolve action cards that were set aside during a Flip Three. */
  | { t: 'resolveHeld'; ownerId: string; cards: Card[] }
  /** Hand the turn to the next active player after `afterId`. */
  | { t: 'nextTurn'; afterId: string };

export type GamePhase = 'round' | 'roundOver' | 'gameOver';

export interface GameSettings {
  targetScore: number;
}

export interface GameState {
  version: number;
  settings: GameSettings;
  phase: GamePhase;
  round: number;
  dealerSeat: number;
  players: PlayerState[];
  drawPile: Card[];
  discardPile: Card[];
  /** Revealed action cards waiting for their owner to choose a target. */
  limbo: Card[];
  stack: Task[];
  pending: Pending | null;
  /** Player whose turn it currently is (null during deal/between rounds). */
  turnPlayerId: string | null;
  lastRound: RoundResult | null;
  history: RoundResult[];
  winnerId: string | null;
  /** Monotonic event counter for clients. */
  eventSeq: number;
}

export type GameAction =
  | { type: 'hit'; playerId: string }
  | { type: 'stay'; playerId: string }
  | { type: 'chooseTarget'; playerId: string; targetId: string }
  | { type: 'nextRound' }
  | { type: 'leave'; playerId: string }
  /** Server-side auto action when a turn timer expires. */
  | { type: 'timeout' };

/** Events are a narrated log of what happened, used for UI and activity feed. */
export type GameEvent =
  | { e: 'roundStart'; round: number; dealerId: string }
  | { e: 'reshuffle'; count: number }
  | { e: 'draw'; playerId: string; card: Card; source: 'deal' | 'hit' | 'flipThree' }
  | { e: 'bust'; playerId: string; card: Card }
  | { e: 'secondChanceUsed'; playerId: string; card: Card }
  | { e: 'secondChanceKept'; playerId: string; card: Card }
  | { e: 'secondChanceGiven'; fromId: string; toId: string; card: Card }
  | { e: 'secondChanceDiscarded'; playerId: string; card: Card }
  | { e: 'actionHeld'; playerId: string; card: Card }
  | { e: 'actionHeldDiscarded'; playerId: string; card: Card }
  | { e: 'needTarget'; playerId: string; action: ActionKind }
  | { e: 'freeze'; fromId: string; targetId: string; banked: number }
  | { e: 'flipThreeStart'; fromId: string; targetId: string }
  | { e: 'flipThreeEnd'; targetId: string }
  | { e: 'stay'; playerId: string; banked: number }
  | { e: 'vault'; playerId: string }
  | { e: 'turn'; playerId: string }
  | { e: 'roundEnd'; result: RoundResult }
  | { e: 'gameOver'; winnerId: string }
  | { e: 'playerLeft'; playerId: string }
  | { e: 'timeout'; playerId: string };

export interface Rng {
  /** Uniform integer in [0, maxExclusive). */
  int(maxExclusive: number): number;
}

export class GameError extends Error {
  constructor(
    public code:
      | 'NOT_YOUR_TURN'
      | 'INVALID_ACTION'
      | 'INVALID_TARGET'
      | 'CANNOT_STAY'
      | 'GAME_OVER'
      | 'UNKNOWN_PLAYER',
    message: string,
  ) {
    super(message);
  }
}
