import { useState } from 'react';
import { Loader2, Play, Plus, X, Wand2 } from 'lucide-react';
import type { AudioClip, VideoClip } from '../../types/project';
import { useEditor, useProject } from '../../stores/editorStore';
import { addSuggestedClip, findClip } from '../../engine/timeline';
import { buildSuggestions, checkRange, type ClipSuggestion } from '../../engine/suggest';
import { analyse } from '../../services/analysis';
import { getMedia } from '../../services/storage';
import { toast } from '../../components/ui/toastStore';
import { formatTime } from '../../utils/format';
import { useEngine } from './context';

/** Smart clip suggestions: heuristics (sound activity + scene changes), shown honestly as such. */
export function ClipSuggestions({ clip, hasAudio, silenceDb, minSilence }: { clip: VideoClip | AudioClip; hasAudio: boolean; silenceDb: number; minSilence: number }) {
  const project = useProject();
  const apply = useEditor((s) => s.apply);
  const engine = useEngine();
  const [busy, setBusy] = useState<string | null>(null);
  const [res, setRes] = useState<{ clipId: string; list: ClipSuggestion[]; accepted: string[] } | null>(null);
  const [drafts, setDrafts] = useState<Record<string, { a: string; b: string }>>({});
  const asset = project?.assets.find((a) => a.id === clip.assetId);
  const mine = res && res.clipId === clip.id ? res : null;

  const run = async () => {
    const blob = await getMedia(clip.assetId);
    if (!blob) { toast.error('The media file for this clip is missing.'); return; }
    setBusy('Analysing… 0%');
    try {
      let silences: [number, number][] | null = null;
      let cuts: number[] | null = null;
      const steps = (hasAudio ? 1 : 0) + (clip.type === 'video' ? 1 : 0);
      let done = 0;
      const prog = (v: number) => setBusy(`Analysing… ${Math.round(((done + v) / Math.max(1, steps)) * 100)}%`);
      if (hasAudio) { silences = (await analyse<'silence'>({ type: 'silence', blob, from: clip.in, to: clip.out, thresholdDb: silenceDb, minSilence, padding: 0.1 }, prog).promise).ranges; done++; }
      if (clip.type === 'video') { cuts = (await analyse<'scenes'>({ type: 'scenes', blob, from: clip.in, to: clip.out, sensitivity: 0.5 }, prog).promise).cuts; done++; }
      const list = buildSuggestions({ from: clip.in, to: clip.out, silences, cuts });
      setRes({ clipId: clip.id, list, accepted: [] });
      setDrafts({});
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Analysis failed.'); }
    setBusy(null);
  };
  const draft = (s: ClipSuggestion) => drafts[s.id] ?? { a: s.start.toFixed(1), b: s.end.toFixed(1) };
  const range = (s: ClipSuggestion) => { const d = draft(s); return { a: parseFloat(d.a), b: parseFloat(d.b) }; };
  const preview = (s: ClipSuggestion) => {
    const { a, b } = range(s);
    if (checkRange(a, b, clip.in, clip.out)) return;
    const t0 = clip.start + (a - clip.in) / clip.speed;
    engine.seek(t0);
    void engine.play();
    const t1 = clip.start + (b - clip.in) / clip.speed;
    const iv = window.setInterval(() => { if (!engine.isPlaying || engine.currentTime >= t1) { window.clearInterval(iv); if (engine.isPlaying) engine.pause(); } }, 50);
  };
  const accept = (s: ClipSuggestion) => {
    const { a, b } = range(s);
    const err = checkRange(a, b, clip.in, clip.out);
    if (err || !asset) { toast.error(err ?? 'The media for this clip is missing.'); return; }
    let ok = false;
    apply((p) => {
      if (!findClip(p, clip.id)) return p;
      const r = addSuggestedClip(p, clip.id, a, b, asset);
      ok = !!r.clipId;
      return r.project;
    });
    if (!ok) { toast.error('That part could not be added.'); return; }
    setRes((r) => (r ? { ...r, accepted: [...r.accepted, s.id] } : r));
    toast.success(`Added ${formatTime(a)}–${formatTime(b)} as a new clip at the end of the timeline. The original is untouched. Ctrl+Z undoes it.`);
  };
  const reject = (s: ClipSuggestion) => setRes((r) => (r ? { ...r, list: r.list.filter((x) => x.id !== s.id) } : r));

  return (
    <div className="card space-y-3 p-3" data-testid="clip-suggestions">
      <div className="flex items-center gap-2 text-sm font-medium text-ink-100"><Wand2 size={16} className="text-lagoon-400" /> Clip suggestions</div>
      <p className="text-[11px] text-ink-500">Basic heuristics, not AI: finds stretches with continuous sound{clip.type === 'video' ? ' and cuts them at picture changes' : ''}. It does not understand what is said or shown, so check each one. Uses the silence settings above.</p>
      <button className="btn-secondary w-full" disabled={!!busy} onClick={() => void run()}>{busy ? <><Loader2 size={14} className="animate-spin" /> {busy}</> : 'Suggest clips'}</button>
      {mine && (mine.list.length === 0 ? <p className="text-xs text-ink-400">No suggestions with these settings. Try a lower silence level or a shorter minimum silence.</p> : (
        <ul className="space-y-2">
          {mine.list.map((s) => {
            const { a, b } = range(s);
            const err = checkRange(a, b, clip.in, clip.out);
            const done = mine.accepted.includes(s.id);
            return (
              <li key={s.id} className="rounded-lg border border-ink-800 bg-ink-900 p-2 text-xs" aria-label={`Suggestion ${formatTime(s.start)}`}>
                <div className="flex items-center justify-between text-ink-200"><span className="font-mono">{formatTime(a)}–{formatTime(b)}</span><span className="text-ink-400">{Number.isFinite(b - a) ? (b - a).toFixed(1) : '–'} s</span></div>
                <p className="mt-1 text-[11px] text-ink-500">{s.reason}</p>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <label className="text-[11px] text-ink-400">Start (s)<input className="field mt-0.5 w-full !py-1" inputMode="decimal" aria-label="Suggestion start" value={draft(s).a} onChange={(e) => setDrafts((d) => ({ ...d, [s.id]: { ...draft(s), a: e.target.value } }))} /></label>
                  <label className="text-[11px] text-ink-400">End (s)<input className="field mt-0.5 w-full !py-1" inputMode="decimal" aria-label="Suggestion end" value={draft(s).b} onChange={(e) => setDrafts((d) => ({ ...d, [s.id]: { ...draft(s), b: e.target.value } }))} /></label>
                </div>
                {err && <p className="mt-1 text-[11px] text-ember-400">{err}</p>}
                <div className="mt-2 flex gap-2">
                  <button className="btn-secondary flex-1" disabled={!!err} onClick={() => preview(s)}><Play size={12} /> Preview</button>
                  <button className="btn-secondary flex-1 border-ember-500/60" disabled={!!err || done} onClick={() => accept(s)}><Plus size={12} /> {done ? 'Added' : 'Accept'}</button>
                  <button className="btn-secondary" aria-label="Reject suggestion" onClick={() => reject(s)}><X size={12} /></button>
                </div>
              </li>
            );
          })}
        </ul>
      ))}
    </div>
  );
}
