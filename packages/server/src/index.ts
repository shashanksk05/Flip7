import { buildApp } from './app.js';
import { storeFromEnv } from './store.js';

const port = Number(process.env.PORT ?? 3001);
const corsOrigins = (process.env.CORS_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);

const store = storeFromEnv();
const { http, gs, io, restored } = await buildApp({ store, corsOrigins });

http.listen(port, () => {
  console.log(`[server] Seventh Vault listening on :${port} (store: ${process.env.DATABASE_URL ? 'postgres' : 'file'}, restored rooms: ${restored})`);
});

async function shutdown(sig: string) {
  console.log(`[server] ${sig}: saving state and shutting down`);
  gs.stop();
  await gs.flush().catch(() => {});
  io.close();
  await store.close().catch(() => {});
  process.exit(0);
}
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
