import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Upload, Loader2 } from 'lucide-react';
import { ASPECT_PRESETS, type AspectPreset } from '../../types/project';
import { newProject } from '../../services/projects';
import { saveProject } from '../../services/storage';
import { ACCEPT } from '../../services/media';
import { importIntoProject } from '../../features/media/importMedia';
import { Button } from '../../components/ui/Button';
import { toast } from '../../components/ui/toastStore';
import { TEMPLATES, applyTemplate } from '../../services/templates';

export default function NewProject() {
  const [name, setName] = useState('');
  const [aspect, setAspect] = useState<AspectPreset>('9:16');
  const [fps, setFps] = useState(30);
  const [files, setFiles] = useState<File[]>([]);
  const [template, setTemplate] = useState<string>('');
  const [busy, setBusy] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const nav = useNavigate();

  const create = async () => {
    setBusy('Creating project…');
    try {
      let p = newProject(name || 'Untitled project', aspect, fps);
      const tpl = TEMPLATES.find((t) => t.id === template);
      if (tpl) p = applyTemplate(p, tpl);
      await saveProject(p);
      if (files.length) {
        const r = await importIntoProject(p, files, { addToTimeline: true, onStep: (n, i, total) => setBusy(`Importing ${i + 1}/${total}: ${n}`) });
        p = r.project;
        await saveProject(p);
        r.errors.forEach((e) => toast.error(e));
      }
      nav(`/app/editor/${p.id}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not create the project.');
      setBusy(null);
    }
  };

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">New project</h1>
      <p className="mt-1 text-ink-500 dark:text-ink-400">Choose a format. You can add media now or later in the editor.</p>

      <div className="mt-8 space-y-8">
        <div>
          <label className="label" htmlFor="np-name">Project name</label>
          <input id="np-name" className="field" placeholder="e.g. Product launch reel" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
        </div>
        <fieldset>
          <legend className="label">Start from</legend>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4" role="group" aria-label="Template">
            {[{ id: '', name: 'Blank', description: 'Empty timeline', aspect: null as null | AspectPreset }, ...TEMPLATES].map((t) => (
              <button key={t.id || 'blank'} type="button" aria-pressed={template === t.id} aria-label={`Template ${t.name}`}
                onClick={() => { setTemplate(t.id); if (t.aspect) setAspect(t.aspect); }}
                className={`rounded-lg border p-3 text-left transition ${template === t.id ? 'border-ember-500 bg-ember-500/5' : 'border-ink-200 dark:border-ink-800'}`}>
                <span className="block text-sm font-semibold">{t.name}</span>
                <span className="text-xs text-ink-500 dark:text-ink-400">{t.description}{t.aspect ? ` · ${t.aspect}` : ''}</span>
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="label">Aspect ratio</legend>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {(Object.keys(ASPECT_PRESETS) as AspectPreset[]).map((a) => (
              <button key={a} type="button" onClick={() => setAspect(a)} aria-pressed={aspect === a}
                className={`rounded-lg border p-4 text-left transition ${aspect === a ? 'border-ember-500 bg-ember-500/5' : 'border-ink-200 dark:border-ink-800'}`}>
                <span className="block font-semibold">{a}</span>
                <span className="text-xs text-ink-500 dark:text-ink-400">{ASPECT_PRESETS[a].label}</span>
              </button>
            ))}
          </div>
        </fieldset>
        <div className="max-w-xs">
          <label className="label" htmlFor="np-fps">Frame rate</label>
          <select id="np-fps" className="field" value={fps} onChange={(e) => setFps(Number(e.target.value))}>
            <option value={24}>24 fps (cinematic)</option><option value={25}>25 fps</option><option value={30}>30 fps (recommended)</option><option value={60}>60 fps (smooth, slower export)</option>
          </select>
        </div>
        <div
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); setFiles([...files, ...Array.from(e.dataTransfer.files)]); }}
          className={`rounded-lg border-2 border-dashed p-8 text-center transition ${drag ? 'border-ember-500 bg-ember-500/5' : 'border-ink-300 dark:border-ink-700'}`}
        >
          <Upload className="mx-auto mb-2 text-ink-400" />
          <p className="font-medium">Drop videos or music here</p>
          <p className="text-sm text-ink-500">MP4, MOV, WebM, MP3, WAV, M4A · up to 4 GB each · stays on your device</p>
          <Button className="mt-4" onClick={() => input.current?.click()}>Choose files</Button>
          <input ref={input} type="file" multiple accept={ACCEPT} hidden onChange={(e) => { setFiles([...files, ...Array.from(e.target.files ?? [])]); e.target.value = ''; }} />
          {files.length > 0 && (
            <ul className="mx-auto mt-4 max-w-md space-y-1 text-left text-sm">
              {files.map((f, i) => <li key={i} className="flex justify-between gap-2"><span className="truncate">{f.name}</span><button className="text-ink-400 hover:text-red-400" onClick={() => setFiles(files.filter((_, j) => j !== i))}>Remove</button></li>)}
            </ul>
          )}
        </div>
        <div className="flex justify-end">
          <Button variant="primary" size="lg" onClick={create} disabled={!!busy}>
            {busy ? <><Loader2 className="animate-spin" size={18} /> {busy}</> : 'Create & open editor'}
          </Button>
        </div>
      </div>
    </div>
  );
}
