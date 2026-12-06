import express from 'express';
import { createServer, type Server as HttpServer } from 'node:http';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import type { ClientToServer, ServerToClient } from '@vault/engine';
import { GameServer, type GameServerOptions } from './gameServer.js';
import type { Store } from './store.js';

const here = dirname(fileURLToPath(import.meta.url));

export interface AppOptions extends GameServerOptions {
  store: Store;
  corsOrigins?: string[];
  clientDist?: string | null;
}

/** Build the HTTP + Socket.IO server. Used by index.ts and the tests. */
export async function buildApp(opts: AppOptions) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    next();
  });

  const started = Date.now();
  app.get('/healthz', (_req, res) => {
    res.json({ ok: true, uptime: Math.round((Date.now() - started) / 1000), rooms: gs.rooms.size });
  });

  const dist = opts.clientDist === undefined ? join(here, '..', '..', 'client', 'dist') : opts.clientDist;
  if (dist && existsSync(dist)) {
    app.use(express.static(dist, { index: false, maxAge: '1h', setHeaders: (res, path) => {
      if (path.includes('/assets/')) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    } }));
    // Single-page app: every other GET returns index.html (e.g. /r/ABC123 invite links).
    app.get('*', (_req, res) => res.sendFile(join(dist, 'index.html')));
  }

  const http: HttpServer = createServer(app);
  const io = new Server<ClientToServer, ServerToClient>(http, {
    cors: opts.corsOrigins?.length ? { origin: opts.corsOrigins, credentials: false } : undefined,
    maxHttpBufferSize: 16 * 1024,
    pingInterval: 20_000,
    pingTimeout: 20_000,
    connectionStateRecovery: undefined,
  });
  const gs = new GameServer(io, opts.store, opts);
  await opts.store.init();
  const restored = await gs.restore();
  return { app, http, io, gs, restored };
}
