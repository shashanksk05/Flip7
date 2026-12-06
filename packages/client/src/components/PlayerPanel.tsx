import { motion } from 'framer-motion';
import type { PublicPlayer } from '@vault/engine';
import { Card, type CardSize } from '../cards/Card';
import { Crown } from './ui';
import type { Card as CardT } from '@vault/engine';

export type Effect = { kind: 'bust' | 'freeze' | 'shield' | 'vault' | 'flipThree'; at: number };

const STATUS: Record<PublicPlayer['status'], { label: string; cls: string }> = {
  active: { label: 'In play', cls: 'bg-gold-400/15 text-gold-100' },
  stayed: { label: 'Stayed', cls: 'bg-emerald-400/15 text-emerald-200' },
  frozen: { label: 'Frozen', cls: 'bg-sky-400/15 text-sky-200' },
  busted: { label: 'Busted', cls: 'bg-red-500/15 text-red-300' },
  out: { label: 'Left', cls: 'bg-ivory/5 text-ivory/40' },
};

export function sortedNumbers(p: PublicPlayer) {
  return p.numbers.slice().sort((a, b) => (a.type === 'number' && b.type === 'number' ? a.value - b.value : 0));
}

export function PlayerPanel({
  p,
  isYou,
  isHost,
  isTurn,
  isDealer,
  connected,
  timerPct,
  effect,
  cardSize = 'sm',
  onCard,
  big,
  compact,
}: {
  p: PublicPlayer;
  isYou?: boolean;
  isHost?: boolean;
  isTurn?: boolean;
  isDealer?: boolean;
  connected: boolean;
  timerPct?: number | null;
  effect?: Effect | null;
  cardSize?: CardSize;
  onCard?: (c: CardT) => void;
  big?: boolean;
  compact?: boolean;
}) {
  const st = STATUS[p.left ? 'out' : p.status];
  const shake = effect?.kind === 'bust' && Date.now() - effect.at < 1500;
  const frozen = p.status === 'frozen';
  return (
    <motion.div
      layout
      data-testid={`player-${p.name}`}
      animate={shake ? { x: [0, -8, 8, -6, 6, -2, 0] } : { x: 0 }}
      transition={{ duration: 0.5 }}
      className={`relative overflow-hidden rounded-2xl border transition-colors ${compact ? 'p-2' : 'p-3'} ${
        isTurn ? 'border-gold-300/80 bg-ink-800/90 shadow-glow' : 'border-ivory/10 bg-ink-900/70'
      } ${p.status === 'busted' ? 'bg-red-950/20' : ''} ${p.left ? 'opacity-50' : ''}`}
    >
      {frozen && <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(135deg,rgba(143,214,255,0.10),transparent_40%,rgba(143,214,255,0.08))]" />}
      {isTurn && timerPct != null && (
        <div className="absolute inset-x-0 top-0 h-1 bg-ivory/5">
          <div className={`h-full transition-[width] duration-300 ${timerPct < 0.25 ? 'bg-red-400' : 'bg-gold-300'}`} style={{ width: `${Math.max(0, timerPct * 100)}%` }} />
        </div>
      )}
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className={`h-2 w-2 shrink-0 rounded-full ${connected ? 'bg-emerald-400' : 'bg-ivory/25'}`} title={connected ? 'Online' : 'Offline'} />
          <span className={`truncate font-semibold ${big ? 'text-lg' : ''}`}>{p.name}</span>
          {isYou && <span className="text-xs text-gold-200/70">(you)</span>}
          {isHost && <Crown />}
          {isDealer && (
            <span className="rounded border border-gold-400/40 px-1 text-[10px] font-bold text-gold-200" title="Dealer">
              D
            </span>
          )}
        </div>
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${st.cls} ${compact && p.status === 'active' && !isTurn ? 'hidden' : ''}`}>{isTurn && p.status === 'active' ? (compact ? '…' : 'Deciding…') : st.label}</span>
      </div>
      <div className={`mt-2 flex flex-wrap items-end gap-1 ${big ? 'min-h-[92px]' : compact ? 'min-h-[48px]' : 'min-h-[50px]'}`}>
        {sortedNumbers(p).map((c) => (
          <Card key={c.id} card={c} size={cardSize} flipIn onClick={onCard ? () => onCard(c) : undefined} />
        ))}
        {p.bustCard && <Card key={p.bustCard.id} card={p.bustCard} size={cardSize} flipIn highlight="bust" onClick={onCard ? () => onCard(p.bustCard!) : undefined} />}
        {p.modifiers.map((c) => (
          <Card key={c.id} card={c} size={cardSize} flipIn onClick={onCard ? () => onCard(c) : undefined} />
        ))}
        {p.secondChance && <Card key={p.secondChance.id} card={p.secondChance} size={cardSize} flipIn highlight="shield" onClick={onCard ? () => onCard(p.secondChance!) : undefined} />}
        {p.actionsReceived.map((c) => (
          <Card key={c.id} card={c} size={cardSize === 'lg' ? 'sm' : 'xs'} flipIn dim onClick={onCard ? () => onCard(c) : undefined} />
        ))}
        {p.numbers.length + p.modifiers.length === 0 && !p.secondChance && !p.bustCard && <span className="text-xs text-ivory/30">No cards yet</span>}
      </div>
      <div className={`mt-2 flex items-center justify-between ${compact ? 'text-xs' : 'text-sm'}`}>
        <span className="text-ivory/50">
          {p.numbers.length}/7{compact ? '' : ' numbers'}
        </span>
        <span>
          <span className="text-ivory/50">{compact ? '' : 'Round '}</span>
          <span className={`font-bold ${p.status === 'busted' ? 'text-red-300 line-through' : 'text-gold-100'}`}>{p.status === 'busted' ? 0 : p.roundScore}</span>
          <span className="mx-1.5 text-ivory/20">|</span>
          <span className="text-ivory/50">{compact ? 'Σ ' : 'Total '}</span>
          <span className="font-bold text-ivory">{p.total}</span>
        </span>
      </div>
    </motion.div>
  );
}
