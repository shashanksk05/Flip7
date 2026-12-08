/**
 * Tiny synthesized sound kit (Web Audio). No audio files to download.
 */
let ctx: AudioContext | null = null;
let muted = localStorage.getItem('sv.muted') === '1';
const subs = new Set<(m: boolean) => void>();

export const isMuted = () => muted;
export function setMuted(m: boolean) {
  muted = m;
  localStorage.setItem('sv.muted', m ? '1' : '0');
  subs.forEach((f) => f(m));
}
export function onMuted(f: (m: boolean) => void) {
  subs.add(f);
  return () => subs.delete(f);
}

function ac(): AudioContext | null {
  if (muted) return null;
  try {
    if (!ctx) ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(freq: number, dur: number, opts: { type?: OscillatorType; gain?: number; delay?: number; slide?: number } = {}) {
  const c = ac();
  if (!c) return;
  const t0 = c.currentTime + (opts.delay ?? 0);
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = opts.type ?? 'sine';
  o.frequency.setValueAtTime(freq, t0);
  if (opts.slide) o.frequency.exponentialRampToValueAtTime(opts.slide, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(opts.gain ?? 0.12, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(c.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}

function noise(dur: number, opts: { gain?: number; delay?: number; freq?: number } = {}) {
  const c = ac();
  if (!c) return;
  const t0 = c.currentTime + (opts.delay ?? 0);
  const buf = c.createBuffer(1, Math.floor(c.sampleRate * dur), c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = opts.freq ?? 2500;
  const g = c.createGain();
  g.gain.value = opts.gain ?? 0.15;
  src.connect(f).connect(g).connect(c.destination);
  src.start(t0);
}

export const sfx = {
  draw: () => noise(0.09, { freq: 3200, gain: 0.12 }),
  flip: () => { noise(0.05, { freq: 5000, gain: 0.08 }); tone(880, 0.06, { gain: 0.03, type: 'triangle' }); },
  place: () => tone(220, 0.08, { type: 'triangle', gain: 0.08 }),
  bust: () => { tone(160, 0.45, { type: 'sawtooth', gain: 0.07, slide: 60 }); noise(0.2, { freq: 400, gain: 0.12 }); },
  freeze: () => [1568, 2093, 2637].forEach((f, i) => tone(f, 0.5, { gain: 0.04, delay: i * 0.06, type: 'sine' })),
  shield: () => { tone(523, 0.25, { gain: 0.06 }); tone(784, 0.35, { gain: 0.05, delay: 0.08 }); },
  flipThree: () => [392, 523, 659].forEach((f, i) => tone(f, 0.15, { gain: 0.06, delay: i * 0.09, type: 'triangle' })),
  vault: () => [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.35, { gain: 0.07, delay: i * 0.08, type: 'triangle' })),
  round: () => { tone(659, 0.3, { gain: 0.06 }); tone(988, 0.5, { gain: 0.05, delay: 0.12 }); },
  turn: () => tone(1175, 0.12, { gain: 0.04 }),
  victory: () => [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => tone(f, 0.4, { gain: 0.07, delay: i * 0.12, type: 'triangle' })),
};
