# Deploying Seventh Vault for free

The recommended setup uses two free services and no custom domain:

| Piece | Service | Free tier notes (checked 2026-12-06) |
|---|---|---|
| Game server + website | **Render** free web service | WebSockets supported. Sleeps after 15 minutes with no traffic and takes about a minute to wake. 750 hours/month. Disk is wiped on restart, so state lives in the database. |
| Database | **Neon** free Postgres | 1 GB storage, 100 compute-hours/month, scales to zero after 5 minutes idle and wakes automatically on the next query. |

You get a URL like `https://seventh-vault.onrender.com`. Invitation links look
like `https://seventh-vault.onrender.com/r/ABC123`.

**What to expect on the free tier:** the first visit after 15 quiet minutes
shows a loading page for up to a minute while Render wakes the server. Games
in progress are saved to Postgres after every move, so if the server sleeps or
restarts, players' browsers reconnect automatically and continue from the same
state. Uninterrupted service is not guaranteed on free plans.

## 1. Create the database (Neon)

1. Sign up at https://neon.com (GitHub sign-in works, no card needed).
2. Create a project (pick the region closest to most of your players).
3. On the project dashboard click **Connect** and copy the connection string.
   It looks like
   `postgresql://user:password@ep-xxx.region.aws.neon.tech/neondb?sslmode=require`.

Tables are created automatically the first time the server starts
(`packages/server/migrations/001_init.sql`).

### Alternative: Supabase

Supabase also works: Project Settings → Database → Connection string (use the
**Session pooler** URI, port 5432). Supabase pauses free projects after 7 days
of low activity; you then have to press **Resume** in its dashboard. The schema
enables Row Level Security on every table with no policies, so Supabase's
public Data API cannot read game state.

## 2. Deploy the server (Render)

1. Sign up at https://render.com with GitHub and allow access to this repository.
2. Dashboard → **New** → **Blueprint** → choose this repository. Render reads
   `render.yaml` and proposes one free web service called `seventh-vault`.
3. When asked for `DATABASE_URL`, paste the Neon connection string.
4. Click **Apply**. The first build takes a few minutes
   (`npm ci --include=dev && npm run build`, then `npm start`).
5. When it shows **Live**, open the `.onrender.com` URL. Check
   `https://<your-service>.onrender.com/healthz` returns `{"ok":true,...}`.

Manual alternative (no Blueprint): New → Web Service → this repo, runtime
Node, build command `npm ci --include=dev && npm run build`, start command
`npm start`, instance type Free, health check path `/healthz`, environment
variables `NODE_VERSION=22` and `DATABASE_URL=<neon url>`.

Every push to the default branch redeploys automatically.

## 3. Play

Open the URL, create a room, press **Copy invite link**, and send it to your
friends. They open it, type a nickname and join. The host presses **Start
game** once at least two players are in.

## Environment variables

| Variable | Needed | Meaning |
|---|---|---|
| `DATABASE_URL` | Yes in production | Postgres connection string. Without it the server stores JSON files on local disk, which Render wipes on restart. |
| `PORT` | No | Set by Render automatically. |
| `CORS_ORIGINS` | Only for split hosting | Comma-separated origins allowed to open sockets if the client is hosted elsewhere. |
| `VITE_SERVER_URL` | Only for split hosting | Build-time server URL for a separately hosted client. |

### Optional: client on a separate static host (e.g. Vercel)

Not required. If you want it: deploy `packages/client` with build command
`npm run build -w packages/engine && npm run build -w packages/client`, output
directory `packages/client/dist`, an SPA rewrite of all paths to `/index.html`,
and `VITE_SERVER_URL=https://<your-render-service>.onrender.com`. On Render set
`CORS_ORIGINS=https://<your-vercel-app>.vercel.app`.

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| Page loads slowly or shows "Connecting to the table…" for up to a minute | The free Render service was asleep. Wait; it reconnects on its own. |
| Players see "Reconnecting…" | Network blip or server restart. The client retries every few seconds and reclaims the seat automatically. |
| "That session is no longer valid" | The room was closed (everyone left, or idle for 6+ hours) or the browser storage was cleared. Join again with the code. |
| "This seat is now open in another tab" | The same player opened the game in a second tab or device. Press **Play here instead** to move back. |
| Build fails on Render with missing `tsc` or `vite` | The build command must include `--include=dev`. |
| Server logs `[db] save failed` | Check `DATABASE_URL`; for Neon keep `?sslmode=require`. A Supabase project may be paused: resume it. |
| Render service suspended | The free 750 hours or bandwidth for the month ran out; it resumes next month. |
| Game state lost after a restart | `DATABASE_URL` is not set, so the server used the local disk. Add it and redeploy. |
