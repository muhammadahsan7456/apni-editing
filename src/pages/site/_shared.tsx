import type { ReactNode } from 'react';

export function PageHeader({ eyebrow, title, intro }: { eyebrow: string; title: ReactNode; intro?: ReactNode }) {
  return (
    <div className="mx-auto max-w-4xl px-5 pb-10 pt-16 text-center md:pt-24">
      <p className="mb-3 text-xs font-semibold uppercase tracking-[0.2em] text-ember-500">{eyebrow}</p>
      <h1 className="font-display text-4xl font-bold tracking-tight md:text-5xl">{title}</h1>
      {intro && <p className="mx-auto mt-4 max-w-2xl text-lg text-ink-500 dark:text-ink-300">{intro}</p>}
    </div>
  );
}

export function Section({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`mx-auto max-w-6xl px-5 ${className}`}>{children}</section>;
}

export function StatusPill({ status }: { status: 'available' | 'soon' | 'planned' }) {
  const m = {
    available: ['Available now', 'border-lagoon-400/40 bg-lagoon-400/10 text-lagoon-500 dark:text-lagoon-400'],
    soon: ['Coming soon', 'border-saffron-400/40 bg-saffron-400/10 text-saffron-400'],
    planned: ['Planned', 'border-ink-300 text-ink-400 dark:border-ink-600'],
  }[status];
  return <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${m[1]}`}>{m[0]}</span>;
}
