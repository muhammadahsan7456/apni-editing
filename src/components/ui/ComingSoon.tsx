export function ComingSoonBadge({ label = 'Coming soon' }: { label?: string }) {
  return <span className="whitespace-nowrap rounded-full border border-saffron-400/40 bg-saffron-400/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-saffron-400">{label}</span>;
}
