import { motion, useReducedMotion } from 'framer-motion';
import { Card } from '../cards/Card';
import type { Card as CardT } from '@vault/engine';

const floaters: { card: CardT; x: string; y: string; r: number; d: number }[] = [
  { card: { id: 'f1', type: 'number', value: 7 }, x: '6%', y: '18%', r: -14, d: 0 },
  { card: { id: 'f2', type: 'action', action: 'freeze' }, x: '84%', y: '14%', r: 12, d: 1.2 },
  { card: { id: 'f3', type: 'number', value: 12 }, x: '10%', y: '70%', r: 9, d: 2.1 },
  { card: { id: 'f4', type: 'modifier', modifier: 'times2' }, x: '80%', y: '66%', r: -10, d: 0.6 },
  { card: { id: 'f5', type: 'action', action: 'secondChance' }, x: '48%', y: '86%', r: 4, d: 1.7 },
  { card: { id: 'f6', type: 'number', value: 3 }, x: '92%', y: '40%', r: 18, d: 2.6 },
];

/** Slowly drifting cards behind the home screen. Static when reduced motion is on. */
export function Background() {
  const reduce = useReducedMotion();
  return (
    <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden>
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(212,165,60,0.10),transparent_60%)]" />
      {floaters.map((f) => (
        <motion.div
          key={f.card.id}
          className="absolute opacity-[0.22] blur-[0.3px]"
          style={{ left: f.x, top: f.y, rotate: f.r }}
          animate={reduce ? undefined : { y: [0, -18, 0], rotate: [f.r, f.r + 4, f.r] }}
          transition={{ duration: 9, repeat: Infinity, ease: 'easeInOut', delay: f.d }}
        >
          <Card card={f.card} size="lg" />
        </motion.div>
      ))}
    </div>
  );
}
