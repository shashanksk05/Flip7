import { io as ioc, type Socket } from 'socket.io-client';
import type { AddressInfo } from 'node:net';
import type { ClientToServer, RoomUpdate, ServerToClient } from '@vault/engine';
import { buildApp, type AppOptions } from '../src/app.js';
import { MemoryStore } from '../src/store.js';

export type Client = Socket<ServerToClient, ClientToServer> & { updates: RoomUpdate[]; last(): RoomUpdate };

export async function startServer(opts: Partial<AppOptions> = {}) {
  const store = (opts.store as MemoryStore) ?? new MemoryStore();
  const built = await buildApp({ clientDist: null, ...opts, store });
  await new Promise<void>((r) => built.http.listen(0, r));
  const port = (built.http.address() as AddressInfo).port;
  const clients: Client[] = [];
  const connect = async (): Promise<Client> => {
    const c = ioc(`http://localhost:${port}`, { transports: ['websocket'], forceNew: true, reconnection: false }) as Client;
    c.updates = [];
    c.last = () => c.updates[c.updates.length - 1];
    c.on('room:update', (u) => c.updates.push(u));
    clients.push(c);
    await new Promise<void>((r) => c.on('connect', () => r()));
    return c;
  };
  const stop = async () => {
    clients.forEach((c) => c.disconnect());
    built.gs.stop();
    await built.gs.flush();
    built.io.close();
    await new Promise((r) => built.http.close(r));
  };
  return { ...built, store, port, connect, stop };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function call(c: Client, ev: keyof ClientToServer, payload: any): Promise<any> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return new Promise((resolve) => (c.emit as any)(ev, payload, resolve));
}

export async function waitFor<T>(fn: () => T | undefined | null | false, ms = 3000): Promise<T> {
  const start = Date.now();
  for (;;) {
    const v = fn();
    if (v) return v;
    if (Date.now() - start > ms) throw new Error('waitFor timed out');
    await new Promise((r) => setTimeout(r, 15));
  }
}

let n = 0;
export const aid = () => `a${n++}-${Math.random()}`;
