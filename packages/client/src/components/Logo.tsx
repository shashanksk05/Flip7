/** Original Seventh Vault emblem: an octagonal vault door with a stylised 7. */
export function Emblem({ size = 64, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" className={className} aria-hidden>
      <defs>
        <linearGradient id="emb-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fbf1d2" />
          <stop offset="0.45" stopColor="#d4a53c" />
          <stop offset="0.75" stopColor="#f0d78f" />
          <stop offset="1" stopColor="#6e4f18" />
        </linearGradient>
        <radialGradient id="emb-r" cx="0.5" cy="0.4" r="0.6">
          <stop offset="0" stopColor="#1f1f2b" />
          <stop offset="1" stopColor="#07070a" />
        </radialGradient>
      </defs>
      {Array.from({ length: 24 }, (_, i) => (
        <line key={i} x1="60" y1="4" x2="60" y2={i % 3 === 0 ? 12 : 9} stroke="url(#emb-g)" strokeWidth="1.6" transform={`rotate(${i * 15} 60 60)`} />
      ))}
      <path d="M60 14 92.5 27.5 106 60 92.5 92.5 60 106 27.5 92.5 14 60 27.5 27.5Z" fill="url(#emb-r)" stroke="url(#emb-g)" strokeWidth="3" />
      <path d="M60 24 85.5 34.5 96 60 85.5 85.5 60 96 34.5 85.5 24 60 34.5 34.5Z" fill="none" stroke="url(#emb-g)" strokeWidth="0.8" opacity="0.6" />
      {[0, 90, 180, 270].map((a) => (
        <circle key={a} cx="60" cy="30" r="2.4" fill="url(#emb-g)" transform={`rotate(${a + 45} 60 60)`} />
      ))}
      <path d="M45 42 H76 L57 82" fill="none" stroke="url(#emb-g)" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M52 62 H70" stroke="url(#emb-g)" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}

export function Logo({ compact = false }: { compact?: boolean }) {
  if (compact)
    return (
      <div className="flex items-center gap-2">
        <Emblem size={30} />
        <span className="font-display text-lg font-bold tracking-wide gold-text">Seventh Vault</span>
      </div>
    );
  return (
    <div className="flex flex-col items-center text-center">
      <Emblem size={112} className="drop-shadow-[0_0_30px_rgba(212,165,60,0.35)]" />
      <h1 className="mt-4 font-display text-5xl font-extrabold tracking-tight sm:text-7xl">
        <span className="gold-text">Seventh Vault</span>
      </h1>
      <p className="mt-3 text-xs font-semibold uppercase tracking-[0.45em] text-gold-200/60 sm:text-sm">Draw · Bank · Crack the vault</p>
    </div>
  );
}
