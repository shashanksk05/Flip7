import { AnimatePresence, motion, animate, useReducedMotion } from 'framer-motion';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { setMuted } from '../lib/sound';
import { useMuted } from '../lib/hooks';

export function Modal({ open, onClose, children, title, wide }: { open: boolean; onClose?: () => void; children: ReactNode; title?: string; wide?: boolean }) {
  useEffect(() => {
    if (!open || !onClose) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          <motion.div
            className={`panel max-h-[92vh] w-full overflow-y-auto rounded-b-none p-5 sm:rounded-2xl sm:p-7 ${wide ? 'sm:max-w-4xl' : 'sm:max-w-md'}`}
            initial={{ y: 40, opacity: 0, scale: 0.98 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 30, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 300, damping: 30 }}
          >
            {(title || onClose) && (
              <div className="mb-4 flex items-start justify-between gap-4">
                {title && <h2 className="font-display text-2xl font-bold text-brand-700">{title}</h2>}
                {onClose && (
                  <button className="rounded-lg p-1 text-fg/50 hover:text-fg" onClick={onClose} aria-label="Close">
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 6l12 12M18 6L6 18" /></svg>
                  </button>
                )}
              </div>
            )}
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function MuteButton() {
  const muted = useMuted();
  return (
    <button
      className="rounded-lg border border-brand-400/20 bg-surface-800/60 p-2 text-brand-700 hover:border-brand-300/60"
      onClick={() => setMuted(!muted)}
      aria-label={muted ? 'Unmute sounds' : 'Mute sounds'}
      title={muted ? 'Unmute' : 'Mute'}
    >
      {muted ? (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M11 5 6 9H2v6h4l5 4V5z" /><path d="m23 9-6 6M17 9l6 6" /></svg>
      ) : (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M11 5 6 9H2v6h4l5 4V5z" /><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14" /></svg>
      )}
    </button>
  );
}

export function AnimatedNumber({ value, from }: { value: number; from?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const reduce = useReducedMotion();
  const prev = useRef(from ?? value);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (reduce) {
      el.textContent = String(value);
      prev.current = value;
      return;
    }
    const ctl = animate(prev.current, value, {
      duration: 1.1,
      ease: 'easeOut',
      onUpdate: (v) => (el.textContent = String(Math.round(v))),
    });
    prev.current = value;
    return () => ctl.stop();
  }, [value, reduce]);
  return <span ref={ref}>{from ?? value}</span>;
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="flex flex-col items-center gap-4 py-10 text-brand-700/80">
      <div className="h-10 w-10 animate-spin rounded-full border-2 border-brand-400/20 border-t-brand-300" />
      {label && <p className="text-sm">{label}</p>}
    </div>
  );
}

export function Crown({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`inline h-4 w-4 ${className}`} fill="#f6b81c" aria-label="Host">
      <path d="M3 18h18l-1.5-9-4.5 4-3-7-3 7-4.5-4L3 18z" />
    </svg>
  );
}

export function CopyButton({ text, label, className = 'btn-ghost' }: { text: string; label: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      className={className}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
        } catch {
          const ta = document.createElement('textarea');
          ta.value = text;
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          ta.remove();
        }
        setDone(true);
        setTimeout(() => setDone(false), 1800);
      }}
    >
      {done ? 'Copied!' : label}
    </button>
  );
}
