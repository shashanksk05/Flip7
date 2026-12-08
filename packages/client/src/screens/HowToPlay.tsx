import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { scoreHand, type Card as CardT } from '@vault/engine';
import { Card } from '../cards/Card';
import { ACTION_META, MOD_META } from '../lib/cards';
import { navigate } from '../lib/router';
import { Logo } from '../components/Logo';

const N = (v: number, i = 0): CardT => ({ id: `h${v}-${i}`, type: 'number', value: v as never });
const A = (a: 'freeze' | 'flipThree' | 'secondChance'): CardT => ({ id: `h-${a}`, type: 'action', action: a });
const M = (m: 'plus4' | 'times2'): CardT => ({ id: `h-${m}`, type: 'modifier', modifier: m });

const STEPS: { title: string; body: string; cards: CardT[] }[] = [
  {
    title: 'Collect numbers',
    body: 'On your turn, Hit to draw a card or Stay to bank your points for the round. Each number card is worth its face value.',
    cards: [N(3), N(8), N(12)],
  },
  {
    title: "Don't repeat yourself",
    body: 'Draw a number you already have and you bust: zero points this round. The more cards you hold, the riskier the next draw.',
    cards: [N(8), N(5), N(8, 1)],
  },
  {
    title: 'Crack the vault',
    body: 'Collect seven different numbers and the round ends at once. You earn a 15 point bonus on top of your cards. Zero counts as a number too.',
    cards: [N(0), N(2), N(4), N(6), N(9), N(10), N(11)],
  },
  {
    title: 'Bonus cards',
    body: '+2 to +10 add to your score. x2 doubles your number cards only. They never cause a bust and do not count toward the seven.',
    cards: [M('plus4'), M('times2')],
  },
  {
    title: 'Action cards',
    body: 'Freeze makes a player bank and sit out. Flip Three forces a player to draw three cards. Second Chance saves you from one duplicate.',
    cards: [A('freeze'), A('flipThree'), A('secondChance')],
  },
  {
    title: 'First to 200',
    body: 'Rounds continue until someone has 200 or more at the end of a round. Highest total wins; a tie at the top means another round.',
    cards: [],
  },
];

/** Scripted practice hand: no opponents, clearly a tutorial. */
const PRACTICE: CardT[] = [N(6), N(11), M('times2'), A('secondChance'), N(11, 1), N(2), M('plus4'), N(6, 1)];

export function HowToPlay({ page, rulesOnly }: { page?: boolean; rulesOnly?: boolean }) {
  const content = rulesOnly ? <Rules /> : <Tutorial />;
  if (!page) return content;
  return (
    <div className="mx-auto min-h-screen max-w-4xl px-4 pb-16">
      <header className="flex items-center justify-between py-4">
        <button onClick={() => navigate('/')} aria-label="Home">
          <Logo compact />
        </button>
        <button className="btn-ghost px-3 py-2 text-sm" onClick={() => navigate('/')}>
          Back
        </button>
      </header>
      <h1 className="mb-6 font-display text-4xl font-bold brand-text">How to play</h1>
      <div className="panel p-5 sm:p-8">
        <Tutorial />
      </div>
      <h2 className="mb-4 mt-10 font-display text-3xl font-bold brand-text">Full rules</h2>
      <div className="panel p-5 sm:p-8">
        <Rules />
      </div>
    </div>
  );
}

function Tutorial() {
  const [step, setStep] = useState(0);
  const practice = step === STEPS.length;
  return (
    <div>
      <div className="mb-5 flex gap-1.5" role="tablist" aria-label="Tutorial steps">
        {[...STEPS, { title: 'Practice' }].map((s, i) => (
          <button
            key={s.title}
            onClick={() => setStep(i)}
            className={`h-1.5 flex-1 rounded-full transition ${i <= step ? 'bg-brand-500' : 'bg-fg/10'}`}
            aria-label={`Step ${i + 1}: ${s.title}`}
          />
        ))}
      </div>
      <AnimatePresence mode="wait">
        <motion.div key={step} initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} transition={{ duration: 0.2 }}>
          {practice ? (
            <Practice />
          ) : (
            <div className="min-h-[260px]">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-700/60">
                Step {step + 1} of {STEPS.length + 1}
              </p>
              <h3 className="mt-1 font-display text-2xl font-bold text-brand-700">{STEPS[step].title}</h3>
              <p className="mt-2 max-w-xl text-fg/75">{STEPS[step].body}</p>
              <div className="mt-6 flex flex-wrap gap-2">
                {STEPS[step].cards.map((c, i) => (
                  <Card key={c.id} card={c} size="md" flipIn highlight={step === 1 && i === 2 ? 'bust' : null} />
                ))}
                {step === STEPS.length - 1 && (
                  <div className="font-display text-6xl font-extrabold brand-text">200</div>
                )}
              </div>
            </div>
          )}
        </motion.div>
      </AnimatePresence>
      <div className="mt-6 flex justify-between">
        <button className="btn-ghost px-4 py-2" disabled={step === 0} onClick={() => setStep(step - 1)}>
          Back
        </button>
        {!practice && (
          <button className="btn-primary px-5 py-2" onClick={() => setStep(step + 1)}>
            {step === STEPS.length - 1 ? 'Try a practice hand' : 'Next'}
          </button>
        )}
      </div>
    </div>
  );
}

function Practice() {
  const [pos, setPos] = useState(0);
  const [hand, setHand] = useState<CardT[]>([]);
  const [shield, setShield] = useState<CardT | null>(null);
  const [state, setState] = useState<'playing' | 'stayed' | 'busted'>('playing');
  const [bust, setBust] = useState<CardT | null>(null);
  const [note, setNote] = useState('Press Hit to draw your first card.');
  const numbers = hand.filter((c) => c.type === 'number');
  const mods = hand.filter((c) => c.type === 'modifier');
  const score = scoreHand({ numbers, modifiers: mods, busted: state === 'busted', vault: false });

  const reset = () => {
    setPos(0);
    setHand([]);
    setShield(null);
    setBust(null);
    setState('playing');
    setNote('Press Hit to draw your first card.');
  };

  const hit = () => {
    const next = PRACTICE[pos];
    if (!next) return;
    setPos(pos + 1);
    if (next.type === 'number' && numbers.some((c) => c.type === 'number' && c.value === next.value)) {
      if (shield) {
        setShield(null);
        setNote(`A second ${next.value}! Your Second Chance absorbed it: both cards are discarded and you are still in.`);
        return;
      }
      setBust(next);
      setState('busted');
      setNote(`Another ${next.value}: bust! You score 0 this round. Staying one card earlier would have banked ${score.total}.`);
      return;
    }
    if (next.type === 'action') {
      setShield(next);
      setNote('Second Chance! It will protect you from one duplicate number.');
      return;
    }
    setHand(hand.concat(next));
    if (next.type === 'modifier') {
      setNote(next.modifier === 'times2' ? 'x2: your number cards now count double.' : `+${next.modifier.replace('plus', '')} bonus added.`);
    } else setNote(`A ${next.value}. Keep going, or stay and bank?`);
  };

  return (
    <div className="min-h-[260px]">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-700/60">Practice hand (just you, nothing is scored)</p>
      <div className="mt-3 flex min-h-[90px] flex-wrap gap-2">
        {hand.map((c) => (
          <Card key={c.id} card={c} size="md" flipIn />
        ))}
        {shield && <Card key={shield.id} card={shield} size="md" flipIn highlight="shield" />}
        {bust && <Card key={bust.id} card={bust} size="md" flipIn highlight="bust" />}
      </div>
      <p className="mt-4 min-h-[48px] text-fg/80" aria-live="polite">
        {note}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button className="btn-primary px-6" disabled={state !== 'playing' || pos >= PRACTICE.length} onClick={hit}>
          Hit
        </button>
        <button
          className="btn-ghost px-6"
          disabled={state !== 'playing' || hand.length + (shield ? 1 : 0) === 0}
          onClick={() => {
            setState('stayed');
            setNote(`You banked ${score.total} points. Nice and safe.`);
          }}
        >
          Stay
        </button>
        {state !== 'playing' && (
          <button className="btn-ghost px-4" onClick={reset}>
            Play again
          </button>
        )}
        <span className="ml-auto text-right">
          <span className="block text-xs uppercase tracking-widest text-fg/40">Round score</span>
          <span className="font-display text-3xl font-bold text-brand-700">{score.total}</span>
        </span>
      </div>
    </div>
  );
}

export function Rules() {
  return (
    <div className="space-y-5 text-fg/80 [&_h4]:mb-1 [&_h4]:font-display [&_h4]:text-lg [&_h4]:font-bold [&_h4]:text-brand-700">
      <section>
        <h4>Goal</h4>
        <p>Be the player with the most points once anyone reaches 200 at the end of a round. If the top score is tied, keep playing rounds until there is a single leader.</p>
      </section>
      <section>
        <h4>The deck (94 cards)</h4>
        <p>Number cards 0 to 12, with as many copies as the number (one 0, one 1, two 2s … twelve 12s): 79 cards. Nine action cards: three Freeze, three Flip Three, three Second Chance. Six bonus cards: +2, +4, +6, +8, +10 and x2.</p>
      </section>
      <section>
        <h4>A round</h4>
        <p>The dealer gives everyone one face-up card, starting to their left. Action cards dealt this way are resolved straight away. Then, starting left of the dealer and going clockwise, each player still in the round chooses to Hit (draw one card) or Stay (bank their points and sit out the rest of the round). You need at least one card in front of you to stay.</p>
      </section>
      <section>
        <h4>Busting and the vault</h4>
        <p>Drawing a number you already hold is a bust: you are out of the round with 0 points. Collecting seven different numbers cracks the vault: the round ends immediately and you get +15. Everyone else who has not busted scores their cards.</p>
      </section>
      <section>
        <h4>Action cards</h4>
        <ul className="list-disc space-y-1 pl-5">
          <li><b className="text-sky-700">{ACTION_META.freeze.title}:</b> {ACTION_META.freeze.long}</li>
          <li><b className="text-orange-700">{ACTION_META.flipThree.title}:</b> {ACTION_META.flipThree.long}</li>
          <li><b className="text-emerald-700">{ACTION_META.secondChance.title}:</b> {ACTION_META.secondChance.long} Unused ones are discarded at the end of the round.</li>
        </ul>
        <p className="mt-2 text-sm text-fg/55">If an action card has only one possible target (for example you are the last player in the round), it is applied automatically.</p>
      </section>
      <section>
        <h4>Scoring</h4>
        <p>{MOD_META.long}</p>
        <p className="mt-2 rounded-lg border border-brand-400/20 bg-surface-800/60 p-3 font-mono text-sm text-brand-700">
          Round score = (sum of numbers × 2 if you have x2) + bonus cards + 15 if you cracked the vault
        </p>
        <p className="mt-2 text-sm">Example: 3, 5, 8, x2, +6 → (16 × 2) + 6 = 38.</p>
      </section>
      <section>
        <h4>Between rounds</h4>
        <p>Used cards go to the discard pile and the dealer moves one seat clockwise. When the draw pile runs out, the discard pile is shuffled to form a new one (cards in front of players stay put).</p>
      </section>
    </div>
  );
}
