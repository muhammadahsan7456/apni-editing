import { useEffect, useMemo, useRef, useState } from 'react';
import { Captions, Download, FileUp, Loader2, ShieldCheck, Trash2, X, Minus, Plus, Sparkles, AlignLeft, AlignCenter, AlignRight, Scissors, Merge } from 'lucide-react';
import type { AudioClip, Project, TextAnimation, VideoClip } from '../../types/project';
import { useEditor, useProject } from '../../stores/editorStore';
import { getMedia } from '../../services/storage';
import { isModelCached, LANGUAGES, runSpeech, SPEECH_MODEL, speechSupported } from '../../services/transcribe';
import {
  addSubtitleAt, clearSubtitles, currentSubtitleStyle, mergeSubtitleWithNext, speakerOf, splitSubtitle, withSpeaker, parseSrt, placeSubtitles, shiftSubtitles, sourceToTimeline, styleSubtitles,
  subtitleClips, SUBTITLE_PRESETS, toCues, toSrt, type Segment, type SubtitleStyle,
} from '../../engine/subtitles';
import { updateClip, clipEnd } from '../../engine/timeline';
import { speakerNames } from '../../engine/voice';
import { Slider } from '../../components/ui/Slider';
import { Dialog } from '../../components/ui/Dialog';
import { toast } from '../../components/ui/toastStore';
import { formatTime } from '../../utils/format';
import { useEngine } from '../editor/context';
import { FONTS } from '../editor/fonts';
import { SpeakersSection } from './SpeakersSection';

type SourceClip = VideoClip | AudioClip;

function audioClips(p: Project): SourceClip[] {
  const ids = new Set(p.assets.filter((a) => a.kind === 'audio' || (a.kind === 'video' && a.hasAudio)).map((a) => a.id));
  return p.tracks.flatMap((t) => t.clips).filter((c): c is SourceClip => (c.type === 'video' || c.type === 'audio') && ids.has(c.assetId)).sort((a, b) => a.start - b.start);
}

export function SubtitlesPanel() {
  const project = useProject();
  const apply = useEditor((s) => s.apply);
  const selected = useEditor((s) => s.selectedClipId);
  const engine = useEngine();
  const [cached, setCached] = useState<boolean | null>(null);
  const [lang, setLang] = useState<string>('english');
  const [sourceId, setSourceId] = useState<string>('');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState<{ label: string; value: number } | null>(null);
  const [result, setResult] = useState<{ kind: 'done' | 'failed' | 'cancelled'; text: string } | null>(null);
  const job = useRef<{ cancel: () => void } | null>(null);
  const srtInput = useRef<HTMLInputElement>(null);
  const support = useMemo(() => speechSupported(), []);
  const before = useRef<Project | null>(null);

  useEffect(() => { void isModelCached().then(setCached); }, []);
  useEffect(() => () => job.current?.cancel(), []);

  if (!project) return null;
  const sources = audioClips(project);
  const src = sources.find((c) => c.id === sourceId) ?? sources.find((c) => c.id === selected) ?? sources[0];
  const cues = subtitleClips(project);
  const style = currentSubtitleStyle(project);
  const assetName = (c: SourceClip) => project.assets.find((a) => a.id === c.assetId)?.name ?? 'Clip';

  const generate = async () => {
    if (!src) return;
    const blob = await getMedia(src.assetId);
    if (!blob) { toast.error('The media file for this clip is missing.'); return; }
    setResult(null);
    setBusy({ label: cached ? 'Loading speech model…' : 'Downloading speech model…', value: 0 });
    const clip = src;
    const found: Segment[] = [];
    const j = runSpeech(
      { type: 'transcribe', blob, from: clip.in, to: clip.out, language: lang },
      {
        onDownload: (l, t) => setBusy({ label: `Downloading speech model… ${Math.round(l / 1e6)} of ${Math.max(1, Math.round(t / 1e6))} MB`, value: t ? l / t : 0 }),
        onProgress: (stage, v) => setBusy({ label: stage === 'decode' ? `Reading audio… ${Math.round(v * 100)}%` : `Recognising speech… ${Math.round(v * 100)}%`, value: v }),
        onSegments: (s) => found.push(...s),
      },
    );
    job.current = j;
    try {
      const segs = await j.promise;
      setCached(true);
      const mapped = toCues(segs.map((s) => ({ start: sourceToTimeline(clip, s.start), end: sourceToTimeline(clip, s.end), text: s.text })));
      if (!mapped.length) { toast.error('No speech was recognised in this clip.'); setResult({ kind: 'failed', text: 'No speech was recognised in this clip. Check the language and that the clip has audible speech.' }); }
      else {
        let n = 0;
        apply((p) => { const r = placeSubtitles(p, mapped, { from: clip.start, to: clipEnd(clip) }); n = r.count; return r.project; });
        toast.success(`Added ${n} subtitle${n > 1 ? 's' : ''}. Edit the text below or on the timeline.`);
        setResult({ kind: 'done', text: `${n} subtitle${n > 1 ? 's' : ''} added to the Subtitles track.` });
      }
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') setResult({ kind: 'cancelled', text: 'Cancelled. Nothing was changed.' });
      else { const m = e instanceof Error ? e.message : 'Transcription failed.'; toast.error(m); setResult({ kind: 'failed', text: m }); }
      void isModelCached().then(setCached);
    }
    job.current = null;
    setBusy(null);
  };

  const start = () => { if (cached) void generate(); else setConsent(true); };
  /** commit=false: live slider drag (one undo step is recorded on release). */
  const setStyle = (patch: Partial<SubtitleStyle>, commit = true) => {
    if (commit) { apply((p) => styleSubtitles(p, patch)); return; }
    if (!before.current) before.current = useEditor.getState().history?.present ?? null;
    apply((p) => styleSubtitles(p, patch), false);
  };
  const endDrag = () => { if (before.current) useEditor.getState().commitFrom(before.current); before.current = null; };

  const importSrt = async (f: File) => {
    try {
      if (f.size > 2 * 1024 ** 2) throw new Error('This subtitle file is too large (max 2 MB).');
      const segs = toCues(parseSrt(await f.text()));
      const end = Math.max(...segs.map((s) => s.end));
      let n = 0;
      apply((p) => { const r = placeSubtitles(p, segs, { from: 0, to: end + 1 }); n = r.count; return r.project; });
      toast.success(`Imported ${n} subtitle${n > 1 ? 's' : ''}.`);
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not read this file.'); }
  };

  const exportSrt = () => {
    const blob = new Blob([toSrt(project)], { type: 'application/x-subrip' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${project.name.replace(/[^\w\- ]+/g, '').trim() || 'subtitles'}.srt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="panel-title text-sm font-semibold text-ink-100">Subtitles</h2>
        <p className="mt-1 flex items-center gap-1 text-xs text-ink-500"><ShieldCheck size={12} className="text-lagoon-400" /> Speech is recognised on your device. Audio is never uploaded.</p>
      </div>

      <section className="card space-y-3 p-3" aria-label="Auto subtitles">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-2 text-sm font-medium text-ink-100"><Sparkles size={15} className="text-ember-400" /> Auto-generate</span>
          <span data-testid="model-status" className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${busy ? 'bg-ember-500/15 text-ember-300' : cached ? 'bg-lagoon-500/15 text-lagoon-400' : 'bg-ink-800 text-ink-400'}`}>
            {busy ? (busy.label.startsWith('Downloading') ? 'Downloading model' : busy.label.startsWith('Loading') ? 'Loading model' : 'Transcribing') : cached === null ? 'Checking…' : cached ? 'Model ready' : 'Model not downloaded'}
          </span>
        </div>
        {!support.ok ? <p className="text-xs text-red-300">{support.reason} You can still import an .srt file below.</p> : !sources.length ? (
          <p className="text-xs text-ink-400">Add a video or audio clip with sound to the timeline first.</p>
        ) : (
          <>
            <label className="block text-xs text-ink-300">Clip
              <select aria-label="Clip to transcribe" className="field mt-1" value={src?.id ?? ''} onChange={(e) => setSourceId(e.target.value)} disabled={!!busy}>
                {sources.map((c) => <option key={c.id} value={c.id}>{assetName(c)} · {formatTime(c.start)}–{formatTime(clipEnd(c))}</option>)}
              </select>
            </label>
            <label className="block text-xs text-ink-300">Spoken language
              <select aria-label="Spoken language" className="field mt-1" value={lang} onChange={(e) => setLang(e.target.value)} disabled={!!busy}>
                {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
              </select>
            </label>
            {busy ? (
              <div className="space-y-2" role="status">
                <div className="flex items-center gap-2 text-xs text-ink-200"><Loader2 size={13} className="animate-spin" /> {busy.label}</div>
                <div className="h-1.5 overflow-hidden rounded-full bg-ink-800"><div className="h-full bg-ember-500 transition-[width]" style={{ width: `${Math.round(busy.value * 100)}%` }} /></div>
                <button className="btn-secondary w-full" onClick={() => job.current?.cancel()}><X size={13} /> Cancel</button>
              </div>
            ) : (
              <button className="btn-primary h-9 w-full text-xs" onClick={start}><Captions size={14} /> Generate subtitles</button>
            )}
            {result && !busy && (
              <p role="status" className={`rounded-md px-2.5 py-2 text-[11px] leading-relaxed ${result.kind === 'done' ? 'bg-lagoon-500/10 text-lagoon-300' : result.kind === 'failed' ? 'bg-red-500/10 text-red-300' : 'bg-ink-800 text-ink-300'}`}>{result.text}</p>
            )}
            <p className="text-[11px] leading-relaxed text-ink-500">
              {cached ? `${SPEECH_MODEL.name} is stored in this browser.` : `First use downloads ${SPEECH_MODEL.name} (about ${SPEECH_MODEL.sizeMb} MB) once.`} Roughly real-time or faster on a modern laptop; existing subtitles in this clip's time range are replaced.
            </p>
          </>
        )}
      </section>

      <SpeakersSection project={project} src={src} assetName={src ? assetName(src) : ''} />

      <section className="card space-y-3 p-3" aria-label="Subtitle style">
        <div className="text-sm font-medium text-ink-100">Style</div>
        <div className="grid grid-cols-2 gap-2">
          {Object.entries(SUBTITLE_PRESETS).map(([k, v]) => (
            <button key={k} disabled={!cues.length} onClick={() => setStyle(v.style)} aria-label={`Subtitle style ${v.label}`}
              className="rounded-lg border border-ink-700 bg-ink-950 px-2 py-2 text-xs transition hover:border-ember-500/70 disabled:opacity-40"
              style={{ fontFamily: v.style.fontFamily, fontWeight: v.style.weight, fontStyle: v.style.italic ? 'italic' : 'normal', color: v.style.color, WebkitTextStroke: v.style.outlineWidth ? '0.5px #000' : undefined }}>
              <span style={{ background: v.style.background || 'transparent', padding: '1px 4px', borderRadius: 3 }}>{v.label}</span>
            </button>
          ))}
        </div>
        <fieldset disabled={!cues.length} className="space-y-3 disabled:opacity-40">
          <select aria-label="Subtitle font" className="field" value={style.fontFamily} onChange={(e) => setStyle({ fontFamily: e.target.value })}>
            {FONTS.map((f) => <option key={f} value={f}>{f}</option>)}
          </select>
          <Slider label="Subtitle size" value={style.fontSize} min={24} max={120} step={1} unit=" px" onChange={(v) => setStyle({ fontSize: v }, false)} onCommit={endDrag} />
          <Slider label="Vertical position" value={Math.round(style.y * 100)} min={5} max={95} step={1} unit="%" onChange={(v) => setStyle({ y: v / 100 }, false)} onCommit={endDrag} />
          <div className="flex items-center justify-between text-xs text-ink-300">Alignment
            <div className="flex rounded-md border border-ink-700 p-0.5" role="group" aria-label="Subtitle alignment">
              {(['left', 'center', 'right'] as const).map((a) => (
                <button key={a} aria-pressed={style.align === a} aria-label={`Align ${a}`} onClick={() => setStyle({ align: a, x: a === 'left' ? 0.08 : a === 'right' ? 0.92 : 0.5 })}
                  className={`grid h-7 w-8 place-items-center rounded ${style.align === a ? 'bg-ink-700 text-white' : 'text-ink-400 hover:text-ink-100'}`}>
                  {a === 'left' ? <AlignLeft size={14} /> : a === 'center' ? <AlignCenter size={14} /> : <AlignRight size={14} />}
                </button>
              ))}
            </div>
          </div>
          <Slider label="Outline" value={style.outlineWidth} min={0} max={10} step={1} unit=" px" onChange={(v) => setStyle({ outlineWidth: v }, false)} onCommit={endDrag} />
          <div className="flex items-center gap-3 text-xs text-ink-300">
            <label className="flex items-center gap-2">Text <input type="color" aria-label="Subtitle colour" value={style.color} onChange={(e) => setStyle({ color: e.target.value })} className="h-7 w-9 rounded border border-ink-700 bg-transparent" /></label>
            <label className="flex items-center gap-2"><input type="checkbox" aria-label="Subtitle background box" checked={!!style.background} onChange={(e) => setStyle({ background: e.target.checked ? 'rgba(0,0,0,0.72)' : '' })} /> Box</label>
            <label className="flex items-center gap-2"><input type="checkbox" aria-label="Bold subtitles" checked={style.weight >= 600} onChange={(e) => setStyle({ weight: e.target.checked ? 700 : 400 })} /> Bold</label>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <label className="space-y-1"><span className="text-ink-400">Animation</span>
              <select aria-label="Caption animation" className="field w-full" value={style.animation ?? 'none'} onChange={(e) => setStyle({ animation: e.target.value as TextAnimation })}>
                <option value="none">None</option><option value="fade">Fade</option><option value="pop">Pop</option><option value="slide-up">Slide up</option><option value="typewriter">Typewriter</option>
              </select></label>
            <label className="space-y-1"><span className="text-ink-400">Word highlight</span>
              <select aria-label="Word highlight" className="field w-full" value={style.highlight?.mode ?? ''} onChange={(e) => setStyle({ highlight: e.target.value ? { mode: e.target.value as 'karaoke' | 'word', color: style.highlight?.color ?? '#ffd400' } : null })}>
                <option value="">Off</option><option value="karaoke">Karaoke (fill as spoken)</option><option value="word">Current word</option>
              </select></label>
          </div>
          {style.highlight && (
            <label className="flex items-center gap-2 text-xs text-ink-300">Highlight colour <input type="color" aria-label="Highlight colour" value={style.highlight.color} onChange={(e) => setStyle({ highlight: { ...style.highlight!, color: e.target.value } })} className="h-7 w-9 rounded border border-ink-700 bg-transparent" />
              <span className="text-[10px] text-ink-500">Word timing is estimated from each subtitle's length.</span></label>
          )}
        </fieldset>
      </section>

      <section className="card space-y-3 p-3" aria-label="Subtitle list">
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium text-ink-100">{cues.length ? `${cues.length} subtitle${cues.length > 1 ? 's' : ''}` : 'No subtitles yet'}</span>
          {!!cues.length && (
            <div className="flex items-center gap-1 text-[11px] text-ink-400" aria-label="Shift all subtitles">
              Sync
              <button className="rounded p-1 hover:bg-ink-800" aria-label="Shift subtitles earlier" onClick={() => apply((p) => shiftSubtitles(p, -0.1))}><Minus size={12} /></button>
              <button className="rounded p-1 hover:bg-ink-800" aria-label="Shift subtitles later" onClick={() => apply((p) => shiftSubtitles(p, 0.1))}><Plus size={12} /></button>
            </div>
          )}
        </div>
        <datalist id="speaker-names">{speakerNames(project).map((n) => <option key={n} value={n} />)}</datalist>
        <ol className="scrollbar-thin max-h-80 space-y-2 overflow-y-auto pr-1">
          {cues.map((c, i) => (
            <li key={c.id} className={`rounded-lg border p-2 ${selected === c.id ? 'border-ember-500/70 bg-ink-850' : 'border-ink-800 bg-ink-950/60'}`}>
              <div className="mb-1 flex items-center gap-1 text-[10px] tabular-nums text-ink-400">
                <button className="rounded px-1 hover:bg-ink-800 hover:text-white" onClick={() => { engine.seek(c.start + 0.01); useEditor.getState().select(c.id); }} aria-label={`Go to subtitle ${i + 1}`}>#{i + 1}</button>
                <TimeField label={`Subtitle ${i + 1} start`} value={c.start} onCommit={(v) => apply((p) => updateClip(p, c.id, { start: Math.max(0, Math.min(v, c.start + c.duration - 0.1)), duration: c.start + c.duration - Math.max(0, Math.min(v, c.start + c.duration - 0.1)) }))} />
                <span>→</span>
                <TimeField label={`Subtitle ${i + 1} end`} value={c.start + c.duration} onCommit={(v) => apply((p) => updateClip(p, c.id, { duration: Math.max(0.1, v - c.start) }))} />
                <button className="ml-auto rounded p-0.5 text-ink-500 hover:bg-ink-800 hover:text-white disabled:opacity-30" aria-label={`Split subtitle ${i + 1} at playhead`} title="Split at playhead"
                  onClick={() => { const t = engine.currentTime; if (t > c.start + 0.1 && t < c.start + c.duration - 0.1) apply((p) => splitSubtitle(p, c.id, t)); else toast.info(`Move the playhead inside subtitle ${i + 1} to split it.`); }}><Scissors size={11} /></button>
                <button className="rounded p-0.5 text-ink-500 hover:bg-ink-800 hover:text-white disabled:opacity-30" aria-label={`Merge subtitle ${i + 1} with next`} title="Merge with next" disabled={i === cues.length - 1}
                  onClick={() => apply((p) => mergeSubtitleWithNext(p, c.id))}><Merge size={11} /></button>
                <button className="rounded p-0.5 text-ink-500 hover:bg-ink-800 hover:text-red-400" aria-label={`Delete subtitle ${i + 1}`} onClick={() => apply((p) => ({ ...p, tracks: p.tracks.map((t) => ({ ...t, clips: t.clips.filter((x) => x.id !== c.id) })) }))}><Trash2 size={11} /></button>
              </div>
              <input aria-label={`Subtitle ${i + 1} speaker`} placeholder="Speaker (optional)" list="speaker-names" defaultValue={speakerOf(c.text)} key={`sp-${c.text}`} maxLength={24}
                className="mb-1 w-full rounded border border-transparent bg-transparent px-1 text-[10px] text-ink-300 outline-none hover:border-ink-700 focus:border-ember-500"
                onBlur={(e) => { const v = withSpeaker(c.text, e.target.value); if (v !== c.text) apply((p) => updateClip(p, c.id, { text: v })); }}
                onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
              <textarea aria-label={`Subtitle ${i + 1} text`} rows={Math.min(3, c.text.split('\n').length)} defaultValue={c.text} key={c.text}
                onBlur={(e) => { const v = e.target.value.trim().slice(0, 500); if (v && v !== c.text) apply((p) => updateClip(p, c.id, { text: v })); }}
                className="w-full resize-none rounded-md border border-transparent bg-transparent px-1 text-xs leading-snug text-ink-100 outline-none focus:border-ink-600" />
            </li>
          ))}
        </ol>
        <button className="btn-secondary w-full" onClick={() => {
          const t = engine.currentTime;
          let id: string | null = null;
          apply((p) => { const r = addSubtitleAt(p, t); id = r.id; return r.project; });
          if (id) useEditor.getState().select(id); else toast.info('A subtitle already covers the playhead. Move the playhead to a gap.');
        }}><Plus size={13} /> Add subtitle at playhead</button>
        <div className="grid grid-cols-2 gap-2">
          <button className="btn-secondary" onClick={() => srtInput.current?.click()}><FileUp size={13} /> Import .srt</button>
          <button className="btn-secondary" disabled={!cues.length} onClick={exportSrt}><Download size={13} /> Export .srt</button>
        </div>
        {!!cues.length && <button className="btn-secondary w-full text-red-300" onClick={() => apply(clearSubtitles)}><Trash2 size={13} /> Remove all subtitles</button>}
        <input ref={srtInput} type="file" hidden accept=".srt,.vtt,text/plain" data-testid="srt-input" onChange={(e) => { const f = e.target.files?.[0]; if (f) void importSrt(f); e.target.value = ''; }} />
      </section>

      <Dialog open={consent} onClose={() => setConsent(false)} title="Download the speech model?">
        <div className="space-y-3 text-sm text-ink-500 dark:text-ink-300">
          <p>Auto subtitles use <strong>{SPEECH_MODEL.name}</strong>, which runs entirely in your browser.</p>
          <ul className="list-disc space-y-1 pl-5 text-xs">
            <li>One-time download of about {SPEECH_MODEL.sizeMb} MB from {SPEECH_MODEL.source}, then stored in this browser.</li>
            <li>Your video and audio never leave this device.</li>
            <li>Free and open source: {SPEECH_MODEL.licence}.</li>
            <li>Needs about 500 MB of free memory while running.</li>
          </ul>
        </div>
        <div className="mt-6 flex justify-end gap-2">
          <button className="h-9 rounded-lg px-4 text-sm hover:bg-ink-100 dark:hover:bg-ink-800" onClick={() => setConsent(false)}>Not now</button>
          <button className="btn-primary h-9 px-4 text-sm" onClick={() => { setConsent(false); void generate(); }}>Download & generate</button>
        </div>
      </Dialog>
    </div>
  );
}

function TimeField({ label, value, onCommit }: { label: string; value: number; onCommit: (v: number) => void }) {
  return (
    <input aria-label={label} key={value.toFixed(2)} defaultValue={value.toFixed(2)} inputMode="decimal"
      className="w-14 rounded border border-transparent bg-transparent px-1 text-center text-[10px] text-ink-300 outline-none hover:border-ink-700 focus:border-ember-500"
      onBlur={(e) => { const v = Number(e.target.value); if (Number.isFinite(v) && Math.abs(v - value) > 0.005) onCommit(v); else e.target.value = value.toFixed(2); }}
      onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
  );
}
