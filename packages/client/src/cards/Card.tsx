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
      ? 'ring-2 ring-red-500/90 shadow-[0_0_18px_rgba(239,68,68,0.6)]'
      : highlight === 'shield'
        ? 'ring-2 ring-emerald-300/80'
        : highlight === 'freeze'
          ? 'ring-2 ring-sky-300/80'
          : '';
  return (
    <motion.button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      aria-label={card && !faceDown ? cardTitle(card) : 'Face-down card'}
      title={card && !faceDown ? cardTitle(card) : undefined}
      className={`relative shrink-0 rounded-[9%/6.5%] shadow-card [perspective:600px] focus:outline-none focus-visible:ring-2 focus-visible:ring-gold-300 ${onClick ? 'cursor-pointer hover:-translate-y-1 transition-transform' : 'cursor-default'} ${dim ? 'opacity-45 grayscale-[40%]' : ''} ${ring} ${className}`}
      style={{ width: w, height: h }}
      initial={flipIn ? { rotateY: 180, y: -24, opacity: 0, scale: 0.85 } : false}
      animate={{ rotateY: 0, y: 0, opacity: 1, scale: 1 }}
      transition={{ type: 'spring', stiffness: 260, damping: 24 }}
    >
      {face}
    </motion.button>
  );
});

function Frame({ accent, children, light }: { accent: string; children: React.ReactNode; light?: boolean }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg viewBox="0 0 100 140" className="absolute inset-0 h-full w-full" aria-hidden>
      <defs>
        <linearGradient id={`bg${id}`} x1="0" y1="0" x2="0.3" y2="1">
          {light ? (
            <>
              <stop offset="0" stopColor="#f6e9c6" />
              <stop offset="0.5" stopColor="#dcb766" />
              <stop offset="1" stopColor="#a9802f" />
            </>
          ) : (
            <>
              <stop offset="0" stopColor="#22222e" />
              <stop offset="1" stopColor="#0b0b10" />
            </>
          )}
        </linearGradient>
        <linearGradient id={`gold${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f4e7c3" />
          <stop offset="0.45" stopColor="#d4a53c" />
          <stop offset="0.7" stopColor="#f0d78f" />
          <stop offset="1" stopColor="#7a5a1c" />
        </linearGradient>
        <radialGradient id={`glow${id}`} cx="0.5" cy="0.45" r="0.55">
          <stop offset="0" stopColor={accent} stopOpacity={light ? 0 : 0.28} />
          <stop offset="1" stopColor={accent} stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect x="0.75" y="0.75" width="98.5" height="138.5" rx="9" fill={`url(#bg${id})`} stroke={`url(#gold${id})`} strokeWidth="1.5" />
      <rect x="0.75" y="0.75" width="98.5" height="138.5" rx="9" fill={`url(#glow${id})`} />
      <rect x="5.5" y="5.5" width="89" height="129" rx="6" fill="none" stroke={light ? '#7a5a1c' : accent} strokeOpacity={light ? 0.5 : 0.55} strokeWidth="0.6" />
      {children}
    </svg>
  );
}

/** Concentric "vault dial" engraving used behind the main symbol. */
function Dial({ color, opacity = 0.35 }: { color: string; opacity?: number }) {
  const ticks = Array.from({ length: 24 }, (_, i) => i * 15);
  return (
    <g opacity={opacity}>
      <circle cx="50" cy="70" r="33" fill="none" stroke={color} strokeWidth="0.6" />
      <circle cx="50" cy="70" r="27" fill="none" stroke={color} strokeWidth="0.4" strokeDasharray="1.5 2" />
      {ticks.map((a) => (
        <line key={a} x1="50" y1="37" x2="50" y2={a % 45 === 0 ? 41.5 : 39.5} stroke={color} strokeWidth="0.7" transform={`rotate(${a} 50 70)`} />
      ))}
      <path d="M50 22 L84 70 L50 118 L16 70 Z" fill="none" stroke={color} strokeWidth="0.35" opacity="0.6" />
    </g>
  );
}

function Corner({ text, color, size = 13 }: { text: string; color: string; size?: number }) {
  const t = (
    <text x="12" y="20" fontFamily="Playfair Display Variable, Georgia, serif" fontWeight="700" fontSize={size} fill={color} textAnchor="middle">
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
    const accent = NUMBER_ACCENTS[card.value];
    const label = String(card.value);
    return (
      <Frame accent={accent}>
        <Dial color={accent} />
        <text
          x="50"
          y="88"
          textAnchor="middle"
          fontFamily="Playfair Display Variable, Georgia, serif"
          fontWeight="800"
          fontSize={label.length > 1 ? 50 : 58}
          fill="#f6efe0"
          stroke={accent}
          strokeWidth="0.8"
          paintOrder="stroke"
          style={{ filter: `drop-shadow(0 0 4px ${accent}88)` }}
        >
          {label}
        </text>
        <Corner text={label} color={accent} />
        <rect x="38" y="124" width="24" height="2" rx="1" fill={accent} opacity="0.8" />
      </Frame>
    );
  }
  if (card.type === 'modifier') {
    const x2 = card.modifier === 'times2';
    const label = x2 ? '×2' : `+${card.modifier.replace('plus', '')}`;
    return (
      <Frame accent="#d4a53c" light>
        <g opacity="0.35">
          {Array.from({ length: 12 }, (_, i) => (
            <line key={i} x1="50" y1="70" x2="50" y2="26" stroke="#5a4113" strokeWidth="0.5" transform={`rotate(${i * 30} 50 70)`} />
          ))}
          <circle cx="50" cy="70" r="30" fill="none" stroke="#5a4113" strokeWidth="0.8" />
        </g>
        {x2 && <circle cx="50" cy="70" r="24" fill="#2a1d07" opacity="0.85" />}
        <text
          x="50"
          y="84"
          textAnchor="middle"
          fontFamily="Playfair Display Variable, Georgia, serif"
          fontWeight="800"
          fontSize={x2 ? 38 : label.length > 2 ? 34 : 40}
          fill={x2 ? '#f4e7c3' : '#2a1d07'}
        >
          {label}
        </text>
        <text x="50" y="122" textAnchor="middle" fontFamily="Manrope Variable, sans-serif" fontWeight="700" fontSize="7" letterSpacing="1.5" fill="#3b2a0b">
          {x2 ? 'DOUBLE' : 'BONUS'}
        </text>
        <Corner text={label} color="#3b2a0b" size={10} />
      </Frame>
    );
  }
  const meta = ACTION_META[card.action];
  return (
    <Frame accent={meta.accent}>
      <Dial color={meta.accent} opacity={0.25} />
      <g transform="translate(50 64)">{card.action === 'freeze' ? <FreezeIcon /> : card.action === 'flipThree' ? <FlipThreeIcon /> : <ShieldIcon />}</g>
      <text x="50" y="114" textAnchor="middle" fontFamily="Manrope Variable, sans-serif" fontWeight="800" fontSize={card.action === 'secondChance' ? 8.2 : 9.5} letterSpacing="1.2" fill={meta.accent}>
        {meta.title.toUpperCase()}
      </text>
    </Frame>
  );
}

function FreezeIcon() {
  const c = ACTION_META.freeze.accent;
  return (
    <g stroke={c} strokeWidth="2.4" strokeLinecap="round" fill="none" style={{ filter: `drop-shadow(0 0 3px ${c})` }}>
      {[0, 60, 120].map((a) => (
        <g key={a} transform={`rotate(${a})`}>
          <line x1="0" y1="-24" x2="0" y2="24" />
          <polyline points="-6,-17 0,-11 6,-17" />
          <polyline points="-6,17 0,11 6,17" />
        </g>
      ))}
      <circle r="4" fill="#0b0b10" />
    </g>
  );
}

function FlipThreeIcon() {
  const c = ACTION_META.flipThree.accent;
  return (
    <g style={{ filter: `drop-shadow(0 0 3px ${c})` }}>
      {[-16, 0, 16].map((a, i) => (
        <rect key={a} x="-11" y="-17" width="22" height="31" rx="3" fill={i === 2 ? '#1a1218' : '#120d12'} stroke={c} strokeWidth="1.6" transform={`rotate(${a} 0 18)`} />
      ))}
      <text x="5" y="7" textAnchor="middle" fontFamily="Playfair Display Variable, Georgia, serif" fontWeight="800" fontSize="20" fill={c} transform="rotate(16 0 18)">
        3
      </text>
    </g>
  );
}

function ShieldIcon() {
  const c = ACTION_META.secondChance.accent;
  return (
    <g style={{ filter: `drop-shadow(0 0 3px ${c})` }}>
      <path d="M0 -24 L20 -16 L18 6 C16 16 8 22 0 26 C-8 22 -16 16 -18 6 L-20 -16 Z" fill="#0d1a15" stroke={c} strokeWidth="2.2" strokeLinejoin="round" />
      <path d="M-8 1 L-2 8 L10 -7" fill="none" stroke={c} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </g>
  );
}

export function CardBack() {
  const id = useId().replace(/:/g, '');
  return (
    <svg viewBox="0 0 100 140" className="absolute inset-0 h-full w-full" aria-hidden>
      <defs>
        <linearGradient id={`b${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#15151d" />
          <stop offset="1" stopColor="#07070a" />
        </linearGradient>
        <linearGradient id={`g${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f4e7c3" />
          <stop offset="0.5" stopColor="#c89a35" />
          <stop offset="1" stopColor="#6e4f18" />
        </linearGradient>
        <pattern id={`p${id}`} width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="10" stroke="#d4a53c" strokeOpacity="0.12" strokeWidth="1" />
        </pattern>
      </defs>
      <rect x="0.75" y="0.75" width="98.5" height="138.5" rx="9" fill={`url(#b${id})`} stroke={`url(#g${id})`} strokeWidth="1.5" />
      <rect x="6" y="6" width="88" height="128" rx="6" fill={`url(#p${id})`} stroke={`url(#g${id})`} strokeWidth="0.6" />
      <g transform="translate(50 70)">
        {Array.from({ length: 16 }, (_, i) => (
          <line key={i} x1="0" y1="-20" x2="0" y2="-40" stroke="#d4a53c" strokeOpacity="0.35" strokeWidth="0.6" transform={`rotate(${i * 22.5})`} />
        ))}
        <path d="M0 -22 L15.6 -15.6 L22 0 L15.6 15.6 L0 22 L-15.6 15.6 L-22 0 L-15.6 -15.6 Z" fill="#0b0b10" stroke={`url(#g${id})`} strokeWidth="1.6" />
        <path d="M-7 -8 H8 L-1 11" fill="none" stroke={`url(#g${id})`} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </svg>
  );
}
