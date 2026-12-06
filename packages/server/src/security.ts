import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { NAME_MAX, ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH, type Rng } from '@vault/engine';

/** Cryptographically secure RNG for shuffling on the server. */
export const secureRng: Rng = { int: (max: number) => randomInt(max) };

export function newId(prefix: string): string {
  return `${prefix}_${randomBytes(12).toString('base64url')}`;
}

export function newToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function tokenMatches(token: string, hash: string): boolean {
  const a = Buffer.from(hashToken(token), 'hex');
  const b = Buffer.from(hash, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

export function newRoomCode(): string {
  let s = '';
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) s += ROOM_CODE_ALPHABET[randomInt(ROOM_CODE_ALPHABET.length)];
  return s;
}

export function normalizeCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const c = raw.trim().toUpperCase();
  if (c.length !== ROOM_CODE_LENGTH) return null;
  for (const ch of c) if (!ROOM_CODE_ALPHABET.includes(ch)) return null;
  return c;
}

/** Display names: trimmed, collapsed whitespace, 1-16 printable characters. */
export function normalizeName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  // Strip control characters and angle brackets; React escapes output anyway.
  const n = raw.replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim();
  if (n.length < 1 || [...n].length > NAME_MAX) return null;
  return n;
}

/** Simple token bucket. */
export class Bucket {
  private tokens: number;
  private last = Date.now();
  constructor(private capacity: number, private perSecond: number) {
    this.tokens = capacity;
  }
  take(): boolean {
    const now = Date.now();
    this.tokens = Math.min(this.capacity, this.tokens + ((now - this.last) / 1000) * this.perSecond);
    this.last = now;
    if (this.tokens < 1) return false;
    this.tokens -= 1;
    return true;
  }
}

/** Per-key buckets (e.g. per IP) with periodic cleanup. */
export class KeyedLimiter {
  private buckets = new Map<string, Bucket>();
  constructor(private capacity: number, private perSecond: number) {
    setInterval(() => this.buckets.clear(), 10 * 60_000).unref();
  }
  take(key: string): boolean {
    let b = this.buckets.get(key);
    if (!b) this.buckets.set(key, (b = new Bucket(this.capacity, this.perSecond)));
    return b.take();
  }
}
