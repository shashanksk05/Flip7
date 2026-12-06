import { useEffect } from 'react';
import { Logo } from '../components/Logo';
import { Background } from '../components/Background';
import { Spinner } from '../components/ui';
import { clearReplaced, getSession, getSocket, joinRoom, resume, savedName, setWantedRoom, useClient } from '../lib/socket';
import { navigate } from '../lib/router';
import { NameForm } from './NameForm';
import { Lobby } from './Lobby';
import { Game } from './Game';

export function RoomRoute({ code }: { code: string }) {
  const client = useClient();
  const sess = getSession();
  const mine = sess?.code === code ? sess : null;

  useEffect(() => {
    setWantedRoom(code);
    const s = getSocket();
    if (s.connected && mine && client.room?.code !== code) void resume(mine);
    return () => setWantedRoom(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  if (client.replaced) {
    return (
      <Shell>
        <p className="text-center text-ivory/80">This seat is now open in another tab or device.</p>
        <button
          className="btn-gold mt-6 w-full"
          onClick={() => {
            clearReplaced();
            if (mine) void resume(mine);
          }}
        >
          Play here instead
        </button>
      </Shell>
    );
  }

  if (client.room && client.room.code === code) {
    return client.room.status === 'lobby' ? <Lobby room={client.room} /> : <Game />;
  }

  if (mine && !client.resumeFailed) {
    return (
      <Shell>
        <Spinner label={client.connection === 'connected' ? 'Returning to your seat…' : 'Connecting to the table… (a sleeping server can take up to a minute to wake)'} />
      </Shell>
    );
  }

  return (
    <Shell>
      <h2 className="mb-1 text-center font-display text-2xl font-bold text-gold-100">You're invited</h2>
      <p className="mb-6 text-center text-sm text-ivory/60">
        Room <span className="font-display tracking-[0.3em] text-gold-200">{code}</span>
      </p>
      {client.resumeFailed && <p className="mb-4 text-center text-sm text-amber-200/80">Your previous seat is no longer available. Join again below.</p>}
      <NameForm
        initialCode={code}
        initialName={savedName()}
        submitLabel="Join the table"
        onSubmit={async ({ name }) => {
          const r = await joinRoom(code, name);
          return r.ok ? null : r.error;
        }}
      />
      <button className="mt-4 w-full text-sm text-ivory/50 hover:text-ivory" onClick={() => navigate('/')}>
        Back to home
      </button>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4 py-10">
      <Background />
      <button onClick={() => navigate('/')} className="mb-8" aria-label="Home">
        <Logo compact />
      </button>
      <div className="panel w-full max-w-md p-6 sm:p-8">{children}</div>
    </div>
  );
}
