/** Seventh Vault emblem: a rounded octagonal vault door with a bold 7. */
export function Emblem({ size = 64, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" className={className} aria-hidden>
      <defs>
        <linearGradient id="emb-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#8a7cff" />
          <stop offset="1" stopColor="#4f3fd6" />
        </linearGradient>
      </defs>
      <path d="M60 8 96.8 23.2 112 60 96.8 96.8 60 112 23.2 96.8 8 60 23.2 23.2Z" fill="url(#emb-g)" stroke="#ffffff" strokeWidth="4" strokeLinejoin="round" />
      <circle cx="60" cy="60" r="36" fill="#ffffff" opacity="0.14" />
      {[0, 90, 180, 270].map((a) => (
        <circle key={a} cx="60" cy="22" r="3.5" fill="#ffcf4d" transform={`rotate(${a + 45} 60 60)`} />
      ))}
      <path d="M44 41 H77 L57 83" fill="none" stroke="#ffffff" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Logo({ compact = false }: { compact?: boolean }) {
  if (compact)
    return (
      <div className="flex items-center gap-2">
        <Emblem size={32} />
        <span className="font-display text-xl font-extrabold tracking-tight brand-text">Seventh Vault</span>
      </div>
    );
  return (
    <div className="flex flex-col items-center text-center">
      <Emblem size={112} className="drop-shadow-[0_16px_30px_rgba(79,63,214,0.35)]" />
      <h1 className="mt-4 font-display text-5xl font-extrabold tracking-tight sm:text-7xl">
        <span className="brand-text">Seventh Vault</span>
      </h1>
      <p className="mt-3 text-xs font-bold uppercase tracking-[0.35em] text-brand-600/70 sm:text-sm">Draw · Bank · Crack the vault</p>
    </div>
  );
}
