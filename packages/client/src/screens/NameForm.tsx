import { useState } from 'react';
import { ROOM_CODE_ALPHABET } from '@vault/engine';

export function NameForm({
  askCode,
  initialCode = '',
  initialName = '',
  submitLabel,
  onSubmit,
}: {
  askCode?: boolean;
  initialCode?: string;
  initialName?: string;
  submitLabel: string;
  onSubmit: (v: { name: string; code?: string }) => Promise<string | null>;
}) {
  const [name, setName] = useState(initialName);
  const [code, setCode] = useState(initialCode);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const cleanCode = code
    .toUpperCase()
    .split('')
    .filter((c) => ROOM_CODE_ALPHABET.includes(c))
    .join('')
    .slice(0, 6);
  const valid = name.trim().length > 0 && (!askCode || cleanCode.length === 6);
  return (
    <form
      className="grid gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!valid || busy) return;
        setBusy(true);
        setErr(null);
        const error = await onSubmit({ name: name.trim(), code: askCode ? cleanCode : undefined });
        setBusy(false);
        if (error) setErr(error);
      }}
    >
      {askCode && (
        <div>
          <label className="label" htmlFor="code">
            Room code
          </label>
          <input
            id="code"
            className="input text-center font-display text-2xl tracking-[0.5em] uppercase"
            value={cleanCode}
            onChange={(e) => setCode(e.target.value)}
            placeholder="ABC123"
            autoComplete="off"
            autoCapitalize="characters"
            inputMode="text"
            maxLength={8}
            autoFocus={!initialCode}
          />
        </div>
      )}
      <div>
        <label className="label" htmlFor="nick">
          Your nickname
        </label>
        <input
          id="nick"
          className="input"
          value={name}
          onChange={(e) => setName(e.target.value.slice(0, 16))}
          placeholder="e.g. Ace"
          maxLength={16}
          autoComplete="nickname"
          autoFocus={!askCode || !!initialCode}
        />
      </div>
      {err && <p className="rounded-lg border border-red-400/30 bg-red-950/40 px-3 py-2 text-sm text-red-200" role="alert">{err}</p>}
      <button className="btn-gold py-4 text-lg" disabled={!valid || busy}>
        {busy ? 'Connecting…' : submitLabel}
      </button>
      <p className="text-center text-xs text-ivory/40">No account needed. Your seat is saved in this browser so you can rejoin after a refresh.</p>
    </form>
  );
}
