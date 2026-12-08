import { motion } from 'framer-motion';
import type { PublicGameView, RoomView, NumberValue, ModifierKind, Card as CardT } from '@vault/engine';
import { Card } from '../cards/Card';
import { AnimatedNumber } from '../components/ui';
import { sendAction } from '../lib/socket';
import { useState } from 'react';

const num = (v: number, i: number): CardT => ({ id: `rr${v}-${i}`, type: 'number', value: v as NumberValue });
const mod = (m: ModifierKind, i: number): CardT => ({ id: `rm${m}-${i}`, type: 'modifier', modifier: m });

export function RoundResults({ room, g, now }: { room: RoomView; g: PublicGameView; now: number }) {
  const r = g.lastRound!;
  const [sent, setSent] = useState(false);
  const voted = room.continueVotes.includes(room.you) || sent;
  const secs = room.timer ? Math.max(0, Math.ceil((room.timer.deadline - now) / 1000)) : null;
  const rows = r.entries.slice().sort((a, b) => b.breakdown.total - a.breakdown.total);
  const someoneOver = g.players.some((p) => p.total >= g.targetScore);
  return (
    <motion.div className="fixed inset-0 z-40 flex items-end justify-center bg-slate-900/40 backdrop-blur-sm sm:items-center sm:p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
      <motion.div
        className="panel max-h-[94vh] w-full overflow-y-auto rounded-b-none p-5 sm:max-w-3xl sm:rounded-2xl sm:p-7"
        initial={{ y: 40, scale: 0.97 }}
        animate={{ y: 0, scale: 1 }}
        transition={{ type: 'spring', stiffness: 260, damping: 26 }}
        data-testid="round-results"
      >
        <p className="label">Round {r.round} results</p>
        <h2 className="font-display text-3xl font-bold brand-text">
          {r.vaultPlayerId ? `${g.players.find((p) => p.id === r.vaultPlayerId)?.name} cracked the vault!` : 'Round complete'}
        </h2>
        {someoneOver && <p className="mt-1 text-sm text-amber-700/80">Someone has {g.targetScore}+ but the top score is tied, so play continues!</p>}

        <div className="mt-5 grid gap-3">
          {rows.map((e, i) => {
            const b = e.breakdown;
            return (
              <motion.div
                key={e.playerId}
                initial={{ opacity: 0, x: -16 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.08 * i }}
                className={`rounded-xl border p-3 ${e.playerId === room.you ? 'border-brand-300/40 bg-brand-400/5' : 'border-fg/10 bg-surface-800/50'}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">{e.name}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        b.busted
                          ? 'bg-red-500/15 text-red-700'
                          : r.vaultPlayerId === e.playerId
                            ? 'bg-brand-400/20 text-brand-700'
                            : e.status === 'frozen'
                              ? 'bg-sky-400/15 text-sky-700'
                              : 'bg-emerald-400/15 text-emerald-700'
                      }`}
                    >
                      {b.busted ? 'Busted' : r.vaultPlayerId === e.playerId ? 'Vault' : e.status === 'frozen' ? 'Frozen' : e.status === 'stayed' ? 'Stayed' : 'In play'}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="font-display text-2xl font-bold text-brand-700">
                      +<AnimatedNumber value={b.total} from={0} />
                    </span>
                    <span className="ml-3 text-sm text-fg/50">
                      {e.previousTotal} → <b className="text-fg"><AnimatedNumber value={e.newTotal} from={e.previousTotal} /></b>
                    </span>
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap gap-1">
                  {e.numbers.slice().sort((a, b2) => a - b2).map((v, k) => (
                    <Card key={k} card={num(v, k)} size="xs" dim={b.busted} />
                  ))}
                  {e.bustValue !== null && <Card key="bust" card={num(e.bustValue, 99)} size="xs" highlight="bust" />}
                  {e.modifiers.map((m, k) => (
                    <Card key={`m${k}`} card={mod(m, k)} size="xs" dim={b.busted} />
                  ))}
                </div>
                <p className="mt-2 font-mono text-xs text-fg/60" data-testid="breakdown">
                  {b.busted
                    ? `Bust on a second ${e.bustValue ?? ''}: 0 points`
                    : `Numbers ${b.numberSum}${b.multiplier === 2 ? ' × 2' : ''}${b.modifierBonus ? ` + bonus ${b.modifierBonus}` : ''}${b.vaultBonus ? ` + vault ${b.vaultBonus}` : ''} = ${b.total}`}
                </p>
              </motion.div>
            );
          })}
        </div>

        <div className="mt-6 flex flex-col items-center gap-2 sm:flex-row sm:justify-between">
          <p className="text-sm text-fg/50">
            {room.continueVotes.length}/{room.players.filter((p) => !p.left && p.connected).length} ready
            {secs !== null && ` · next round in ${secs}s`}
          </p>
          <button
            className="btn-primary w-full px-8 sm:w-auto"
            disabled={voted}
            data-testid="continue"
            onClick={async () => {
              setSent(true);
              const res = await sendAction('continue');
              if (!res.ok && res.code !== 'DUPLICATE') setSent(false);
            }}
          >
            {voted ? 'Waiting for others…' : 'Next round'}
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}
