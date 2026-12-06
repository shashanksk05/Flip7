# Seventh Vault: Architecture (Phase 1)

Seventh Vault is an original, browser-based, real-time multiplayer push-your-luck
card game for 2 to 10 players. It implements the mechanics given in the product
spec (94-card deck, Hit/Stay, Freeze, Flip Three, Second Chance, the seven-unique
numbers bonus, first to 200) with its own name, logo, card art and branding.

## 1. Stack and why

| Layer | Choice | Reason |
|---|---|---|
| Game engine | Pure TypeScript package (`packages/engine`) | Deterministic, no I/O, unit-testable, shared types with client |
| Server | Node 20+, Express, Socket.IO (`packages/server`) | WebSockets with automatic fallback and reconnection, rooms built in |
| Client | React 18, Vite, Tailwind CSS, Framer Motion (`packages/client`) | Fast builds, small bundle, smooth animations, honours reduced motion |
| Database | PostgreSQL (Neon free or Supabase free), via `pg` | Durable state across restarts and free-tier sleeps |
| Hosting | One Render free web service serving API, WebSocket and the built client | One URL, no CORS, WebSockets supported |

### Free-tier findings (checked 2026-12-06)

- **Render free web service**: supports WebSockets; spins down after 15 minutes
  without inbound traffic (open WebSocket messages count as traffic); about one
  minute to wake; 750 instance hours per month; **ephemeral filesystem**, so game
  state must live in a database. Source: render.com/docs/free.
- **Neon free Postgres**: 1 GB storage per project, 100 CU-hours per month,
  compute scales to zero after 5 minutes idle and wakes on the next query.
  Source: neon.com/faqs/free-plan-limits-and-quotas.
- **Supabase free**: projects are paused after 7 days of low activity and need a
  manual resume. Source: supabase.com/docs/guides/platform/free-project-pausing.
  Supported, but Neon is recommended because it wakes automatically.

Consequence: the server is the single source of truth while awake, and every
state change is written to Postgres. When Render sleeps or restarts, the next
request wakes it, rooms are reloaded from Postgres and clients reconnect
automatically to the same seat. Uninterrupted service is **not** promised on the
free tier: the first visitor after a sleep waits about a minute.

Without `DATABASE_URL` (local development) the server persists to a JSON file in
`./data`, which gives the same restart recovery on a developer machine.

## 2. Multiplayer design

- Clients never compute rules. They send *intents* (`hit`, `stay`,
  `chooseTarget`, `nextRound`, lobby actions) over Socket.IO.
- The server validates the sender's identity, room membership, turn ownership,
  the room's current state `version` and a per-action id (dedupe), then calls
  the engine, persists the result and broadcasts a **public view** to the room.
- The public view never contains the draw pile or the discard pile contents
  beyond the top card. Every card in front of a player is face up in this game,
  so no other per-player secret exists.
- Server events also carry a narrated event list for animations and the
  activity feed. Animations play from events but the UI always renders the
  latest authoritative view, so animation timing can never cause disagreement.

### Identity (guest mode)

- Joining or creating a room issues a `playerId` and a 256-bit random
  `sessionToken`. Only a SHA-256 hash of the token is stored server-side.
- The client keeps `{roomCode, playerId, token}` in `localStorage`. On
  reconnect or refresh it re-authenticates with the token and gets its seat back.
- A second connection with the same token replaces the old socket (the older
  tab is told it was taken over).
- Nicknames are display only; two players may not share a nickname in a room.

### Rooms

- Room codes are 6 characters from an unambiguous 32-symbol alphabet
  (about 1.07 billion combinations) generated with `crypto.randomInt`; invite
  links are `https://<host>/r/<CODE>`.
- Capacity 2 to 10; joining a full or started room is rejected (a player with a
  valid token for that room can always rejoin).
- Host can start once 2+ players are present. Ready toggles are shown.
- Host migration: if the host is disconnected for 30 seconds (or leaves),
  host passes to the longest-seated connected player.

### Timers

- Each decision has a turn timer (host picks 20 to 90 seconds in the lobby,
  default 45). When a timer expires the server applies a documented default:
  stay if allowed, otherwise hit; Freeze targets the chooser; Flip Three and a
  passed-on Second Chance go to the next eligible player clockwise. A
  disconnected player's timer is shortened to 15 seconds so the table keeps
  moving.
- Between rounds the summary shows for 20 seconds or until every connected
  player presses Continue.

### Anti-cheat

- Server-authoritative engine, `crypto.randomInt` Fisher-Yates shuffle.
- Unique card ids; draw pile never leaves the server.
- Version check rejects stale or replayed intents; action ids dedupe
  double-clicks; per-socket token-bucket rate limit; join attempts are rate
  limited per IP to stop room-code guessing.
- Inputs validated (names 1 to 16 printable characters, codes match the
  alphabet).

## 3. Game state model and transitions

The engine is a state machine with a LIFO task stack (see
`packages/engine/src/engine.ts`).

```
createGame ─► round ──(all done | 7 unique | no cards)──► roundOver ──nextRound──► round
                                                    └──(unique leader ≥ 200)──► gameOver
```

Inside `round`, exactly one of these holds when waiting for input:

- `pending = {kind:'turn', playerId}`: that player may `hit` or `stay`.
- `pending = {kind:'target', action, chooserId, eligible}`: the chooser must
  pick a target for Freeze, Flip Three or a surplus Second Chance.

Tasks on the stack:

| Task | Meaning |
|---|---|
| `deal(order, index)` | Deal the opening card to the next player (left of dealer first, dealer last); skipped for players already frozen or busted |
| `flipThree(target, remaining, held)` | Target draws the next card; Freeze/Flip Three revealed are set aside in `held` |
| `resolveHeld(owner, cards)` | After a Flip Three, the target plays each set-aside card in order |
| `nextTurn(afterId)` | Give the turn to the next active player clockwise, or end the round |

Player round statuses: `active`, `stayed`, `frozen`, `busted`, `out` (left).

## 4. Rule interpretations (documented decisions)

1. **Held cards when a Flip Three target busts** are discarded, not played
   (the set-aside cards only resolve "provided the target has not busted").
2. **Who chooses held cards' targets**: the Flip Three target, after their
   three cards, in the order revealed. A nested Flip Three runs to completion
   (including its own held cards) before the next held card resolves.
3. **Only one legal target** (e.g. the last active player with Freeze, or a
   single eligible Second Chance receiver): applied automatically.
4. **Action cards during the opening deal** may target any active player,
   including players not yet dealt. A player frozen or busted during the deal is
   skipped; a player who received cards from Flip Three still gets their dealt
   card.
5. **Stay** needs at least one number, modifier or Second Chance in front.
6. **Players still active when someone completes seven numbers** score their
   current cards (not busted).
7. **Deck runs out**: shuffle the discard pile into a new draw pile. Cards in
   front of any player stay out. If both piles are empty the round ends and
   every non-busted player banks their score.
8. **Deck persists across rounds**: cards are discarded at the end of each
   round, not reshuffled into the deck, matching the spec's "discard all cards
   used in the round".
9. **Leaving mid-game**: the player banks and is removed from future rounds;
   their total stays on the leaderboard. If fewer than two players remain the
   game ends and the remaining player wins.
10. **First dealer** is chosen randomly; it moves one seat clockwise each round.

## 5. Database schema

See `packages/server/migrations/001_init.sql`.

- `rooms(id, code, host_player_id, status, max_players, settings, created_at, updated_at)`
- `room_players(id, room_id, display_name, seat, token_hash, connected, ready, joined_at, left_at)`
- `games(id, room_id, status, round, dealer_player_id, target_score, winner_player_id, created_at, finished_at)`
- `game_states(game_id, version, state jsonb, updated_at)`: full engine state
  including draw pile, discard pile and action queue. Only the server's
  database role can read it; nothing is exposed through a public API.
- `round_history(game_id, round, player_id, numbers, modifiers, result, round_score, total_after)`
- `player_totals(player_id, room_id, cumulative_score, games_played, games_won)`

There are no user accounts (guest mode), so the spec's `users` table is folded
into `room_players`. Registration can be added later without changing game
tables.

## 6. Edge cases covered by tests

Duplicate after Second Chance, a second Second Chance with zero, one or many
eligible players, Freeze on self, Freeze when alone, Flip Three bust with held
cards, Second Chance inside Flip Three, nested Flip Three, seven numbers reached
mid Flip Three, zero as a unique number, actions during the deal, players
busted during the deal, deck exhaustion and reshuffle, no cards anywhere,
crossing 200 mid-round, tied leaders, 10 players, 11 players rejected,
timeouts, leaving on turn, leaving down to one player, and a 150-game random
simulation that checks card conservation and scoring after every action.
