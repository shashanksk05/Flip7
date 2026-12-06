import type { GameState } from '@vault/engine';

export interface RoomPlayer {
  id: string;
  name: string;
  seat: number;
  tokenHash: string;
  connected: boolean;
  ready: boolean;
  left: boolean;
  joinedAt: number;
  disconnectedAt: number | null;
}

/** Serializable room record (what gets persisted). */
export interface RoomRecord {
  id: string;
  code: string;
  hostId: string;
  status: 'lobby' | 'playing' | 'finished' | 'closed';
  settings: { turnSeconds: number };
  players: RoomPlayer[];
  gameId: string | null;
  game: GameState | null;
  continueVotes: string[];
  createdAt: number;
  updatedAt: number;
}
