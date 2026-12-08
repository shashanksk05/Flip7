import { describe, expect, it } from 'vitest';
import { createGame } from '../src/engine.js';
import { GameError } from '../src/types.js';
import { act, F3, FZ, game, m, n, nums, P, rng, SC } from './helpers.js';

const filler = () => Array.from({ length: 30 }, (_, i) => n((i % 12) + 1)); // never reached in most tests

describe('turns and drawing', () => {
  it('deals one card each starting left of the dealer; first turn left of dealer', () => {
    const { state } = game(3, [n(5), n(6), n(7), ...filler()]);
    expect(nums(state, 'p0')).toEqual([5]);
    expect(nums(state, 'p1')).toEqual([6]);
    expect(nums(state, 'p2')).toEqual([7]); // dealer dealt last
    expect(state.pending).toEqual({ kind: 'turn', playerId: 'p0' });
  });

  it('adds a unique number and passes the turn clockwise', () => {
    let { state } = game(2, [n(5), n(7), n(3), ...filler()]);
    ({ state } = act(state, { type: 'hit', playerId: 'p0' }));
    expect(nums(state, 'p0')).toEqual([5, 3]);
    expect(state.pending).toEqual({ kind: 'turn', playerId: 'p1' });
  });

  it('busts on a duplicate number and scores zero', () => {
    let { state } = game(2, [n(5), n(7), n(5), ...filler()]);
    let r = act(state, { type: 'hit', playerId: 'p0' });
    state = r.state;
    expect(P(state, 'p0').status).toBe('busted');
    expect(r.events.some((e) => e.e === 'bust')).toBe(true);
    ({ state } = act(state, { type: 'stay', playerId: 'p1' }));
    expect(state.phase).toBe('roundOver');
    expect(P(state, 'p0').total).toBe(0);
    expect(P(state, 'p1').total).toBe(7);
  });

  it('counts the zero card as a unique number', () => {
    let { state } = game(2, [n(0), n(7), n(0), ...filler()]);
    expect(nums(state, 'p0')).toEqual([0]);
    ({ state } = act(state, { type: 'hit', playerId: 'p0' }));
    expect(P(state, 'p0').status).toBe('busted');
  });

  it('rejects out-of-turn and wrong-player actions', () => {
    const { state } = game(2, [n(5), n(7), ...filler()]);
    expect(() => act(state, { type: 'hit', playerId: 'p1' })).toThrow(GameError);
    expect(() => act(state, { type: 'stay', playerId: 'p1' })).toThrow(/not your turn/);
    expect(() => act(state, { type: 'hit', playerId: 'nobody' })).toThrow(GameError);
    expect(() => act(state, { type: 'chooseTarget', playerId: 'p0', targetId: 'p1' })).toThrow(GameError);
  });

  it('allows no action after staying or busting', () => {
    let { state } = game(3, [n(5), n(6), n(7), n(5), ...filler()]);
    ({ state } = act(state, { type: 'stay', playerId: 'p0' }));
    expect(() => act(state, { type: 'hit', playerId: 'p0' })).toThrow(GameError);
    ({ state } = act(state, { type: 'hit', playerId: 'p1' })); // draws 5, fine
    ({ state } = act(state, { type: 'hit', playerId: 'p2' })); // draws filler 1
    // p0 stayed so the turn skips to p1
    expect(state.pending).toEqual({ kind: 'turn', playerId: 'p1' });
  });

  it('requires at least one card in front to stay', () => {
    // p0 is dealt Freeze, gives it to p1, so p0 has nothing in front.
    let { state } = game(3, [FZ(), n(6), n(7), ...filler()]);
    expect(state.pending).toMatchObject({ kind: 'target', chooserId: 'p0', action: 'freeze' });
    ({ state } = act(state, { type: 'chooseTarget', playerId: 'p0', targetId: 'p1' }));
    expect(P(state, 'p1').status).toBe('frozen');
    expect(nums(state, 'p1')).toEqual([]); // skipped in the deal
    expect(nums(state, 'p2')).toEqual([6]);
    expect(state.pending).toEqual({ kind: 'turn', playerId: 'p0' });
    expect(() => act(state, { type: 'stay', playerId: 'p0' })).toThrow(/at least one card/);
  });
});

describe('Second Chance', () => {
  it('protects against one duplicate; both cards are discarded', () => {
    let { state } = game(2, [SC(), n(7), n(5), n(2), n(5), ...filler()]);
    expect(P(state, 'p0').secondChance).not.toBeNull();
    ({ state } = act(state, { type: 'hit', playerId: 'p0' })); // 5
    ({ state } = act(state, { type: 'hit', playerId: 'p1' })); // 2
    const r = act(state, { type: 'hit', playerId: 'p0' }); // duplicate 5
    state = r.state;
    expect(P(state, 'p0').status).toBe('active');
    expect(P(state, 'p0').secondChance).toBeNull();
    expect(nums(state, 'p0')).toEqual([5]);
    expect(state.discardPile).toHaveLength(2);
    expect(r.events.some((e) => e.e === 'secondChanceUsed')).toBe(true);
  });

  it('a second Second Chance must be given to an active player without one (choice)', () => {
    let { state } = game(3, [SC(), n(1), n(2), SC(), ...filler()]);
    ({ state } = act(state, { type: 'hit', playerId: 'p0' }));
    expect(state.pending).toMatchObject({ kind: 'target', action: 'secondChance', chooserId: 'p0', eligible: ['p1', 'p2'] });
    expect(() => act(state, { type: 'chooseTarget', playerId: 'p0', targetId: 'p0' })).toThrow(/cannot be targeted/);
    ({ state } = act(state, { type: 'chooseTarget', playerId: 'p0', targetId: 'p2' }));
    expect(P(state, 'p2').secondChance).not.toBeNull();
    expect(state.pending).toEqual({ kind: 'turn', playerId: 'p1' });
  });

  it('is given automatically when only one player is eligible', () => {
    let { state } = game(2, [SC(), n(4), SC(), ...filler()]);
    ({ state } = act(state, { type: 'hit', playerId: 'p0' }));
    expect(P(state, 'p1').secondChance).not.toBeNull();
    expect(state.pending).toEqual({ kind: 'turn', playerId: 'p1' });
  });

  it('is discarded when nobody is eligible', () => {
    let { state } = game(2, [SC(), SC(), SC(), ...filler()]);
    const r = act(state, { type: 'hit', playerId: 'p0' });
    expect(r.events.some((e) => e.e === 'secondChanceDiscarded')).toBe(true);
    expect(r.state.discardPile).toHaveLength(1);
  });

  it('unused Second Chance cards are discarded at the end of the round', () => {
    let { state } = game(2, [SC(), n(4), n(9), ...filler()]);
    ({ state } = act(state, { type: 'stay', playerId: 'p0' }));
    ({ state } = act(state, { type: 'stay', playerId: 'p1' }));
    expect(state.lastRound!.entries[0].breakdown.total).toBe(0);
    ({ state } = act(state, { type: 'nextRound' }));
    expect(state.discardPile.some((c) => c.type === 'action' && c.action === 'secondChance')).toBe(true);
  });
});

describe('Freeze', () => {
  it('lets the drawer choose any active player, including themselves', () => {
    let { state } = game(3, [n(5), n(6), n(7), FZ(), ...filler()]);
    ({ state } = act(state, { type: 'hit', playerId: 'p0' }));
    expect(state.pending).toMatchObject({ kind: 'target', action: 'freeze', chooserId: 'p0', eligible: ['p0', 'p1', 'p2'] });
    ({ state } = act(state, { type: 'chooseTarget', playerId: 'p0', targetId: 'p1' }));
    expect(P(state, 'p1').status).toBe('frozen');
    expect(state.pending).toEqual({ kind: 'turn', playerId: 'p2' });
  });

  it('only the drawer may choose the target', () => {
    let { state } = game(3, [n(5), n(6), n(7), FZ(), ...filler()]);
    ({ state } = act(state, { type: 'hit', playerId: 'p0' }));
    expect(() => act(state, { type: 'chooseTarget', playerId: 'p1', targetId: 'p1' })).toThrow(/not your decision/);
  });

  it('must target self when the drawer is the only active player; banks the score', () => {
    let { state } = game(2, [n(5), n(6), FZ(), ...filler()]);
    ({ state } = act(state, { type: 'stay', playerId: 'p0' }));
    ({ state } = act(state, { type: 'hit', playerId: 'p1' }));
    expect(P(state, 'p1').status).toBe('frozen');
    expect(state.phase).toBe('roundOver');
    expect(P(state, 'p0').total).toBe(5);
    expect(P(state, 'p1').total).toBe(6);
  });
});

describe('Flip Three', () => {
  it('target receives the next three cards', () => {
    let { state } = game(2, [n(5), n(6), F3(), n(1), n(2), n(3), ...filler()]);
    ({ state } = act(state, { type: 'hit', playerId: 'p0' }));
    expect(state.pending).toMatchObject({ kind: 'target', action: 'flipThree', eligible: ['p0', 'p1'] });
    ({ state } = act(state, { type: 'chooseTarget', playerId: 'p0', targetId: 'p1' }));
    expect(nums(state, 'p1')).toEqual([6, 1, 2, 3]);
    expect(state.pending).toEqual({ kind: 'turn', playerId: 'p1' });
  });

  it('stops immediately when the target busts', () => {
    const sentinel = n(11);
    let { state } = game(2, [n(5), n(6), F3(), n(1), n(6), sentinel, ...filler()]);
    ({ state } = act(state, { type: 'hit', playerId: 'p0' }));
    ({ state } = act(state, { type: 'chooseTarget', playerId: 'p0', targetId: 'p1' }));
    expect(P(state, 'p1').status).toBe('busted');
    expect(state.drawPile[0].id).toBe(sentinel.id);
  });

  it('resolves a Second Chance drawn during the sequence immediately', () => {
    let { state } = game(2, [n(5), n(6), F3(), SC(), n(6), n(1), ...filler()]);
    ({ state } = act(state, { type: 'hit', playerId: 'p0' }));
    ({ state } = act(state, { type: 'chooseTarget', playerId: 'p0', targetId: 'p1' }));
    expect(P(state, 'p1').status).toBe('active');
    expect(nums(state, 'p1')).toEqual([6, 1]);
  });

  it('holds Freeze revealed during the sequence and resolves it afterwards', () => {
    let { state } = game(2, [n(5), n(6), F3(), n(1), FZ(), n(2), ...filler()]);
    ({ state } = act(state, { type: 'hit', playerId: 'p0' }));
    const r = act(state, { type: 'chooseTarget', playerId: 'p0', targetId: 'p1' });
    state = r.state;
    expect(r.events.some((e) => e.e === 'actionHeld')).toBe(true);
    expect(nums(state, 'p1')).toEqual([6, 1, 2]); // all three cards drawn first
    expect(state.pending).toMatchObject({ kind: 'target', action: 'freeze', chooserId: 'p1', eligible: ['p1', 'p0'] });
    ({ state } = act(state, { type: 'chooseTarget', playerId: 'p1', targetId: 'p0' }));
    expect(P(state, 'p0').status).toBe('frozen');
    expect(state.pending).toEqual({ kind: 'turn', playerId: 'p1' });
  });

  it('discards held action cards when the target busts', () => {
    let { state } = game(2, [n(5), n(6), F3(), FZ(), n(6), ...filler()]);
    ({ state } = act(state, { type: 'hit', playerId: 'p0' }));
    const r = act(state, { type: 'chooseTarget', playerId: 'p0', targetId: 'p1' });
    expect(P(r.state, 'p1').status).toBe('busted');
    expect(r.events.some((e) => e.e === 'actionHeldDiscarded')).toBe(true);
    expect(r.state.pending).toEqual({ kind: 'turn', playerId: 'p0' });
  });

  it('handles nested Flip Three: held one is played after the sequence', () => {
    let { state } = game(3, [n(1), n(2), n(3), F3(), F3(), n(4), n(5), n(6), n(7), n(8), ...filler()]);
    ({ state } = act(state, { type: 'hit', playerId: 'p0' }));
    ({ state } = act(state, { type: 'chooseTarget', playerId: 'p0', targetId: 'p1' }));
    expect(nums(state, 'p1')).toEqual([2, 4, 5]);
    expect(state.pending).toMatchObject({ kind: 'target', action: 'flipThree', chooserId: 'p1' });
    ({ state } = act(state, { type: 'chooseTarget', playerId: 'p1', targetId: 'p2' }));
    expect(nums(state, 'p2')).toEqual([3, 6, 7, 8]);
    expect(state.pending).toEqual({ kind: 'turn', playerId: 'p1' });
  });

  it('can be played on yourself', () => {
    let { state } = game(2, [n(5), n(6), F3(), n(1), n(2), n(3), ...filler()]);
    ({ state } = act(state, { type: 'hit', playerId: 'p0' }));
    ({ state } = act(state, { type: 'chooseTarget', playerId: 'p0', targetId: 'p0' }));
    expect(nums(state, 'p0')).toEqual([5, 1, 2, 3]);
  });
});

describe('seven unique numbers', () => {
  it('ends the round immediately, including mid Flip Three, with the 15 point bonus', () => {
    const sentinel = n(7);
    const deck = [n(10), n(0), n(11), n(1), n(12), n(2), n(9), n(3), n(8), n(4), F3(), n(5), n(6), sentinel, ...filler()];
    let { state } = game(2, deck);
    const seq: [string, 'hit'][] = [
      ['p0', 'hit'], ['p1', 'hit'], ['p0', 'hit'], ['p1', 'hit'], ['p0', 'hit'], ['p1', 'hit'], ['p0', 'hit'], ['p1', 'hit'],
    ];
    for (const [pid] of seq) ({ state } = act(state, { type: 'hit', playerId: pid }));
    ({ state } = act(state, { type: 'hit', playerId: 'p0' })); // Flip Three
    const r = act(state, { type: 'chooseTarget', playerId: 'p0', targetId: 'p1' });
    state = r.state;
    expect(nums(state, 'p1')).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(state.phase).toBe('roundOver');
    expect(state.drawPile[0].id).toBe(sentinel.id); // third card never drawn
    expect(state.lastRound!.vaultPlayerId).toBe('p1');
    expect(P(state, 'p1').total).toBe(21 + 15);
    expect(P(state, 'p0').total).toBe(10 + 11 + 12 + 9 + 8); // active, not busted: normal score
    expect(P(state, 'p1').stats.vaults).toBe(1);
  });

  it('busted players get 0 and stayed players keep their banked score when someone hits seven', () => {
    let { state } = game(3, [n(1), n(9), n(12), n(2), n(9), n(3), n(4), n(5), n(6), n(7), ...filler()]);
    // deal: p0=1, p1=9, p2=12
    ({ state } = act(state, { type: 'hit', playerId: 'p0' })); // 2
    ({ state } = act(state, { type: 'hit', playerId: 'p1' })); // 9 -> bust
    ({ state } = act(state, { type: 'stay', playerId: 'p2' })); // banks 12
    for (let i = 0; i < 5; i++) ({ state } = act(state, { type: 'hit', playerId: 'p0' }));
    expect(state.phase).toBe('roundOver');
    const byId = Object.fromEntries(state.lastRound!.entries.map((e) => [e.playerId, e.breakdown.total]));
    expect(byId).toEqual({ p0: 1 + 2 + 3 + 4 + 5 + 6 + 7 + 15, p1: 0, p2: 12 });
  });
});

describe('opening deal with action cards', () => {
  it('resolves Flip Three during the deal, then the deal continues', () => {
    let { state } = game(2, [F3(), n(1), n(2), n(3), n(4), ...filler()]);
    expect(state.pending).toMatchObject({ kind: 'target', chooserId: 'p0', action: 'flipThree' });
    ({ state } = act(state, { type: 'chooseTarget', playerId: 'p0', targetId: 'p1' }));
    expect(nums(state, 'p1')).toEqual([1, 2, 3, 4]);
    expect(state.pending).toEqual({ kind: 'turn', playerId: 'p0' });
  });

  it('a player can be busted during the deal and is skipped', () => {
    let { state } = game(2, [F3(), n(1), n(1), n(9), ...filler()]);
    ({ state } = act(state, { type: 'chooseTarget', playerId: 'p0', targetId: 'p1' }));
    expect(P(state, 'p1').status).toBe('busted');
    expect(state.drawPile[0].type === 'number' && state.drawPile[0].value).toBe(9);
    expect(state.pending).toEqual({ kind: 'turn', playerId: 'p0' });
  });
});

describe('round flow and winning', () => {
  it('rotates the dealer, discards cards and keeps cumulative totals', () => {
    let { state } = game(2, [n(5), n(7), n(3), n(4), ...filler()]);
    expect(state.dealerSeat).toBe(1);
    ({ state } = act(state, { type: 'stay', playerId: 'p0' }));
    ({ state } = act(state, { type: 'stay', playerId: 'p1' }));
    expect(state.phase).toBe('roundOver');
    ({ state } = act(state, { type: 'nextRound' }));
    expect(state.round).toBe(2);
    expect(state.dealerSeat).toBe(0);
    expect(state.discardPile).toHaveLength(2);
    // dealer is p0 now so p1 is dealt first and starts
    expect(nums(state, 'p1')).toEqual([3]);
    expect(nums(state, 'p0')).toEqual([4]);
    expect(state.pending).toEqual({ kind: 'turn', playerId: 'p1' });
    expect(P(state, 'p0').total).toBe(5);
    expect(P(state, 'p1').total).toBe(7);
  });

  it('reshuffles only the discard pile, never cards in front of players', () => {
    let { state } = game(2, [n(1), n(2), n(3)]);
    ({ state } = act(state, { type: 'stay', playerId: 'p0' }));
    ({ state } = act(state, { type: 'stay', playerId: 'p1' }));
    const r = act(state, { type: 'nextRound' });
    state = r.state;
    expect(r.events.some((e) => e.e === 'reshuffle' && e.count === 2)).toBe(true);
    expect(nums(state, 'p1')).toEqual([3]);
    const inFront = state.players.flatMap((p) => p.numbers).length;
    expect(inFront + state.drawPile.length + state.discardPile.length).toBe(3);
  });

  it('ends the round when no card can be drawn at all', () => {
    let { state } = game(2, [n(1), n(2), n(3)]);
    ({ state } = act(state, { type: 'hit', playerId: 'p0' }));
    ({ state } = act(state, { type: 'hit', playerId: 'p1' }));
    expect(state.phase).toBe('roundOver');
    expect(state.lastRound!.endedBy).toBe('noCards');
  });

  it('does not end the game mid-round when a player passes the target', () => {
    let { state } = game(2, [n(12), n(2), n(3), ...filler()], 10);
    ({ state } = act(state, { type: 'stay', playerId: 'p0' }));
    expect(state.phase).toBe('round');
    ({ state } = act(state, { type: 'hit', playerId: 'p1' }));
    expect(state.phase).toBe('round');
    ({ state } = act(state, { type: 'stay', playerId: 'p1' }));
    expect(state.phase).toBe('gameOver');
    expect(state.winnerId).toBe('p0');
  });

  it('plays extra rounds when the top scores tie above the target', () => {
    let { state } = game(2, [n(12), n(12), n(5), n(3), ...filler()], 10);
    ({ state } = act(state, { type: 'stay', playerId: 'p0' }));
    ({ state } = act(state, { type: 'stay', playerId: 'p1' }));
    expect(state.phase).toBe('roundOver');
    expect(state.winnerId).toBeNull();
    ({ state } = act(state, { type: 'nextRound' }));
    // dealer p0, p1 dealt 5 then p0 dealt 3
    ({ state } = act(state, { type: 'stay', playerId: 'p1' }));
    ({ state } = act(state, { type: 'stay', playerId: 'p0' }));
    expect(state.phase).toBe('gameOver');
    expect(state.winnerId).toBe('p1');
    expect(P(state, 'p1').total).toBe(17);
    expect(() => act(state, { type: 'nextRound' })).toThrow(/over/);
  });

  it('handles scores well above 200 and picks the highest', () => {
    let { state } = game(2, [n(12), n(11), ...filler()], 5);
    ({ state } = act(state, { type: 'stay', playerId: 'p0' }));
    ({ state } = act(state, { type: 'stay', playerId: 'p1' }));
    expect(state.winnerId).toBe('p0');
  });

  it('supports 10 players and rejects 1 or 11', () => {
    const mk = (k: number) => Array.from({ length: k }, (_, i) => ({ id: `x${i}`, name: `X${i}` }));
    const { state } = createGame(mk(10), rng);
    expect(state.players).toHaveLength(10);
    expect(() => createGame(mk(11), rng)).toThrow(/At most 10/);
    expect(() => createGame(mk(1), rng)).toThrow(/at least 2/);
  });
});

describe('timeouts and leaving', () => {
  it('timeout stays when possible, otherwise hits', () => {
    let { state } = game(2, [n(5), n(7), ...filler()]);
    ({ state } = act(state, { type: 'timeout' }));
    expect(P(state, 'p0').status).toBe('stayed');
  });

  it('timeout on a Freeze choice freezes the chooser', () => {
    let { state } = game(3, [n(5), n(6), n(7), FZ(), ...filler()]);
    ({ state } = act(state, { type: 'hit', playerId: 'p0' }));
    ({ state } = act(state, { type: 'timeout' }));
    expect(P(state, 'p0').status).toBe('frozen');
  });

  it('a leaving player on turn is stayed and play continues', () => {
    let { state } = game(3, [n(5), n(6), n(7), ...filler()]);
    ({ state } = act(state, { type: 'leave', playerId: 'p0' }));
    expect(state.pending).toEqual({ kind: 'turn', playerId: 'p1' });
    ({ state } = act(state, { type: 'stay', playerId: 'p1' }));
    ({ state } = act(state, { type: 'stay', playerId: 'p2' }));
    ({ state } = act(state, { type: 'nextRound' }));
    expect(P(state, 'p0').status).toBe('out');
    expect(P(state, 'p0').numbers).toHaveLength(0);
  });

  it('the game ends when fewer than two players remain', () => {
    let { state } = game(2, [n(5), n(6), ...filler()]);
    ({ state } = act(state, { type: 'leave', playerId: 'p1' }));
    expect(state.phase).toBe('gameOver');
    expect(state.winnerId).toBe('p0');
  });
});
