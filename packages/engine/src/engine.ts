/**
 * Seventh Vault rules engine.
 *
 * Design notes
 * ------------
 * - The engine is a pure function of (state, action, rng). It mutates a deep
 *   clone of the input state and returns it with the events that happened.
 * - Pending work is kept on a LIFO `stack` of tasks. `drive()` pops tasks until
 *   the game needs a player decision (`pending`) or the round ends. This makes
 *   nested effects straightforward: e.g. a Flip Three revealed during the
 *   opening deal pushes a `flipThree` task on top of the `deal` task, so the
 *   deal resumes automatically once the three cards are resolved.
 * - Every rule decision (duplicate detection, busts, Second Chance, the
 *   seven-card condition, scoring, game end) happens here, never on a client.
 */
import { createDeck, shuffle } from './deck.js';
import { scoreHand, VAULT_SIZE } from './scoring.js';
import {
  GameError,
  type ActionKind,
  type Card,
  type GameAction,
  type GameEvent,
  type GameSettings,
  type GameState,
  type PlayerState,
  type RoundResult,
  type Rng,
  type Task,
} from './types.js';

export const DEFAULT_SETTINGS: GameSettings = { targetScore: 200 };
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 10;

interface Ctx {
  s: GameState;
  rng: Rng;
  events: GameEvent[];
}

export interface EngineResult {
  state: GameState;
  events: GameEvent[];
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Create a new game and immediately start round 1 (shuffling and dealing).
 * `dealerSeat` may be supplied for deterministic tests; otherwise random.
 */
export function createGame(
  players: { id: string; name: string }[],
  rng: Rng,
  opts: { settings?: Partial<GameSettings>; dealerSeat?: number; deck?: Card[] } = {},
): EngineResult {
  if (players.length < MIN_PLAYERS) throw new GameError('INVALID_ACTION', `Need at least ${MIN_PLAYERS} players`);
  if (players.length > MAX_PLAYERS) throw new GameError('INVALID_ACTION', `At most ${MAX_PLAYERS} players`);
  const ids = new Set(players.map((p) => p.id));
  if (ids.size !== players.length) throw new GameError('INVALID_ACTION', 'Duplicate player ids');

  const s: GameState = {
    version: 0,
    settings: { ...DEFAULT_SETTINGS, ...opts.settings },
    phase: 'round',
    round: 0,
    dealerSeat: opts.dealerSeat ?? rng.int(players.length),
    players: players.map((p, seat) => ({
      id: p.id,
      name: p.name,
      seat,
      left: false,
      status: 'active',
      numbers: [],
      modifiers: [],
      secondChance: null,
      actionsReceived: [],
      bustCard: null,
      vault: false,
      total: 0,
      stats: { roundsPlayed: 0, vaults: 0, busts: 0, safeRounds: 0 },
    })),
    // `opts.deck` lets tests stack the deck (top of deck = index 0).
    drawPile: opts.deck ? opts.deck.slice() : shuffle(createDeck(), rng),
    discardPile: [],
    limbo: [],
    stack: [],
    pending: null,
    turnPlayerId: null,
    lastRound: null,
    history: [],
    winnerId: null,
    eventSeq: 0,
  };
  const ctx: Ctx = { s, rng, events: [] };
  startRound(ctx);
  return finish(ctx);
}

/** Apply one validated action. Throws GameError for illegal actions. */
export function applyAction(state: GameState, action: GameAction, rng: Rng): EngineResult {
  const s: GameState = structuredClone(state);
  const ctx: Ctx = { s, rng, events: [] };

  if (s.phase === 'gameOver' && action.type !== 'leave') throw new GameError('GAME_OVER', 'The game is over');

  switch (action.type) {
    case 'hit': {
      const p = requireTurn(s, action.playerId);
      s.pending = null;
      s.stack.push({ t: 'nextTurn', afterId: p.id });
      drawFor(ctx, p.id, 'hit', null);
      break;
    }
    case 'stay': {
      const p = requireTurn(s, action.playerId);
      if (!canStay(p)) throw new GameError('CANNOT_STAY', 'You need at least one card in front of you to stay');
      doStay(ctx, p);
      break;
    }
    case 'chooseTarget': {
      const pend = s.pending;
      if (!pend || pend.kind !== 'target') throw new GameError('INVALID_ACTION', 'No target is being chosen');
      if (pend.chooserId !== action.playerId) throw new GameError('NOT_YOUR_TURN', 'It is not your decision');
      if (!pend.eligible.includes(action.targetId)) throw new GameError('INVALID_TARGET', 'That player cannot be targeted');
      s.pending = null;
      applyTargeted(ctx, pend.chooserId, action.targetId, pend.action, takeLimbo(s, pend.cardId));
      break;
    }
    case 'nextRound': {
      if (s.phase !== 'roundOver') throw new GameError('INVALID_ACTION', 'The round is still in progress');
      startRound(ctx);
      break;
    }
    case 'timeout': {
      autoResolvePending(ctx);
      break;
    }
    case 'leave': {
      leave(ctx, action.playerId);
      break;
    }
    default:
      throw new GameError('INVALID_ACTION', 'Unknown action');
  }
  drive(ctx);
  return finish(ctx);
}

/** Cards in front of a player that let them stay. */
export function canStay(p: PlayerState): boolean {
  return p.numbers.length + p.modifiers.length + (p.secondChance ? 1 : 0) > 0;
}

export function activePlayers(s: GameState): PlayerState[] {
  return s.players.filter((p) => p.status === 'active');
}

export function currentScore(p: PlayerState): number {
  return scoreHand({ numbers: p.numbers, modifiers: p.modifiers, busted: p.status === 'busted', vault: p.vault }).total;
}

// ---------------------------------------------------------------------------
// Internals
// ---------------------------------------------------------------------------

function finish(ctx: Ctx): EngineResult {
  ctx.s.version++;
  ctx.s.eventSeq += ctx.events.length;
  return { state: ctx.s, events: ctx.events };
}

function player(s: GameState, id: string): PlayerState {
  const p = s.players.find((x) => x.id === id);
  if (!p) throw new GameError('UNKNOWN_PLAYER', 'Unknown player');
  return p;
}

function requireTurn(s: GameState, playerId: string): PlayerState {
  const p = player(s, playerId);
  if (s.phase !== 'round') throw new GameError('INVALID_ACTION', 'No round in progress');
  if (!s.pending || s.pending.kind !== 'turn') throw new GameError('INVALID_ACTION', 'Waiting for another decision');
  if (s.pending.playerId !== playerId) throw new GameError('NOT_YOUR_TURN', 'It is not your turn');
  if (p.status !== 'active') throw new GameError('INVALID_ACTION', 'You are no longer in this round');
  return p;
}

/** Players in clockwise order starting with the seat after `seat`. */
function clockwiseFrom(s: GameState, seat: number): PlayerState[] {
  const n = s.players.length;
  const out: PlayerState[] = [];
  for (let k = 1; k <= n; k++) out.push(s.players[(seat + k) % n]);
  return out;
}

function startRound(ctx: Ctx) {
  const { s } = ctx;
  // Cards left in front of players from the previous round go to the discard.
  if (s.round > 0) {
    for (const p of s.players) discardFrontOf(s, p);
    // Rotate the dealer one seat clockwise (skipping players who left).
    const next = clockwiseFrom(s, s.dealerSeat).find((p) => !p.left);
    if (next) s.dealerSeat = next.seat;
  } else if (s.players[s.dealerSeat].left) {
    const next = clockwiseFrom(s, s.dealerSeat).find((p) => !p.left);
    if (next) s.dealerSeat = next.seat;
  }
  s.round++;
  s.phase = 'round';
  s.pending = null;
  s.turnPlayerId = null;
  s.stack = [];
  for (const p of s.players) {
    p.status = p.left ? 'out' : 'active';
    p.vault = false;
  }
  const dealer = s.players[s.dealerSeat];
  ctx.events.push({ e: 'roundStart', round: s.round, dealerId: dealer.id });
  // Deal order: dealer's left first, dealer last.
  const order = clockwiseFrom(s, s.dealerSeat)
    .filter((p) => !p.left)
    .map((p) => p.id);
  // Stack is LIFO: the deal runs first, then the first turn starts at the
  // first active player to the dealer's left.
  s.stack.push({ t: 'nextTurn', afterId: dealer.id });
  s.stack.push({ t: 'deal', order, index: 0 });
  drive(ctx);
}

function discardFrontOf(s: GameState, p: PlayerState) {
  s.discardPile.push(...p.numbers, ...p.modifiers, ...p.actionsReceived);
  if (p.secondChance) s.discardPile.push(p.secondChance);
  if (p.bustCard) s.discardPile.push(p.bustCard);
  p.numbers = [];
  p.modifiers = [];
  p.actionsReceived = [];
  p.secondChance = null;
  p.bustCard = null;
}

/** Process queued tasks until a decision is needed or the round ends. */
function drive(ctx: Ctx) {
  const { s } = ctx;
  let guard = 0;
  while (s.phase === 'round' && !s.pending && s.stack.length > 0) {
    if (++guard > 10_000) throw new Error('Engine loop guard tripped');
    const task = s.stack.pop()!;
    runTask(ctx, task);
  }
}

function runTask(ctx: Ctx, task: Task) {
  const { s } = ctx;
  switch (task.t) {
    case 'deal': {
      if (task.index >= task.order.length) return;
      s.stack.push({ t: 'deal', order: task.order, index: task.index + 1 });
      const p = player(s, task.order[task.index]);
      // A player frozen or busted earlier in the deal (by an action card) is skipped.
      if (p.status === 'active') drawFor(ctx, p.id, 'deal', null);
      return;
    }
    case 'nextTurn': {
      const after = player(s, task.afterId);
      const next = clockwiseFrom(s, after.seat).find((p) => p.status === 'active');
      if (!next) {
        endRound(ctx, 'allDone');
        return;
      }
      s.turnPlayerId = next.id;
      s.pending = { kind: 'turn', playerId: next.id };
      ctx.events.push({ e: 'turn', playerId: next.id });
      return;
    }
    case 'flipThree': {
      const target = player(s, task.targetId);
      if (target.status !== 'active') {
        // Busting ends the sequence immediately; cards set aside are discarded.
        // (A target can also stop being active by leaving the game.)
        for (const c of task.held) {
          s.discardPile.push(c);
          ctx.events.push({ e: 'actionHeldDiscarded', playerId: target.id, card: c });
        }
        ctx.events.push({ e: 'flipThreeEnd', targetId: target.id });
        return;
      }
      if (task.remaining <= 0) {
        ctx.events.push({ e: 'flipThreeEnd', targetId: target.id });
        if (task.held.length > 0) s.stack.push({ t: 'resolveHeld', ownerId: target.id, cards: task.held });
        return;
      }
      const cont: Task = { t: 'flipThree', targetId: target.id, remaining: task.remaining - 1, held: task.held };
      s.stack.push(cont);
      drawFor(ctx, target.id, 'flipThree', cont.held);
      return;
    }
    case 'resolveHeld': {
      if (task.cards.length === 0) return;
      const [first, ...rest] = task.cards;
      s.stack.push({ t: 'resolveHeld', ownerId: task.ownerId, cards: rest });
      playAction(ctx, task.ownerId, first);
      return;
    }
  }
}

/** Draw the top card, reshuffling the discard pile into a new deck if needed. */
function drawCard(ctx: Ctx): Card | null {
  const { s } = ctx;
  if (s.drawPile.length === 0) {
    if (s.discardPile.length === 0) return null;
    s.drawPile = shuffle(s.discardPile, ctx.rng);
    s.discardPile = [];
    ctx.events.push({ e: 'reshuffle', count: s.drawPile.length });
  }
  return s.drawPile.shift() ?? null;
}

/**
 * Give `playerId` the next card and resolve it.
 * `held` is non-null while the player is in a Flip Three sequence: Freeze and
 * Flip Three cards are then set aside into it instead of being played.
 */
function drawFor(ctx: Ctx, playerId: string, source: 'deal' | 'hit' | 'flipThree', held: Card[] | null) {
  const { s } = ctx;
  const p = player(s, playerId);
  const card = drawCard(ctx);
  if (!card) {
    // Every card is in front of a player: nothing can be drawn. End the round.
    endRound(ctx, 'noCards');
    return;
  }
  ctx.events.push({ e: 'draw', playerId, card, source });

  if (card.type === 'number') {
    const dup = p.numbers.some((c) => c.type === 'number' && c.value === card.value);
    if (dup) {
      if (p.secondChance) {
        // Second Chance cancels the duplicate: both cards are discarded.
        s.discardPile.push(card, p.secondChance);
        ctx.events.push({ e: 'secondChanceUsed', playerId, card });
        p.secondChance = null;
      } else {
        p.status = 'busted';
        p.bustCard = card;
        ctx.events.push({ e: 'bust', playerId, card });
      }
      return;
    }
    p.numbers.push(card);
    if (p.numbers.length >= VAULT_SIZE) {
      p.vault = true;
      ctx.events.push({ e: 'vault', playerId });
      endRound(ctx, 'vault');
    }
    return;
  }

  if (card.type === 'modifier') {
    p.modifiers.push(card);
    return;
  }

  // Action cards
  if (card.action === 'secondChance') {
    if (!p.secondChance) {
      p.secondChance = card;
      ctx.events.push({ e: 'secondChanceKept', playerId, card });
      return;
    }
    playAction(ctx, playerId, card);
    return;
  }
  if (held) {
    held.push(card);
    ctx.events.push({ e: 'actionHeld', playerId, card });
    return;
  }
  playAction(ctx, playerId, card);
}

/** Eligible targets for an action card played by `ownerId`. */
function eligibleTargets(s: GameState, ownerId: string, action: ActionKind): string[] {
  const owner = player(s, ownerId);
  const ordered = [owner, ...clockwiseFrom(s, owner.seat).filter((p) => p.id !== owner.id)];
  if (action === 'secondChance') {
    return ordered.filter((p) => p.id !== ownerId && p.status === 'active' && !p.secondChance).map((p) => p.id);
  }
  return ordered.filter((p) => p.status === 'active').map((p) => p.id);
}

/**
 * Play an action card owned by `ownerId`: auto-resolve when there is exactly
 * one legal target, otherwise ask the owner to choose.
 */
function playAction(ctx: Ctx, ownerId: string, card: Card) {
  const { s } = ctx;
  if (card.type !== 'action') return;
  const eligible = eligibleTargets(s, ownerId, card.action);
  if (eligible.length === 0) {
    s.discardPile.push(card);
    if (card.action === 'secondChance') ctx.events.push({ e: 'secondChanceDiscarded', playerId: ownerId, card });
    else ctx.events.push({ e: 'actionHeldDiscarded', playerId: ownerId, card });
    return;
  }
  if (eligible.length === 1) {
    applyTargeted(ctx, ownerId, eligible[0], card.action, card);
    return;
  }
  // The revealed card waits in `limbo` until its owner chooses a target.
  s.pending = { kind: 'target', action: card.action, cardId: card.id, chooserId: ownerId, eligible };
  limbo(s).push(card);
  ctx.events.push({ e: 'needTarget', playerId: ownerId, action: card.action });
}

/** Cards awaiting a target choice (revealed, owned by the chooser). */
function limbo(s: GameState): Card[] {
  return s.limbo;
}
function takeLimbo(s: GameState, cardId: string): Card {
  const i = s.limbo.findIndex((c) => c.id === cardId);
  if (i < 0) throw new Error('Pending card missing');
  return s.limbo.splice(i, 1)[0];
}

function applyTargeted(ctx: Ctx, ownerId: string, targetId: string, action: ActionKind, card: Card) {
  const { s } = ctx;
  const target = player(s, targetId);
  switch (action) {
    case 'freeze': {
      target.status = 'frozen';
      target.actionsReceived.push(card);
      ctx.events.push({ e: 'freeze', fromId: ownerId, targetId, banked: currentScore(target) });
      return;
    }
    case 'flipThree': {
      target.actionsReceived.push(card);
      ctx.events.push({ e: 'flipThreeStart', fromId: ownerId, targetId });
      s.stack.push({ t: 'flipThree', targetId, remaining: 3, held: [] });
      return;
    }
    case 'secondChance': {
      target.secondChance = card;
      ctx.events.push({ e: 'secondChanceGiven', fromId: ownerId, toId: targetId, card });
      return;
    }
  }
}

function doStay(ctx: Ctx, p: PlayerState) {
  const { s } = ctx;
  p.status = 'stayed';
  s.pending = null;
  ctx.events.push({ e: 'stay', playerId: p.id, banked: currentScore(p) });
  s.stack.push({ t: 'nextTurn', afterId: p.id });
}

/** Default choice used when a decision timer expires or a chooser leaves. */
function autoResolvePending(ctx: Ctx) {
  const { s } = ctx;
  const pend = s.pending;
  if (!pend) throw new GameError('INVALID_ACTION', 'Nothing to time out');
  if (pend.kind === 'turn') {
    const p = player(s, pend.playerId);
    ctx.events.push({ e: 'timeout', playerId: p.id });
    // Safe default: stay if allowed, otherwise the player must draw.
    if (canStay(p)) doStay(ctx, p);
    else {
      s.pending = null;
      s.stack.push({ t: 'nextTurn', afterId: p.id });
      drawFor(ctx, p.id, 'hit', null);
    }
    return;
  }
  ctx.events.push({ e: 'timeout', playerId: pend.chooserId });
  // Freeze defaults to the chooser (banking their own score); other cards go
  // to the first eligible player clockwise from the chooser.
  let target = pend.eligible[0];
  if (pend.action === 'flipThree') target = pend.eligible.find((id) => id !== pend.chooserId) ?? target;
  s.pending = null;
  applyTargeted(ctx, pend.chooserId, target, pend.action, takeLimbo(s, pend.cardId));
}

function leave(ctx: Ctx, playerId: string) {
  const { s } = ctx;
  const p = player(s, playerId);
  if (p.left) return;
  p.left = true;
  ctx.events.push({ e: 'playerLeft', playerId });
  const remaining = s.players.filter((x) => !x.left);

  if (s.phase === 'round') {
    // Resolve any decision the leaving player owed.
    const pend = s.pending;
    if (pend && pend.kind === 'target' && pend.chooserId === playerId) autoResolvePending(ctx);
    if (p.status === 'active') {
      if (s.pending && s.pending.kind === 'turn' && s.pending.playerId === playerId) {
        s.pending = null;
        s.stack.push({ t: 'nextTurn', afterId: playerId });
      }
      p.status = 'stayed';
    }
    if (s.pending && s.pending.kind === 'target') {
      s.pending.eligible = s.pending.eligible.filter((id) => id !== playerId);
      if (s.pending.eligible.length === 0) {
        const card = takeLimbo(s, s.pending.cardId);
        s.discardPile.push(card);
        s.pending = null;
      }
    }
  }
  if (remaining.length < MIN_PLAYERS) {
    if (s.phase === 'round') endRound(ctx, 'forfeit');
    endGame(ctx, remaining[0]?.id ?? topPlayer(s).id);
  }
}

function topPlayer(s: GameState): PlayerState {
  return s.players.slice().sort((a, b) => b.total - a.total)[0];
}

function endRound(ctx: Ctx, endedBy: RoundResult['endedBy']) {
  const { s } = ctx;
  s.stack = [];
  s.pending = null;
  s.turnPlayerId = null;
  // Cards still waiting for a target go to the discard pile.
  const l = limbo(s);
  s.discardPile.push(...l.splice(0));

  const vaultPlayer = s.players.find((p) => p.vault) ?? null;
  const result: RoundResult = {
    round: s.round,
    dealerId: s.players[s.dealerSeat].id,
    endedBy,
    vaultPlayerId: vaultPlayer?.id ?? null,
    entries: [],
  };
  for (const p of s.players) {
    if (p.status === 'out') continue;
    const busted = p.status === 'busted';
    const breakdown = scoreHand({ numbers: p.numbers, modifiers: p.modifiers, busted, vault: p.vault });
    const previousTotal = p.total;
    p.total += breakdown.total;
    p.stats.roundsPlayed++;
    if (p.vault) p.stats.vaults++;
    if (busted) p.stats.busts++;
    else p.stats.safeRounds++;
    result.entries.push({
      playerId: p.id,
      name: p.name,
      status: p.status,
      numbers: p.numbers.map((c) => (c.type === 'number' ? c.value : 0)),
      modifiers: p.modifiers.flatMap((c) => (c.type === 'modifier' ? [c.modifier] : [])),
      bustValue: p.bustCard && p.bustCard.type === 'number' ? p.bustCard.value : null,
      hadSecondChance: !!p.secondChance,
      breakdown,
      previousTotal,
      newTotal: p.total,
    });
  }
  s.lastRound = result;
  s.history.push(result);
  s.phase = 'roundOver';
  ctx.events.push({ e: 'roundEnd', result });

  // The game ends only after a complete round in which someone reached the
  // target. A tie for the highest score means more rounds are played.
  const contenders = s.players.filter((p) => !p.left);
  const best = Math.max(...contenders.map((p) => p.total));
  if (best >= s.settings.targetScore) {
    const leaders = contenders.filter((p) => p.total === best);
    if (leaders.length === 1) endGame(ctx, leaders[0].id);
  }
}

function endGame(ctx: Ctx, winnerId: string) {
  const { s } = ctx;
  if (s.phase === 'gameOver') return;
  s.phase = 'gameOver';
  s.pending = null;
  s.stack = [];
  s.turnPlayerId = null;
  s.winnerId = winnerId;
  ctx.events.push({ e: 'gameOver', winnerId });
}
