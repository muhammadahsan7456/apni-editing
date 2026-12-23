import { CheckCircle2, AlertTriangle, Info, X } from 'lucide-react';
import { useToasts } from './toastStore';

export function Toaster() {
  const { toasts, dismiss } = useToasts();
  const icon = { success: <CheckCircle2 size={18} className="text-lagoon-400" />, error: <AlertTriangle size={18} className="text-red-400" />, info: <Info size={18} className="text-saffron-400" /> };
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-80 flex-col gap-2" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className="animate-rise pointer-events-auto flex items-start gap-2 rounded-lg border border-ink-700 bg-ink-850/95 p-3 text-sm text-ink-100 shadow-xl backdrop-blur">
          {icon[t.kind]}
          <span className="flex-1">{t.text}</span>
          <button onClick={() => dismiss(t.id)} aria-label="Dismiss" className="text-ink-400 hover:text-white"><X size={14} /></button>
        </div>
      ))}
    </div>
  );
}
