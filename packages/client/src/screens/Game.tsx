import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { Card as CardT, GameEvent, PublicGameView, RoomView } from '@vault/engine';
import { Card } from '../cards/Card';
import { Logo } from '../components/Logo';
import { Modal, MuteButton } from '../components/ui';
import { PlayerPanel, type Effect } from '../components/PlayerPanel';
import { leaveRoom, sendAction, useClient } from '../lib/socket';
import { useNarrow, useNow } from '../lib/hooks';
import { sfx } from '../lib/sound';
import { narrate } from '../lib/narrate';
import { ACTION_META, cardDescription, cardTitle } from '../lib/cards';
import { navigate } from '../lib/router';
import { RoundResults } from './RoundResults';
import { FinalResults } from './FinalResults';
import { HowToPlay } from './HowToPlay';

type Banner = { key: number; text: string; sub?: string; tone: 'vault' | 'bust' | 'freeze' | 'flip' | 'shield' | 'info' };

export function Game() {
  const client = useClient();
  const room = client.room!;
  const g = room.game!;
  const you = room.you;
  const me = g.players.find((p) => p.id === you);
  const conn = useMemo(() => new Map(room.players.map((p) => [p.id, p.connected])), [room.players]);
  const realName = (id: string) => g.players.find((p) => p.id === id)?.name ?? 'Someone';
  const nameOf = (id: string) => (id === you ? 'You' : realName(id));
  const now = useNow(client.clockOffset);
  const narrow = useNarrow();
  const [effects, setEffects] = useState<Record<string, Effect>>({});
  const [banner, setBanner] = useState<Banner | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<CardT | null>(null);
  const [panel, setPanel] = useState<null | 'scores' | 'log' | 'help' | 'leave'>(null);
  const [hintSeen, setHintSeen] = useState(() => localStorage.getItem('sv.hint') === '1');

  // ---- React to narrated server events: sounds, highlights, banners ----
  const lastEvents = useRef(0);
  useEffect(() => {
    if (client.events.id === lastEvents.current) return;
    lastEvents.current = client.events.id;
    playEvents(client.events.list, you, nameOf, setEffects, setBanner);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client.events.id]);

  useEffect(() => {
    if (!banner) return;
    const t = setTimeout(() => setBanner(null), banner.tone === 'vault' ? 3200 : 2000);
    return () => clearTimeout(t);
  }, [banner]);

  const pending = g.pending;
  const myTurn = g.phase === 'round' && pending?.kind === 'turn' && pending.playerId === you;
  const myChoice = g.phase === 'round' && pending?.kind === 'target' && pending.chooserId === you;
  const timer = room.timer;
  const remaining = timer ? Math.max(0, timer.deadline - now) : 0;
  const timerPct = timer ? remaining / (timer.seconds * 1000 || 1) : null;

  async function act(type: 'hit' | 'stay') {
    if (busy) return;
    setBusy(true);
    setError(null);
    if (!hintSeen) {
      setHintSeen(true);
      localStorage.setItem('sv.hint', '1');
    }
    const r = await sendAction(type);
    setBusy(false);
    if (!r.ok && r.code !== 'DUPLICATE') setError(r.error);
  }

  // Keyboard shortcuts: H = hit, S = stay.
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (!myTurn || e.target instanceof HTMLInputElement) return;
      if (e.key === 'h' || e.key === 'H') void act('hit');
      if ((e.key === 's' || e.key === 'S') && me?.canStay) void act('stay');
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  // Seat order: everyone else clockwise starting after you.
  const others = useMemo(() => {
    const n = g.players.length;
    const mySeat = me?.seat ?? -1;
    return g.players
      .filter((p) => p.id !== you)
      .sort((a, b) => ((a.seat - mySeat + n) % n) - ((b.seat - mySeat + n) % n));
  }, [g.players, me?.seat, you]);

  const turnId = pending ? (pending.kind === 'turn' ? pending.playerId : pending.chooserId) : null;
  const status = statusLine(g, you, nameOf);

  const myPanel = me && (
    <PlayerPanel
      p={me}
      isYou
      big={!narrow}
      isHost={room.hostId === you}
      isTurn={turnId === you && g.phase === 'round'}
      isDealer={g.dealerId === you}
      connected
      timerPct={turnId === you ? timerPct : null}
      effect={effects[you]}
      cardSize={narrow ? 'sm' : 'md'}
      onCard={setInfo}
    />
  );
  const actions = me && (
    <div>
      <div className={`flex items-center gap-3 ${narrow ? '' : 'mt-3'}`}>
        <button className={`btn-gold flex-1 text-lg ${narrow ? 'py-3' : 'py-4'}`} disabled={!myTurn || busy} onClick={() => act('hit')} data-testid="hit">
          Hit
        </button>
        <button className={`btn-ghost flex-1 text-lg ${narrow ? 'py-3' : 'py-4'}`} disabled={!myTurn || busy || !me.canStay} onClick={() => act('stay')} data-testid="stay">
          Stay{me.canStay && myTurn ? ` · bank ${me.roundScore}` : ''}
        </button>
      </div>
      {myTurn && !hintSeen && (
        <p className="mt-2 text-center text-xs text-gold-100/70">
          Your turn! <b>Hit</b> draws a card (bust on a repeated number). <b>Stay</b> banks your round score. Tap any card to learn what it does.
        </p>
      )}
      {myTurn && !me.canStay && <p className="mt-2 text-center text-xs text-ivory/50">You need at least one card in front of you before you can stay.</p>}
      {!myTurn && narrow && g.phase === 'round' && <p className="mt-1.5 text-center text-xs text-ivory/45">{status.text}</p>}
      {error && <p className="mt-2 text-center text-sm text-red-300">{error}</p>}
    </div>
  );

  return (
    <div className="flex min-h-screen flex-col">
      {/* Top bar */}
      <header className="sticky top-0 z-30 border-b border-gold-400/10 bg-ink-950/85 backdrop-blur">
        <div className="mx-auto flex max-w-[1400px] items-center justify-between gap-2 px-3 py-2">
          <button onClick={() => setPanel('leave')} aria-label="Menu" className="shrink-0">
            <span className="hidden sm:block">
              <Logo compact />
            </span>
            <span className="sm:hidden font-display text-lg font-bold gold-text">SV</span>
          </button>
          <div className="flex items-center gap-3 text-sm">
            <span className="rounded-full border border-gold-400/25 px-3 py-1 font-semibold text-gold-100" data-testid="round-number">
              Round {g.round}
            </span>
            <span className="hidden text-ivory/50 sm:inline">Room {room.code}</span>
            {client.connection !== 'connected' && <span className="animate-pulse text-amber-300">Reconnecting…</span>}
          </div>
          <div className="flex items-center gap-1.5">
            <button className="btn-ghost px-2.5 py-1.5 text-xs lg:hidden" onClick={() => setPanel('scores')}>
              Scores
            </button>
            <button className="btn-ghost px-2.5 py-1.5 text-xs lg:hidden" onClick={() => setPanel('log')}>
              Log
            </button>
            <button className="btn-ghost hidden px-2.5 py-1.5 text-xs sm:inline-flex" onClick={() => setPanel('help')}>
              Rules
            </button>
            <MuteButton />
          </div>
        </div>
      </header>

      <div className="mx-auto grid w-full max-w-[1400px] flex-1 gap-4 px-3 py-3 lg:grid-cols-[1fr_330px]">
        <main className="flex min-w-0 flex-col gap-3">
          {/* Table centre */}
          <section className="felt relative overflow-hidden rounded-3xl border border-gold-400/15 px-4 py-3 sm:px-6 sm:py-4">
            <div className="pointer-events-none absolute inset-3 rounded-[22px] border border-gold-400/10" />
            <div className="relative flex items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <div className="relative" title={`${g.drawCount} cards in the draw pile`}>
                  <div className="absolute left-1 top-1">
                    <Card faceDown size={narrow ? 'sm' : 'md'} />
                  </div>
                  <div className="absolute left-0.5 top-0.5">
                    <Card faceDown size={narrow ? 'sm' : 'md'} />
                  </div>
                  <Card faceDown size={narrow ? 'sm' : 'md'} />
                  <span className="absolute -bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-ink-950/90 px-2 text-xs font-bold text-gold-200" data-testid="draw-count">
                    {g.drawCount}
                  </span>
                </div>
                <div className="relative opacity-80" title={`${g.discardCount} cards in the discard pile`}>
                  {g.discardTop ? <Card card={g.discardTop} size="sm" dim /> : <div className="h-[64px] w-[46px] rounded-lg border border-dashed border-ivory/15" />}
                  <span className="mt-1 block text-center text-[10px] uppercase tracking-wider text-ivory/40">Discard {g.discardCount}</span>
                </div>
              </div>
              <div className="min-w-0 flex-1 text-right">
                <AnimatePresence mode="wait">
                  <motion.p
                    key={status.text}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    className={`font-display text-lg font-bold leading-tight sm:text-2xl ${status.you ? 'gold-text' : 'text-ivory'}`}
                    data-testid="status-line"
                  >
                    {status.text}
                  </motion.p>
                </AnimatePresence>
                {status.sub && <p className="hidden text-sm text-ivory/55 sm:block">{status.sub}</p>}
                {timer && g.phase === 'round' && (
                  <p className={`mt-1 text-sm font-semibold tabular-nums ${remaining < 8000 ? 'text-red-300' : 'text-ivory/50'}`}>
                    {Math.ceil(remaining / 1000)}s
                  </p>
                )}
              </div>
            </div>
            {g.sequence && (
              <div className="relative mt-3 flex items-center gap-2 rounded-xl border border-orange-300/30 bg-orange-950/30 px-3 py-2 text-sm text-orange-100">
                <span className="font-bold">Flip Three:</span> {nameOf(g.sequence.targetId)} {g.sequence.targetId === you ? 'draw' : 'draws'} {g.sequence.remaining} more
                {g.sequence.held.length > 0 && <span className="text-orange-200/70">· {g.sequence.held.length} action card(s) set aside</span>}
              </div>
            )}
          </section>

          {narrow && me && <section>{myPanel}</section>}

          {/* Opponents */}
          <section className={`grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3 ${narrow && others.length > 3 ? 'grid-cols-2' : 'grid-cols-1'}`} aria-label="Other players">
            {others.map((p) => (
              <PlayerPanel
                key={p.id}
                p={p}
                isHost={room.hostId === p.id}
                isTurn={turnId === p.id && g.phase === 'round'}
                isDealer={g.dealerId === p.id}
                connected={!!conn.get(p.id)}
                timerPct={turnId === p.id ? timerPct : null}
                effect={effects[p.id]}
                cardSize={g.players.length > 6 || (narrow && others.length > 3) ? 'xs' : 'sm'}
                compact={narrow && others.length > 3}
                onCard={setInfo}
              />
            ))}
          </section>

          {narrow ? (
            <>
              {/* Phones: action bar pinned to the bottom of the screen */}
              <div className="h-24" />
              <section className="fixed inset-x-0 bottom-0 z-30 border-t border-gold-400/20 bg-ink-950/95 px-3 pb-[max(10px,env(safe-area-inset-bottom))] pt-2.5 backdrop-blur">
                {actions}
              </section>
            </>
          ) : (
            me && (
              <section className="mt-auto rounded-3xl border border-gold-400/15 bg-ink-900/60 p-4">
                {myPanel}
                {actions}
              </section>
            )
          )}
        </main>

        <aside className="hidden flex-col gap-4 self-start lg:sticky lg:top-16 lg:flex lg:max-h-[calc(100vh-5rem)] lg:overflow-y-auto">
          <Scoreboard g={g} you={you} />
          <Feed nameOf={realName} />
        </aside>
      </div>

      {/* Target selection */}
      <TargetPicker open={!!myChoice} g={g} room={room} nameOf={nameOf} />

      {/* Big moments */}
      <AnimatePresence>
        {banner && (
          <motion.div
            key={banner.key}
            className="pointer-events-none fixed inset-x-0 top-1/3 z-40 flex justify-center px-4"
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 1.05 }}
          >
            <div
              className={`rounded-2xl border px-8 py-5 text-center shadow-2xl backdrop-blur ${
                banner.tone === 'vault'
                  ? 'border-gold-300/70 bg-ink-950/90'
                  : banner.tone === 'bust'
                    ? 'border-red-400/60 bg-red-950/85'
                    : banner.tone === 'freeze'
                      ? 'border-sky-300/60 bg-sky-950/85'
                      : banner.tone === 'flip'
                        ? 'border-orange-300/60 bg-orange-950/85'
                        : banner.tone === 'shield'
                          ? 'border-emerald-300/60 bg-emerald-950/85'
                          : 'border-ivory/20 bg-ink-900/90'
              }`}
            >
              <p className={`font-display text-3xl font-extrabold sm:text-5xl ${banner.tone === 'vault' ? 'gold-text' : 'text-ivory'}`}>{banner.text}</p>
              {banner.sub && <p className="mt-1 text-ivory/75">{banner.sub}</p>}
            </div>
            {banner.tone === 'vault' && <GoldBurst />}
          </motion.div>
        )}
      </AnimatePresence>

      {g.phase === 'roundOver' && <RoundResults room={room} g={g} now={now} />}
      {g.phase === 'gameOver' && <FinalResults room={room} g={g} />}

      <Modal open={!!info} onClose={() => setInfo(null)} title={info ? cardTitle(info) : ''}>
        {info && (
          <div className="flex gap-4">
            <Card card={info} size="lg" />
            <p className="text-ivory/80">{cardDescription(info)}</p>
          </div>
        )}
      </Modal>
      <Modal open={panel === 'scores'} onClose={() => setPanel(null)} title="Scoreboard">
        <Scoreboard g={g} you={you} bare />
      </Modal>
      <Modal open={panel === 'log'} onClose={() => setPanel(null)} title="Activity">
        <Feed nameOf={realName} bare />
      </Modal>
      <Modal open={panel === 'help'} onClose={() => setPanel(null)} title="Rules" wide>
        <HowToPlay rulesOnly />
      </Modal>
      <Modal open={panel === 'leave'} onClose={() => setPanel(null)} title="Menu">
        <div className="grid gap-3">
          <button className="btn-ghost" onClick={() => setPanel('help')}>
            Rules
          </button>
          <button className="btn-ghost" onClick={() => navigate('/')}>
            Go to home (keep my seat)
          </button>
          <button
            className="btn-danger"
            onClick={async () => {
              await leaveRoom();
              navigate('/');
            }}
          >
            Leave the game for good
          </button>
          <p className="text-xs text-ivory/40">Leaving banks your current round and removes you from future rounds. Your total stays on the leaderboard.</p>
        </div>
      </Modal>
    </div>
  );
}

function statusLine(g: PublicGameView, you: string, nameOf: (id: string) => string): { text: string; sub?: string; you?: boolean } {
  if (g.phase === 'roundOver') return { text: `Round ${g.round} complete` };
  if (g.phase === 'gameOver') return { text: 'Game over' };
  const p = g.pending;
  if (!p) return { text: 'Dealing…' };
  if (p.kind === 'turn') {
    if (p.playerId === you) return { text: 'Your turn', sub: 'Hit to draw, or Stay to bank your points', you: true };
    return { text: `${nameOf(p.playerId)}'s turn`, sub: `${g.activeCount} player${g.activeCount === 1 ? '' : 's'} still in the round` };
  }
  const title = ACTION_META[p.action].title;
  if (p.chooserId === you) return { text: `Choose who gets ${title}`, you: true };
  return { text: `${nameOf(p.chooserId)} is playing ${title}`, sub: 'Choosing a target…' };
}

function TargetPicker({ open, g, room, nameOf }: { open: boolean; g: PublicGameView; room: RoomView; nameOf: (id: string) => string }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const p = g.pending?.kind === 'target' ? g.pending : null;
  if (!p) return null;
  const meta = ACTION_META[p.action];
  return (
    <Modal open={open} title={p.action === 'secondChance' ? 'Give away your extra Second Chance' : `Play ${meta.title}`}>
      <div className="flex gap-4">
        {p.card && <Card card={p.card} size="lg" flipIn />}
        <p className="text-sm text-ivory/75">
          {p.action === 'secondChance'
            ? 'You can only hold one Second Chance. Give this one to a player still in the round who does not have one.'
            : meta.long}
        </p>
      </div>
      <p className="label mt-5">Choose a player</p>
      <div className="grid gap-2" data-testid="target-list">
        {p.eligible.map((id) => {
          const pl = g.players.find((x) => x.id === id)!;
          return (
            <button
              key={id}
              disabled={busy}
              className="flex items-center justify-between rounded-xl border border-ivory/10 bg-ink-800/70 px-4 py-3 text-left hover:border-gold-300/70 hover:bg-ink-700"
              onClick={async () => {
                setBusy(true);
                setErr(null);
                const r = await sendAction('chooseTarget', id);
                setBusy(false);
                if (!r.ok && r.code !== 'DUPLICATE') setErr(r.error);
              }}
            >
              <span className="font-semibold">{id === room.you ? 'Yourself' : nameOf(id)}</span>
              <span className="text-sm text-ivory/55">
                {pl.numbers.length} numbers · round {pl.roundScore} · total {pl.total}
              </span>
            </button>
          );
        })}
      </div>
      {err && <p className="mt-3 text-sm text-red-300">{err}</p>}
    </Modal>
  );
}

export function Scoreboard({ g, you, bare }: { g: PublicGameView; you: string; bare?: boolean }) {
  const rows = g.players.slice().sort((a, b) => b.total - a.total);
  return (
    <div className={bare ? '' : 'panel p-4'} data-testid="scoreboard">
      {!bare && <h3 className="label">Scoreboard · first to {g.targetScore}</h3>}
      <ol className="grid gap-2">
        {rows.map((p, i) => (
          <li key={p.id} className={`rounded-xl px-3 ${rows.length > 6 ? 'py-1.5' : 'py-2'} ${p.id === you ? 'bg-gold-400/10' : 'bg-ink-800/50'}`}>
            <div className="flex items-center justify-between text-sm">
              <span className="truncate">
                <span className="mr-2 text-ivory/40">{i + 1}</span>
                <span className={p.left ? 'text-ivory/40 line-through' : 'font-semibold'}>{p.name}</span>
              </span>
              <span className="text-lg font-bold tabular-nums text-gold-100">{p.total}</span>
            </div>
            <div className="mt-1 h-1 overflow-hidden rounded-full bg-ivory/5">
              <motion.div className="h-full bg-gradient-to-r from-gold-600 to-gold-200" initial={false} animate={{ width: `${Math.min(100, (p.total / g.targetScore) * 100)}%` }} />
            </div>
            <div className={`mt-1 gap-3 text-[11px] text-ivory/40 ${rows.length > 6 && !bare ? 'hidden' : 'flex'}`}>
              <span>Vaults {p.stats.vaults}</span>
              <span>Busts {p.stats.busts}</span>
              <span>Safe {p.stats.safeRounds}</span>
            </div>
          </li>
        ))}
      </ol>
      {g.history.length > 0 && (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-gold-200/80">Round history</summary>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-ivory/40">
                  <th className="py-1 text-left font-normal">Rd</th>
                  {g.players.map((p) => (
                    <th key={p.id} className="max-w-[60px] truncate px-1 py-1 text-right font-normal">
                      {p.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {g.history.map((r) => (
                  <tr key={r.round} className="border-t border-ivory/5">
                    <td className="py-1 text-ivory/50">{r.round}</td>
                    {g.players.map((p) => {
                      const e = r.entries.find((x) => x.playerId === p.id);
                      return (
                        <td key={p.id} className={`px-1 py-1 text-right ${e?.status === 'busted' ? 'text-red-300' : r.vaultPlayerId === p.id ? 'text-gold-200' : ''}`}>
                          {e ? e.breakdown.total : '–'}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </div>
  );
}

function Feed({ nameOf, bare }: { nameOf: (id: string) => string; bare?: boolean }) {
  const { feed } = useClient();
  const items = feed
    .map((f) => ({ f, n: narrate(f.event, nameOf) }))
    .filter((x) => x.n)
    .slice(-40)
    .reverse();
  return (
    <div className={bare ? '' : 'panel flex min-h-0 flex-1 flex-col p-4'}>
      {!bare && <h3 className="label">Activity</h3>}
      <ul className={`grid gap-1.5 overflow-y-auto text-sm ${bare ? 'max-h-[60vh]' : 'max-h-[50vh]'}`} aria-live="polite" data-testid="activity-feed">
        {items.length === 0 && <li className="text-ivory/40">The table is quiet…</li>}
        {items.map(({ f, n }) => (
          <motion.li
            key={f.id}
            initial={{ opacity: 0, x: 10 }}
            animate={{ opacity: 1, x: 0 }}
            className={
              n!.tone === 'bad'
                ? 'text-red-300'
                : n!.tone === 'good'
                  ? 'text-emerald-200'
                  : n!.tone === 'action'
                    ? 'text-orange-100'
                    : n!.tone === 'big'
                      ? 'font-semibold text-gold-200'
                      : 'text-ivory/65'
            }
          >
            {n!.text}
          </motion.li>
        ))}
      </ul>
    </div>
  );
}

function GoldBurst() {
  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
      {Array.from({ length: 24 }, (_, i) => {
        const a = (i / 24) * Math.PI * 2;
        return (
          <motion.span
            key={i}
            className="absolute h-2 w-2 rounded-full bg-gold-200"
            initial={{ x: 0, y: 0, opacity: 1 }}
            animate={{ x: Math.cos(a) * 220, y: Math.sin(a) * 160, opacity: 0, scale: 0.4 }}
            transition={{ duration: 1.4, ease: 'easeOut' }}
          />
        );
      })}
    </div>
  );
}

function playEvents(
  events: GameEvent[],
  you: string,
  nameOf: (id: string) => string,
  setEffects: React.Dispatch<React.SetStateAction<Record<string, Effect>>>,
  setBanner: (b: Banner) => void,
) {
  let delay = 0;
  const at = Date.now();
  const fx: Record<string, Effect> = {};
  let banner: Banner | null = null;
  let draws = 0;
  for (const e of events) {
    switch (e.e) {
      case 'draw':
        if (draws++ < 5) {
          const d = delay;
          setTimeout(() => (e.card.type === 'number' ? sfx.draw() : sfx.flip()), d);
          delay += 110;
        }
        break;
      case 'bust':
        fx[e.playerId] = { kind: 'bust', at };
        setTimeout(sfx.bust, delay);
        banner = { key: at, text: e.playerId === you ? 'Bust!' : `${nameOf(e.playerId)} busts`, sub: `A second ${e.card.type === 'number' ? e.card.value : ''}`, tone: 'bust' };
        break;
      case 'freeze':
        fx[e.targetId] = { kind: 'freeze', at };
        setTimeout(sfx.freeze, delay);
        banner = { key: at, text: e.targetId === you ? "You're frozen" : `${nameOf(e.targetId)} is frozen`, sub: `Banks ${e.banked} points`, tone: 'freeze' };
        break;
      case 'flipThreeStart':
        fx[e.targetId] = { kind: 'flipThree', at };
        setTimeout(sfx.flipThree, delay);
        banner = { key: at, text: 'Flip Three', sub: `${nameOf(e.targetId)} ${e.targetId === you ? 'draw' : 'draws'} three cards`, tone: 'flip' };
        break;
      case 'secondChanceUsed':
        fx[e.playerId] = { kind: 'shield', at };
        setTimeout(sfx.shield, delay);
        banner = { key: at, text: 'Saved!', sub: `${e.playerId === you ? 'Your' : `${nameOf(e.playerId)}'s`} Second Chance blocks the duplicate`, tone: 'shield' };
        break;
      case 'secondChanceKept':
      case 'secondChanceGiven':
        setTimeout(sfx.shield, delay);
        break;
      case 'vault':
        fx[e.playerId] = { kind: 'vault', at };
        setTimeout(sfx.vault, delay);
        banner = { key: at, text: 'Vault cracked!', sub: `${nameOf(e.playerId)} collected seven numbers · +15`, tone: 'vault' };
        break;
      case 'stay':
        setTimeout(sfx.place, delay);
        break;
      case 'turn':
        if (e.playerId === you) setTimeout(sfx.turn, delay + 150);
        break;
      case 'roundEnd':
        setTimeout(sfx.round, delay + 300);
        break;
      case 'gameOver':
        setTimeout(sfx.victory, delay + 500);
        break;
    }
  }
  if (Object.keys(fx).length) setEffects((prev) => ({ ...prev, ...fx }));
  if (banner) setBanner(banner);
}
