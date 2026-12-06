import { motion, useReducedMotion } from 'framer-motion';
import type { PublicGameView, RoomView } from '@vault/engine';
import { Emblem } from '../components/Logo';
import { AnimatedNumber } from '../components/ui';
import { leaveRoom, playAgain } from '../lib/socket';
import { navigate } from '../lib/router';
import { useState } from 'react';

export function FinalResults({ room, g }: { room: RoomView; g: PublicGameView }) {
  const winner = g.players.find((p) => p.id === g.winnerId);
  const rows = g.players.slice().sort((a, b) => b.total - a.total);
  const isHost = room.hostId === room.you;
  const reduce = useReducedMotion();
  const [err, setErr] = useState<string | null>(null);
  return (
    <motion.div className="fixed inset-0 z-50 overflow-y-auto bg-black/85 backdrop-blur" initial={{ opacity: 0 }} animate={{ opacity: 1 }} data-testid="final-results">
      {!reduce && <Confetti />}
      <div className="mx-auto flex min-h-full max-w-2xl flex-col items-center justify-center px-4 py-10">
        <motion.div initial={{ scale: 0.6, rotate: -20 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 160, damping: 12 }}>
          <Emblem size={110} className="drop-shadow-[0_0_40px_rgba(212,165,60,0.6)]" />
        </motion.div>
        <p className="mt-4 label">Winner</p>
        <h2 className="text-center font-display text-5xl font-extrabold gold-text sm:text-6xl" data-testid="winner-name">
          {winner?.id === room.you ? 'You win!' : `${winner?.name} wins!`}
        </h2>
        <p className="mt-2 text-ivory/60">
          {winner?.total} points · {g.round} round{g.round === 1 ? '' : 's'} played
        </p>

        <div className="panel mt-8 w-full p-4 sm:p-6">
          <h3 className="label">Final leaderboard</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wider text-ivory/40">
                  <th className="py-2 font-normal">#</th>
                  <th className="py-2 font-normal">Player</th>
                  <th className="py-2 text-right font-normal">Points</th>
                  <th className="py-2 text-right font-normal">Vaults</th>
                  <th className="py-2 text-right font-normal">Busts</th>
                  <th className="py-2 text-right font-normal">Safe</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((p, i) => (
                  <motion.tr key={p.id} className={`border-t border-ivory/5 ${p.id === g.winnerId ? 'text-gold-100' : ''}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.3 + i * 0.1 }}>
                    <td className="py-2">{i + 1}</td>
                    <td className="py-2 font-semibold">
                      {p.name}
                      {p.left && <span className="ml-1 text-xs text-ivory/40">(left)</span>}
                    </td>
                    <td className="py-2 text-right font-display text-lg font-bold">
                      <AnimatedNumber value={p.total} from={0} />
                    </td>
                    <td className="py-2 text-right">{p.stats.vaults}</td>
                    <td className="py-2 text-right">{p.stats.busts}</td>
                    <td className="py-2 text-right">{p.stats.safeRounds}</td>
                  </motion.tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="mt-6 grid w-full gap-3 sm:grid-cols-2">
          {isHost ? (
            <button
              className="btn-gold py-4"
              data-testid="play-again"
              onClick={async () => {
                const r = await playAgain();
                setErr(r.ok ? null : r.error);
              }}
            >
              Play again with this table
            </button>
          ) : (
            <p className="flex items-center justify-center rounded-xl border border-ivory/10 p-3 text-center text-sm text-ivory/60">The host can start a new game with everyone here.</p>
          )}
          <button
            className="btn-ghost py-4"
            onClick={async () => {
              await leaveRoom();
              navigate('/');
            }}
          >
            Return to home
          </button>
        </div>
        {err && <p className="mt-3 text-sm text-red-300">{err}</p>}
      </div>
    </motion.div>
  );
}

function Confetti() {
  const colors = ['#f4e7c3', '#d4a53c', '#f0d78f', '#ffffff', '#b98a2a'];
  return (
    <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden>
      {Array.from({ length: 60 }, (_, i) => (
        <motion.span
          key={i}
          className="absolute top-0 block h-3 w-1.5 rounded-sm"
          style={{ left: `${(i * 37) % 100}%`, background: colors[i % colors.length] }}
          initial={{ y: -40, rotate: 0, opacity: 1 }}
          animate={{ y: '110vh', rotate: 360 * (i % 2 ? 1 : -1), opacity: [1, 1, 0.6] }}
          transition={{ duration: 3.5 + (i % 7) * 0.4, delay: (i % 12) * 0.15, ease: 'easeIn', repeat: 1 }}
        />
      ))}
    </div>
  );
}
