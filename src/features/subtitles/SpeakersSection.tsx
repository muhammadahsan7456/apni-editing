import { useRef, useState } from 'react';
import { Loader2, Users, X } from 'lucide-react';
import type { AudioClip, Project, VideoClip } from '../../types/project';
import { useEditor } from '../../stores/editorStore';
import { getMedia } from '../../services/storage';
import { analyse } from '../../services/analysis';
import { groupVoices, applySpeakerLabels, clearSpeakers, renameSpeaker, speakerNames } from '../../engine/voice';
import { subtitleClips } from '../../engine/subtitles';
import { clipEnd } from '../../engine/timeline';
import { toast } from '../../components/ui/toastStore';

/**
 * Speaker labels for subtitles. Detection is local and heuristic (voice colour + pitch, no AI model,
 * nothing is downloaded or uploaded). Names are plain "Name: " prefixes on the caption text, so they
 * show in the video, in the subtitle list and in SRT export.
 */
export function SpeakersSection({ project, src, assetName }: { project: Project; src?: VideoClip | AudioClip; assetName: string }) {
  const apply = useEditor((s) => s.apply);
  const [count, setCount] = useState<'auto' | number>('auto');
  const [busy, setBusy] = useState<number | null>(null);
  const [note, setNote] = useState<string>('');
  const job = useRef<{ cancel: () => void } | null>(null);
  const names = speakerNames(project);
  const cues = subtitleClips(project);
  const inRange = src ? cues.filter((c) => c.start + c.duration > src.start + 0.05 && c.start < clipEnd(src) - 0.05) : [];

  const detect = async () => {
    if (!src || !inRange.length) return;
    const blob = await getMedia(src.assetId);
    if (!blob) { toast.error('The media file for this clip is missing.'); return; }
    setNote(''); setBusy(0);
    const toSrc = (t: number) => Math.min(src.out, Math.max(src.in, src.in + (t - src.start) * src.speed));
    const ranges = inRange.map((c) => [toSrc(c.start), toSrc(c.start + c.duration)] as [number, number]);
    const j = analyse<'voices'>({ type: 'voices', blob, ranges }, (v) => setBusy(v));
    job.current = j;
    try {
      const { prints } = await j.promise;
      const g = groupVoices(prints, count);
      const ids = inRange.map((c) => c.id);
      apply((p) => applySpeakerLabels(p, ids, g.labels));
      const measured = prints.filter(Boolean).length;
      setNote(`${g.speakers} speaker${g.speakers > 1 ? 's' : ''} found across ${ids.length} subtitle${ids.length > 1 ? 's' : ''}${measured < ids.length ? ` (${ids.length - measured} too short to measure, copied from the neighbouring subtitle)` : ''}. Check the labels and fix any that are wrong.`);
      toast.success(`Labelled ${ids.length} subtitle${ids.length > 1 ? 's' : ''}.`);
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') setNote('Cancelled. Nothing was changed.');
      else { const m = e instanceof Error ? e.message : 'Speaker detection failed.'; toast.error(m); setNote(m); }
    }
    job.current = null; setBusy(null);
  };

  return (
    <section className="card space-y-3 p-3" aria-label="Speakers" data-testid="speakers">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-sm font-medium text-ink-100"><Users size={15} className="text-ember-400" /> Speakers</span>
        <span className="rounded bg-ink-800 px-1.5 py-0.5 text-[10px] font-medium text-ink-400">Heuristic · on device</span>
      </div>
      <p className="text-[11px] leading-relaxed text-ink-500">Groups subtitles by voice colour and pitch. No model download and nothing leaves this device. It works best with clearly different voices; similar voices, overlapping speech, music or noise can be mixed up, so check the labels. Works in any language.</p>
      {!cues.length ? <p className="text-xs text-ink-400">Generate or import subtitles first.</p> : !src ? <p className="text-xs text-ink-400">Add a clip with sound to the timeline first.</p> : (
        <>
          <p className="text-[11px] text-ink-400">{inRange.length} subtitle{inRange.length === 1 ? '' : 's'} on “{assetName}”.</p>
          <label className="block text-xs text-ink-300">Number of speakers
            <select aria-label="Number of speakers" className="field mt-1" value={String(count)} onChange={(e) => setCount(e.target.value === 'auto' ? 'auto' : Number(e.target.value))} disabled={busy !== null}>
              <option value="auto">Auto-detect</option><option value="2">2</option><option value="3">3</option><option value="4">4</option><option value="1">1 (one speaker)</option>
            </select>
          </label>
          {busy !== null ? (
            <div className="space-y-2" role="status">
              <div className="flex items-center gap-2 text-xs text-ink-200"><Loader2 size={13} className="animate-spin" /> Listening to voices… {Math.round(busy * 100)}%</div>
              <button className="btn-secondary w-full" onClick={() => job.current?.cancel()}><X size={13} /> Cancel</button>
            </div>
          ) : (
            <button className="btn-primary h-9 w-full text-xs" disabled={!inRange.length} onClick={() => void detect()}><Users size={14} /> Detect speakers</button>
          )}
        </>
      )}
      {note && busy === null && <p role="status" className="rounded-md bg-ink-800 px-2.5 py-2 text-[11px] leading-relaxed text-ink-300">{note}</p>}
      {!!names.length && (
        <div className="space-y-1.5">
          <div className="text-xs text-ink-300">Rename a speaker (changes every subtitle they have)</div>
          {names.map((n, i) => (
            <label key={n} className="flex items-center gap-2 text-[11px] text-ink-400">
              <span className="w-5 text-right">{i + 1}</span>
              <input aria-label={`Rename speaker ${n}`} defaultValue={n} key={n} maxLength={24} className="field h-8 flex-1"
                onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== n) apply((p) => renameSpeaker(p, n, v)); else e.target.value = n; }}
                onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
              <span className="w-10 text-[10px] tabular-nums">{cues.filter((c) => c.text.startsWith(`${n}: `)).length}×</span>
            </label>
          ))}
          <button className="btn-secondary w-full text-xs" onClick={() => apply(clearSpeakers)}>Remove all speaker labels</button>
        </div>
      )}
    </section>
  );
}
