import { AlertTriangle } from 'lucide-react';
import { checkCompatibility } from '../../services/compat';

export function CompatibilityBanner() {
  const c = checkCompatibility();
  if (c.ok) return null;
  return (
    <div role="alert" className="mb-6 flex gap-3 rounded-lg border border-saffron-400/40 bg-saffron-400/10 p-4 text-sm">
      <AlertTriangle className="shrink-0 text-saffron-400" size={18} />
      <div>
        <p className="font-medium">Your browser is missing features Apni Editing needs:</p>
        <ul className="mt-1 list-disc pl-5 text-ink-500 dark:text-ink-300">{c.missing.map((m) => <li key={m}>{m}</li>)}</ul>
        <p className="mt-1 text-ink-500 dark:text-ink-300">For the best experience use the latest Google Chrome or Microsoft Edge on desktop.</p>
      </div>
    </div>
  );
}
