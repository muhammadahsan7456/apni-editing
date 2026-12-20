/** Original Apni Editing mark: a play triangle cut by an edit line, forming an "A". */
export function LogoMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <defs>
        <linearGradient id="apni-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ff6b3d" />
          <stop offset="1" stopColor="#ffb547" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill="#0c0e14" />
      <path d="M16 6 L26 25 H6 Z" fill="url(#apni-g)" />
      <path d="M11 18.5 H21" stroke="#0c0e14" strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="16" cy="13" r="1.6" fill="#0c0e14" />
    </svg>
  );
}

export function Logo({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 font-display font-semibold tracking-tight ${className}`}>
      <LogoMark />
      <span>Apni <span className="brand-text">Editing</span></span>
    </span>
  );
}
