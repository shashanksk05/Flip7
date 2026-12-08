import { memo, useId } from 'react';
import { motion } from 'framer-motion';
import type { Card as CardT } from '@vault/engine';
import { ACTION_META, NUMBER_ACCENTS, cardTitle } from '../lib/cards';

/**
 * Original Seventh Vault card art, drawn entirely in SVG.
 * viewBox is 100 x 140 (5:7). Every face shares the same frame so the deck
 * feels like one family, while each category has its own colour system.
 */

export type CardSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';
const WIDTH: Record<CardSize, number> = { xs: 34, sm: 46, md: 62, lg: 84, xl: 120 };

interface Props {
  card?: CardT | null;
  faceDown?: boolean;
  size?: CardSize;
  /** Animate a flip from the back when the card first appears. */
  flipIn?: boolean;
  dim?: boolean;
  highlight?: 'bust' | 'shield' | 'freeze' | null;
  onClick?: () => void;
  className?: string;
}

export const Card = memo(function Card({ card, faceDown, size = 'md', flipIn, dim, highlight, onClick, className = '' }: Props) {
  const w = WIDTH[size];
  const h = Math.round(w * 1.4);
  const face = !card || faceDown ? <CardBack /> : <CardFace card={card} />;
  const ring =
    highlight === 'bust'
      ? 'ring-[3px] ring-red-500 shadow-[0_0_18px_rgba(239,68,68,0.45)]'
      : highlight === 'shield'
        ? 'ring-[3px] ring-emerald-400'
        : highlight === 'freeze'
          ? 'ring-[3px] ring-sky-400'
          : '';
  return (
    <motion.button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      aria-label={card && !faceDown ? cardTitle(card) : 'Face-down card'}
      title={card && !faceDown ? cardTitle(card) : undefined}
      className={`relative shrink-0 rounded-[11%/7.9%] shadow-card [perspective:600px] focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-300 ${onClick ? 'cursor-pointer hover:-translate-y-1 transition-transform' : 'cursor-default'} ${dim ? 'opacity-45 grayscale-[40%]' : ''} ${ring} ${className}`}
      style={{ width: w, height: h }}
      initial={flipIn ? { rotateY: 180, y: -24, opacity: 0, scale: 0.85 } : false}
      animate={{ rotateY: 0, y: 0, opacity: 1, scale: 1 }}
      transition={{ type: 'spring', stiffness: 260, damping: 24 }}
    >
      {face}
    </motion.button>
  );
});

const DISPLAY = 'Outfit Variable, system-ui, sans-serif';

const ACTION_FILL = {
  freeze: ['#4cc9ff', '#2563eb'],
  flipThree: ['#ff9a62', '#f43f5e'],
  secondChance: ['#4ee0a6', '#059669'],
} as const;

/** White (or gradient) rounded card body shared by every face. */
function Frame({ fill, children, border = '#e4def6' }: { fill?: readonly [string, string]; children: React.ReactNode; border?: string }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg viewBox="0 0 100 140" className="absolute inset-0 h-full w-full" aria-hidden>
      <defs>
        <linearGradient id={`bg${id}`} x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0" stopColor={fill ? fill[0] : '#ffffff'} />
          <stop offset="1" stopColor={fill ? fill[1] : '#f7f5ff'} />
        </linearGradient>
      </defs>
      <rect x="0.75" y="0.75" width="98.5" height="138.5" rx="11" fill={`url(#bg${id})`} stroke={fill ? 'rgba(255,255,255,0.55)' : border} strokeWidth="1.5" />
      {children}
    </svg>
  );
}

function Corner({ text, color, size = 15 }: { text: string; color: string; size?: number }) {
  const t = (
    <text x="13" y="22" fontFamily={DISPLAY} fontWeight="800" fontSize={size} fill={color} textAnchor="middle">
      {text}
    </text>
  );
  return (
    <>
      {t}
      <g transform="rotate(180 50 70)">{t}</g>
    </>
  );
}

export function CardFace({ card }: { card: CardT }) {
  if (card.type === 'number') {
    const c = NUMBER_ACCENTS[card.value];
    const label = String(card.value);
    return (
      <Frame>
        {/* soft colour blob + confetti dots: each value gets its own hue */}
        <circle cx="50" cy="70" r="31" fill={c} opacity="0.12" />
        <circle cx="50" cy="70" r="31" fill="none" stroke={c} strokeOpacity="0.35" strokeWidth="1.2" strokeDasharray="2 3.2" />
        <circle cx="82" cy="28" r="3" fill={c} opacity="0.35" />
        <circle cx="18" cy="112" r="3" fill={c} opacity="0.35" />
        <text x="50" y="88" textAnchor="middle" fontFamily={DISPLAY} fontWeight="800" fontSize={label.length > 1 ? 50 : 58} fill={c}>
          {label}
        </text>
        <Corner text={label} color={c} />
      </Frame>
    );
  }
  if (card.type === 'modifier') {
    const x2 = card.modifier === 'times2';
    const label = x2 ? '×2' : `+${card.modifier.replace('plus', '')}`;
    const ink = x2 ? '#ffffff' : '#5a3500';
    return (
      <Frame fill={x2 ? ['#b49bff', '#6d28d9'] : ['#ffe58f', '#ffb02e']}>
        {Array.from({ length: 12 }, (_, i) => (
          <line key={i} x1="50" y1="70" x2="50" y2="18" stroke={ink} strokeOpacity="0.14" strokeWidth="3" transform={`rotate(${i * 30} 50 70)`} />
        ))}
        <circle cx="50" cy="70" r="27" fill="#ffffff" opacity={x2 ? 0.16 : 0.45} />
        <text x="50" y="84" textAnchor="middle" fontFamily={DISPLAY} fontWeight="800" fontSize={label.length > 2 ? 34 : 40} fill={ink}>
          {label}
        </text>
        <text x="50" y="124" textAnchor="middle" fontFamily="Manrope Variable, sans-serif" fontWeight="800" fontSize="7.5" letterSpacing="1.5" fill={ink} opacity="0.8">
          {x2 ? 'DOUBLE' : 'BONUS'}
        </text>
        <Corner text={label} color={ink} size={11} />
      </Frame>
    );
  }
  const meta = ACTION_META[card.action];
  return (
    <Frame fill={ACTION_FILL[card.action]}>
      <circle cx="50" cy="62" r="30" fill="#ffffff" opacity="0.18" />
      <g transform="translate(50 62)">{card.action === 'freeze' ? <FreezeIcon /> : card.action === 'flipThree' ? <FlipThreeIcon /> : <ShieldIcon />}</g>
      <text x="50" y="117" textAnchor="middle" fontFamily={DISPLAY} fontWeight="800" fontSize={card.action === 'secondChance' ? 8.6 : 10} letterSpacing="0.8" fill="#ffffff">
        {meta.title.toUpperCase()}
      </text>
    </Frame>
  );
}

function FreezeIcon() {
  return (
    <g stroke="#ffffff" strokeWidth="3" strokeLinecap="round" fill="none">
      {[0, 60, 120].map((a) => (
        <g key={a} transform={`rotate(${a})`}>
          <line x1="0" y1="-22" x2="0" y2="22" />
          <polyline points="-6,-16 0,-10 6,-16" />
          <polyline points="-6,16 0,10 6,16" />
        </g>
      ))}
    </g>
  );
}

function FlipThreeIcon() {
  return (
    <g>
      {[-16, 0, 16].map((a, i) => (
        <rect key={a} x="-11" y="-17" width="22" height="31" rx="4" fill={i === 2 ? '#ffffff' : 'rgba(255,255,255,0.55)'} stroke="#ffffff" strokeWidth="1.5" transform={`rotate(${a} 0 18)`} />
      ))}
      <text x="5" y="7" textAnchor="middle" fontFamily={DISPLAY} fontWeight="800" fontSize="20" fill="#f43f5e" transform="rotate(16 0 18)">
        3
      </text>
    </g>
  );
}

function ShieldIcon() {
  return (
    <g>
      <path d="M0 -24 L20 -16 L18 6 C16 16 8 22 0 26 C-8 22 -16 16 -18 6 L-20 -16 Z" fill="#ffffff" />
      <path d="M-8 1 L-2 8 L10 -7" fill="none" stroke="#059669" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
    </g>
  );
}

export function CardBack() {
  const id = useId().replace(/:/g, '');
  return (
    <svg viewBox="0 0 100 140" className="absolute inset-0 h-full w-full" aria-hidden>
      <defs>
        <linearGradient id={`b${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#7a6cf7" />
          <stop offset="0.6" stopColor="#5444e6" />
          <stop offset="1" stopColor="#3e30ad" />
        </linearGradient>
        <pattern id={`p${id}`} width="9" height="9" patternUnits="userSpaceOnUse">
          <circle cx="4.5" cy="4.5" r="1.1" fill="#ffffff" fillOpacity="0.22" />
        </pattern>
      </defs>
      <rect x="0.75" y="0.75" width="98.5" height="138.5" rx="11" fill={`url(#b${id})`} stroke="#ffffff" strokeOpacity="0.6" strokeWidth="1.5" />
      <rect x="7" y="7" width="86" height="126" rx="7" fill={`url(#p${id})`} stroke="#ffffff" strokeOpacity="0.45" strokeWidth="1" />
      <g transform="translate(50 70)">
        <path d="M0 -24 L17 -17 L24 0 L17 17 L0 24 L-17 17 L-24 0 L-17 -17 Z" fill="#ffffff" />
        <path d="M-8 -9 H9 L-1 12" fill="none" stroke="#ff6a4d" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </svg>
  );
}
