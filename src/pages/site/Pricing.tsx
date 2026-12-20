import { Check } from 'lucide-react';
import { LinkButton } from '../../components/ui/Button';
import { PageHeader, Section } from './_shared';

export default function Pricing() {
  return (
    <>
      <PageHeader eyebrow="Pricing" title="Free during early access" intro="Every feature that works today is free to use. Paid plans don't exist yet; we'll announce prices clearly before anything changes." />
      <Section>
        <div className="grid gap-5 md:grid-cols-3">
          <Plan name="Free" price="Rs 0" note="Available now" highlight items={['All current editing tools', '720p and 1080p MP4 export', 'No watermark', 'No account needed', 'Projects saved in your browser']} cta />
          <Plan name="Creator" price="Not yet priced" note="Planned" items={['AI subtitles and silence removal', 'Cloud project sync', 'Brand kits and caption styles', '4K export']} />
          <Plan name="Team / Agency" price="Not yet priced" note="Planned" items={['Shared workspaces', 'Team brand assets', 'Review and comments', 'Priority support']} />
        </div>
      </Section>
    </>
  );
}

function Plan({ name, price, note, items, highlight = false, cta = false }: { name: string; price: string; note: string; items: string[]; highlight?: boolean; cta?: boolean }) {
  return (
    <div className={`flex flex-col rounded-2xl border p-7 ${highlight ? 'border-ember-500/60 bg-white shadow-xl dark:bg-ink-900' : 'border-ink-200 bg-white/60 dark:border-ink-800 dark:bg-ink-900/50'}`}>
      <div className="flex items-center justify-between"><h2 className="text-lg font-semibold">{name}</h2><span className="text-xs text-ink-400">{note}</span></div>
      <p className="mt-4 font-display text-3xl font-bold">{price}</p>
      <ul className="mt-6 flex-1 space-y-3 text-sm">
        {items.map((i) => <li key={i} className="flex gap-2 text-ink-600 dark:text-ink-300"><Check size={16} className="mt-0.5 shrink-0 text-lagoon-400" />{i}</li>)}
      </ul>
      {cta ? <LinkButton to="/app/new" variant="primary" className="mt-8">Start editing free</LinkButton> : <button disabled className="mt-8 h-10 rounded-lg border border-ink-200 text-sm text-ink-400 dark:border-ink-700">Not available yet</button>}
    </div>
  );
}
