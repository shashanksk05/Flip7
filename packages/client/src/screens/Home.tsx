import { useState } from 'react';
import { motion } from 'framer-motion';
import { Background } from '../components/Background';
import { Logo } from '../components/Logo';
import { Modal, MuteButton } from '../components/ui';
import { NameForm } from './NameForm';
import { HowToPlay } from './HowToPlay';
import { createRoom, getSession, joinRoom, savedName } from '../lib/socket';
import { navigate } from '../lib/router';

export function Home() {
  const [mode, setMode] = useState<null | 'create' | 'join' | 'rules'>(null);
  const sess = getSession();
  return (
    <div className="relative flex min-h-screen flex-col">
      <Background />
      <header className="flex items-center justify-end p-4">
        <MuteButton />
      </header>
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center px-5 pb-16">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7 }}>
          <Logo />
        </motion.div>
        <motion.p
          className="mt-6 max-w-md text-center text-ivory/70"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.3 }}
        >
          A real-time card game for 2 to 10 players. Draw numbers without repeating one, bank your points before you bust,
          and be first to 200.
        </motion.p>
        <motion.div
          className="mt-10 grid w-full gap-3"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.45 }}
        >
          <button className="btn-gold relative overflow-hidden py-4 text-lg shimmer" onClick={() => setMode('create')}>
            Play: create a room
          </button>
          <button className="btn-ghost py-4 text-lg" onClick={() => setMode('join')}>
            Join with a code
          </button>
          {sess && (
            <button className="btn-ghost" onClick={() => navigate(`/r/${sess.code}`)}>
              Return to room {sess.code}
            </button>
          )}
          <div className="grid grid-cols-2 gap-3">
            <button className="btn-ghost" onClick={() => navigate('/how-to-play')}>
              How to play
            </button>
            <button className="btn-ghost" onClick={() => setMode('rules')}>
              Game rules
            </button>
          </div>
        </motion.div>
      </main>
      <footer className="pb-6 text-center text-xs text-ivory/35">Seventh Vault · an original card game · no sign-up needed</footer>

      <Modal open={mode === 'create'} onClose={() => setMode(null)} title="Create a private room">
        <NameForm
          submitLabel="Create room"
          initialName={savedName()}
          onSubmit={async ({ name }) => {
            const r = await createRoom(name);
            if (r.ok) navigate(`/r/${r.code}`);
            return r.ok ? null : r.error;
          }}
        />
      </Modal>
      <Modal open={mode === 'join'} onClose={() => setMode(null)} title="Join a room">
        <NameForm
          askCode
          submitLabel="Join room"
          initialName={savedName()}
          onSubmit={async ({ name, code }) => {
            const r = await joinRoom(code!, name);
            if (r.ok) navigate(`/r/${r.code}`);
            return r.ok ? null : r.error;
          }}
        />
      </Modal>
      <Modal open={mode === 'rules'} onClose={() => setMode(null)} title="Game rules" wide>
        <HowToPlay rulesOnly />
      </Modal>
    </div>
  );
}
