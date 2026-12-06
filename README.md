# Seventh Vault

An original, real-time multiplayer push-your-luck card game for 2 to 10 players,
playable in any browser on desktop, tablet or phone. No sign-up: pick a
nickname, create a room, share the link, play.

Draw number cards without repeating one, bank your points before you bust,
crack the vault with seven different numbers, and be first to 200.

## What's inside

| Path | What it is |
|---|---|
| `packages/engine` | Pure TypeScript rules engine: 94-card deck, turns, Freeze / Flip Three / Second Chance, busts, the seven-number vault, scoring, game end. No I/O. Shared types and socket protocol. |
| `packages/server` | Node + Express + Socket.IO server. Server-authoritative: rooms, guest sessions, reconnection, host migration, turn timers, rate limiting, persistence (Postgres or local JSON files). Serves the built client. |
| `packages/server/migrations` | Database schema (`001_init.sql`, applied automatically at startup). |
| `packages/client` | React + Vite + Tailwind + Framer Motion client. Original SVG card art, lobby, table, round results, final results, tutorial, sounds. |
| `e2e/run.mjs` | Browser end-to-end tests (Playwright, real Chromium tabs over real WebSockets). |
| `docs/ARCHITECTURE.md` | Architecture, state machine, rule interpretations, schema, free-tier analysis. |
| `docs/DEPLOYMENT.md` | Free deployment guide (Render + Neon) and troubleshooting. |

## Run it locally

Requirements: Node.js 20 or newer.

```bash
npm install
npm run build        # builds engine, client and server
npm start            # http://localhost:3001
```

Open http://localhost:3001 in two browser windows (or a normal and a private
window) to play against yourself. Other devices on your network can join with
`http://<your-computer-ip>:3001`.

Without `DATABASE_URL`, game state is saved to `./data` so a restart keeps
rooms alive. Copy `.env.example` to `.env` to configure (the server reads real
environment variables; use `export` or your shell's equivalent).

### Development mode (hot reload)

```bash
npm run build -w packages/engine   # once, and after changing the engine
npm run dev -w packages/server     # API + sockets on :3001
npm run dev -w packages/client     # Vite on :5173, proxies sockets to :3001
```

## Tests

```bash
npm test                 # engine unit tests + server/socket integration tests
npm run build && npm run test:e2e   # browser end-to-end tests (needs Playwright + Chromium)
```

To also test the Postgres store, point `TEST_DATABASE_URL` at a disposable
database: `TEST_DATABASE_URL=postgres://... npm test -w packages/server`.

For the e2e tests, install Playwright once with
`npm i -D playwright && npx playwright install chromium`.

## Deploy for free

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). Short version: create a free Neon
Postgres database, create a Render Blueprint from this repo (it reads
`render.yaml`), paste the database URL, and share the `onrender.com` link.

## Rules summary

- 94 cards: numbers 0 to 12 (as many copies as the number, one 0), 3 Freeze,
  3 Flip Three, 3 Second Chance, and +2, +4, +6, +8, +10, x2.
- Hit to draw, Stay to bank. A repeated number busts you (0 points).
- Seven different numbers end the round immediately with a +15 bonus.
- Score = numbers (x2 if you hold x2) + bonus cards + 15 for the vault.
- The game ends after a round in which someone has 200+; highest total wins,
  ties at the top play another round.

Full rules are in the game (Home → Game rules) and in `docs/ARCHITECTURE.md`.
