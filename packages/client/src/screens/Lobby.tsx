import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { MAX_PLAYERS, TURN_SECONDS_OPTIONS, type RoomView } from '@vault/engine';
import { Logo } from '../components/Logo';
import { CopyButton, Crown, Modal, MuteButton } from '../components/ui';
import { leaveRoom, setReady, setTurnSeconds, startGame } from '../lib/socket';
import { navigate } from '../lib/router';
import { HowToPlay } from './HowToPlay';

export function Lobby({ room }: { room: RoomView }) {
  const me = room.players.find((p) => p.id === room.you)!;
  const isHost = room.hostId === room.you;
  const invite = `${location.origin}/r/${room.code}`;
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [help, setHelp] = useState(false);
  const enough = room.players.length >= 2;
  const canShare = typeof navigator.share === 'function';

  return (
    <div className="mx-auto flex min-h-screen max-w-5xl flex-col px-4 pb-10">
      <header className="flex items-center justify-between py-4">
        <button onClick={() => navigate('/')} aria-label="Home">
          <Logo compact />
        </button>
        <div className="flex items-center gap-2">
          <button className="btn-ghost px-3 py-2 text-sm" onClick={() => setHelp(true)}>
            How to play
          </button>
          <MuteButton />
        </div>
      </header>

      <div className="grid gap-5 lg:grid-cols-[1fr_360px]">
        <section className="panel p-5 sm:p-7">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="label">Private room</p>
              <p className="font-display text-5xl font-extrabold tracking-[0.25em] gold-text" data-testid="room-code">
                {room.code}
              </p>
            </div>
            <p className="text-sm text-ivory/60">
              {room.players.length} / {MAX_PLAYERS} players
            </p>
          </div>

          <div className="mt-5 flex flex-col gap-2 sm:flex-row">
            <input className="input flex-1 text-sm" readOnly value={invite} aria-label="Invitation link" onFocus={(e) => e.target.select()} />
            <CopyButton text={invite} label="Copy invite link" className="btn-gold" />
            {canShare && (
              <button className="btn-ghost" onClick={() => navigator.share({ title: 'Seventh Vault', text: `Join my Seventh Vault table! Code ${room.code}`, url: invite }).catch(() => {})}>
                Share
              </button>
            )}
          </div>

          <h3 className="mt-8 label">Seats</h3>
          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2" data-testid="lobby-players">
            <AnimatePresence>
              {room.players.map((p) => (
                <motion.li
                  key={p.id}
                  layout
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0 }}
                  className={`flex items-center justify-between rounded-xl border px-4 py-3 ${p.id === room.you ? 'border-gold-300/50 bg-gold-400/10' : 'border-ivory/10 bg-ink-800/60'}`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${p.connected ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]' : 'bg-ivory/25'}`} title={p.connected ? 'Connected' : 'Disconnected'} />
                    <span className="truncate font-semibold">{p.name}</span>
                    {p.isHost && <Crown />}
                    {p.id === room.you && <span className="text-xs text-gold-200/70">(you)</span>}
                  </div>
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${p.ready ? 'bg-emerald-400/15 text-emerald-300' : 'bg-ivory/5 text-ivory/40'}`}>
                    {p.ready ? 'Ready' : 'Not ready'}
                  </span>
                </motion.li>
              ))}
              {Array.from({ length: Math.max(0, Math.min(2, MAX_PLAYERS - room.players.length)) }, (_, i) => (
                <li key={`empty${i}`} className="flex items-center rounded-xl border border-dashed border-ivory/10 px-4 py-3 text-sm text-ivory/30">
                  Empty seat
                </li>
              ))}
            </AnimatePresence>
          </ul>
        </section>

        <aside className="panel flex flex-col gap-5 p-5 sm:p-7">
          <div>
            <p className="label">Turn timer</p>
            <div className="flex flex-wrap gap-2">
              {TURN_SECONDS_OPTIONS.map((t) => (
                <button
                  key={t}
                  disabled={!isHost}
                  onClick={() => setTurnSeconds(t)}
                  className={`rounded-lg border px-3 py-1.5 text-sm ${room.settings.turnSeconds === t ? 'border-gold-300 bg-gold-400/15 text-gold-100' : 'border-ivory/10 text-ivory/50'} ${isHost ? 'hover:border-gold-300/60' : 'cursor-default'}`}
                >
                  {t}s
                </button>
              ))}
            </div>
            <p className="mt-2 text-xs text-ivory/40">If time runs out you stay automatically (or draw if you have no cards yet).</p>
          </div>
          <div>
            <p className="label">Goal</p>
            <p className="text-ivory/80">First to <span className="font-bold text-gold-200">200</span> points after a full round.</p>
          </div>

          <button className={me.ready ? 'btn-ghost' : 'btn-ghost border-emerald-400/40 text-emerald-200'} onClick={() => setReady(!me.ready)}>
            {me.ready ? "I'm not ready" : "I'm ready"}
          </button>

          {isHost ? (
            <button
              className="btn-gold py-4 text-lg"
              disabled={!enough || busy}
              data-testid="start-game"
              onClick={async () => {
                setBusy(true);
                const r = await startGame();
                setBusy(false);
                setErr(r.ok ? null : r.error);
              }}
            >
              {enough ? 'Start game' : 'Waiting for players…'}
            </button>
          ) : (
            <p className="rounded-xl border border-ivory/10 bg-ink-800/50 p-4 text-center text-sm text-ivory/70">
              Waiting for <span className="font-semibold text-gold-200">{room.players.find((p) => p.isHost)?.name}</span> to start the game…
            </p>
          )}
          {!enough && <p className="text-center text-sm text-ivory/50">Share the link: at least 2 players are needed.</p>}
          {err && <p className="text-center text-sm text-red-300">{err}</p>}

          <button
            className="mt-auto text-sm text-ivory/45 hover:text-red-300"
            onClick={async () => {
              await leaveRoom();
              navigate('/');
            }}
          >
            Leave room
          </button>
        </aside>
      </div>
      <Modal open={help} onClose={() => setHelp(false)} title="How to play" wide>
        <HowToPlay />
      </Modal>
    </div>
  );
}
