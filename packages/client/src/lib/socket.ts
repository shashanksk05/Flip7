import { io, type Socket } from 'socket.io-client';
import { useSyncExternalStore } from 'react';
import type { ClientToServer, GameEvent, RoomView, ServerToClient, SessionInfo } from '@vault/engine';

type S = Socket<ServerToClient, ClientToServer>;

export interface ClientState {
  connection: 'connecting' | 'connected' | 'reconnecting';
  room: RoomView | null;
  /** Latest batch of narrated events (for animations, sounds, feed). */
  events: { id: number; list: GameEvent[] };
  /** Rolling activity feed. */
  feed: { id: number; event: GameEvent; at: number }[];
  /** Server clock minus local clock. */
  clockOffset: number;
  replaced: boolean;
  resumeFailed: string | null;
}

const SESSION_KEY = 'sv.session';
const NAME_KEY = 'sv.name';

let state: ClientState = {
  connection: 'connecting',
  room: null,
  events: { id: 0, list: [] },
  feed: [],
  clockOffset: 0,
  replaced: false,
  resumeFailed: null,
};
const listeners = new Set<() => void>();
function set(patch: Partial<ClientState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export function useClient(): ClientState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}

export function getSession(): (SessionInfo & { name?: string }) | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
function saveSession(s: SessionInfo | null) {
  if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s));
  else localStorage.removeItem(SESSION_KEY);
}
export const savedName = () => localStorage.getItem(NAME_KEY) ?? '';
const saveName = (n: string) => localStorage.setItem(NAME_KEY, n);

let socket: S | null = null;
let feedId = 0;

function serverUrl(): string | undefined {
  const url = import.meta.env.VITE_SERVER_URL as string | undefined;
  return url && url.length > 0 ? url : undefined;
}

export function getSocket(): S {
  if (socket) return socket;
  const opts = { transports: ['websocket', 'polling'], reconnectionDelayMax: 5000, timeout: 70_000 };
  socket = (serverUrl() ? io(serverUrl()!, opts) : io(opts)) as S;
  socket.on('connect', () => {
    set({ connection: 'connected' });
    // Automatically reclaim our seat after a refresh or network drop.
    const sess = getSession();
    if (sess && (state.room?.code === sess.code || wantedCode === sess.code)) void resume(sess);
  });
  socket.on('disconnect', () => set({ connection: 'reconnecting' }));
  socket.io.on('reconnect_attempt', () => set({ connection: 'reconnecting' }));
  socket.on('room:update', (u) => {
    const now = Date.now();
    const feed = state.feed.concat(u.events.map((event) => ({ id: ++feedId, event, at: now }))).slice(-80);
    set({
      room: u.room,
      events: u.events.length ? { id: state.events.id + 1, list: u.events } : state.events,
      feed,
      clockOffset: u.room.serverTime - now,
      replaced: false,
      resumeFailed: null,
    });
  });
  socket.on('session:replaced', () => set({ replaced: true, room: null }));
  return socket;
}

let wantedCode: string | null = null;
/** Remember which room the current page is about (used to auto-resume). */
export function setWantedRoom(code: string | null) {
  wantedCode = code;
}

type AckRes<T> = ({ ok: true } & T) | { ok: false; error: string; code?: string };

function emit<T = object>(ev: keyof ClientToServer, payload: unknown): Promise<AckRes<T>> {
  const s = getSocket();
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve({ ok: false, error: 'The server is not responding. It may be waking up, please try again in a moment.' }), 75_000);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (s.emit as any)(ev, payload, (res: AckRes<T>) => {
      clearTimeout(timer);
      resolve(res);
    });
  });
}

export async function createRoom(name: string) {
  const res = await emit<SessionInfo>('room:create', { name });
  if (res.ok) {
    saveName(name);
    saveSession({ code: res.code, playerId: res.playerId, token: res.token });
    set({ feed: [] });
  }
  return res;
}

export async function joinRoom(code: string, name: string) {
  const res = await emit<SessionInfo>('room:join', { code, name });
  if (res.ok) {
    saveName(name);
    saveSession({ code: res.code, playerId: res.playerId, token: res.token });
    set({ feed: [] });
  }
  return res;
}

export async function resume(sess: SessionInfo) {
  const res = await emit('room:resume', { code: sess.code, playerId: sess.playerId, token: sess.token });
  if (!res.ok) {
    if (res.code === 'BAD_SESSION') saveSession(null);
    set({ resumeFailed: res.error });
  }
  return res;
}

export async function leaveRoom() {
  await emit('room:leave', {});
  saveSession(null);
  set({ room: null, feed: [] });
}

export const setReady = (ready: boolean) => emit('lobby:ready', { ready });
export const setTurnSeconds = (turnSeconds: number) => emit('lobby:settings', { turnSeconds });
export const startGame = () => emit('lobby:start', {});
export const playAgain = () => emit('game:playAgain', {});

let actionSeq = 0;
export function sendAction(type: 'hit' | 'stay' | 'chooseTarget' | 'continue', targetId?: string) {
  const version = state.room?.game?.version ?? -1;
  const actionId = `${Date.now().toString(36)}-${(actionSeq++).toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  return emit('game:action', { actionId, version, type, targetId });
}

export function clearReplaced() {
  set({ replaced: false });
}
