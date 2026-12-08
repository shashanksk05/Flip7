/**
 * Wire protocol between the browser client and the server (Socket.IO).
 * Shared so both sides are type-checked against the same contract.
 */
import type { GameEvent } from './types.js';
import type { PublicGameView } from './view.js';

export const NAME_MAX = 16;
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 6;
export const TURN_SECONDS_OPTIONS = [20, 30, 45, 60, 90] as const;

export interface RoomPlayerView {
  id: string;
  name: string;
  seat: number;
  connected: boolean;
  ready: boolean;
  isHost: boolean;
  left: boolean;
}

export interface RoomView {
  code: string;
  status: 'lobby' | 'playing' | 'finished';
  hostId: string;
  you: string;
  settings: { turnSeconds: number };
  players: RoomPlayerView[];
  game: PublicGameView | null;
  /** Deadline (epoch ms) for the current decision or the between-round pause. */
  timer: { deadline: number; playerId: string | null; seconds: number } | null;
  continueVotes: string[];
  serverTime: number;
}

export interface RoomUpdate {
  room: RoomView;
  events: GameEvent[];
}

export type Ack<T = object> = (res: ({ ok: true } & T) | { ok: false; error: string; code?: string }) => void;

export interface SessionInfo {
  code: string;
  playerId: string;
  token: string;
}

export interface ClientToServer {
  'room:create': (p: { name: string }, ack: Ack<SessionInfo>) => void;
  'room:join': (p: { code: string; name: string }, ack: Ack<SessionInfo>) => void;
  'room:resume': (p: SessionInfo, ack: Ack) => void;
  'room:leave': (p: Record<string, never>, ack: Ack) => void;
  'lobby:ready': (p: { ready: boolean }, ack: Ack) => void;
  'lobby:settings': (p: { turnSeconds: number }, ack: Ack) => void;
  'lobby:start': (p: Record<string, never>, ack: Ack) => void;
  'game:action': (
    p: { actionId: string; version: number; type: 'hit' | 'stay' | 'chooseTarget' | 'continue'; targetId?: string },
    ack: Ack,
  ) => void;
  'game:playAgain': (p: Record<string, never>, ack: Ack) => void;
}

export interface ServerToClient {
  'room:update': (u: RoomUpdate) => void;
  'session:replaced': () => void;
  'session:ended': (p: { reason: string }) => void;
}
