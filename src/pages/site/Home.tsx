import { ArrowRight, Scissors, Type, Music2, SlidersHorizontal, Download, ShieldCheck, Cpu, Smartphone } from 'lucide-react';
import { LinkButton } from '../../components/ui/Button';

export default function Home() {
  return (
    <>
      <section className="relative overflow-hidden">
        <div className="pointer-events-none absolute inset-0 -z-10">
          <div className="absolute -top-40 left-1/2 h-[520px] w-[900px] -translate-x-1/2 rounded-full bg-ember-500/20 blur-[120px]" />
          <div className="absolute top-40 right-0 h-72 w-72 rounded-full bg-lagoon-500/10 blur-[100px]" />
        </div>
        <div className="mx-auto max-w-6xl px-5 pb-16 pt-20 text-center md:pt-28">
          <p className="animate-rise mx-auto mb-5 inline-flex items-center gap-2 rounded-full border border-ink-200 px-3 py-1 text-xs text-ink-500 dark:border-ink-700 dark:text-ink-300">
            <span className="h-1.5 w-1.5 rounded-full bg-lagoon-400" /> Free while in early access · No sign-up needed
          </p>
          <h1 className="animate-rise font-display text-4xl font-bold leading-[1.05] tracking-tight sm:text-6xl md:text-7xl">
            Edit videos <span className="brand-text">your way</span>,<br className="hidden sm:block" /> right in your browser.
          </h1>
          <p className="animate-rise mx-auto mt-6 max-w-2xl text-lg text-ink-500 dark:text-ink-300">
            Trim, split, add text, music and color, then export a real MP4. Apni Editing processes everything on your own device, so your footage never leaves your computer.
          </p>
          <div className="animate-rise mt-9 flex flex-col justify-center gap-3 sm:flex-row">
            <LinkButton to="/app/new" variant="primary" size="lg">Start a new project <ArrowRight size={18} /></LinkButton>
            <LinkButton to="/features" size="lg">See what it can do</LinkButton>
          </div>
        </div>
        <EditorIllustration />
      </section>

      <section className="mx-auto max-w-6xl px-5 py-20">
        <h2 className="font-display text-3xl font-bold tracking-tight md:text-4xl">Everything a short-form creator needs</h2>
        <p className="mt-3 max-w-2xl text-ink-500 dark:text-ink-300">Built for Reels, TikTok, Shorts and YouTube. Pick an aspect ratio, drop in clips, and go.</p>
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[
            [Scissors, 'Cut with precision', 'Trim, split, reorder, duplicate and change speed from 0.25x to 4x on a real multi-track timeline.'],
            [Type, 'Text that moves', 'Titles and captions with fade, slide, pop and typewriter animations, baked into your export.'],
            [Music2, 'Music and voice', 'Background music, multiple audio tracks, volume up to 200% and smooth fade in/out.'],
            [SlidersHorizontal, 'Color and look', 'Brightness, contrast, saturation, exposure, blur and one-tap looks like Warm, Mono and Vivid.'],
            [Download, 'Real MP4 export', '720p and 1080p H.264 MP4 rendered on your device with a progress bar and cancel button.'],
            [ShieldCheck, 'Private by design', 'No upload, no account required. Projects autosave locally in your browser.'],
          ].map(([Icon, t, d]) => {
            const I = Icon as typeof Scissors;
            return (
              <div key={t as string} className="group rounded-2xl border border-ink-200 bg-white p-6 transition hover:-translate-y-0.5 hover:border-ember-500/50 dark:border-ink-800 dark:bg-ink-900">
                <I className="mb-4 text-ember-500" size={22} />
                <h3 className="font-semibold">{t as string}</h3>
                <p className="mt-2 text-sm text-ink-500 dark:text-ink-400">{d as string}</p>
              </div>
            );
          })}
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5">
        <div className="grid gap-6 rounded-3xl border border-ink-200 bg-white p-8 md:grid-cols-3 md:p-12 dark:border-ink-800 dark:bg-ink-900">
          <div className="md:col-span-1">
            <h2 className="font-display text-2xl font-bold">How it works</h2>
            <p className="mt-2 text-sm text-ink-500 dark:text-ink-400">Three steps, no installs.</p>
          </div>
          {[
            ['1', 'Import', 'Drag your videos and music in. Files are checked and stored only in your browser.'],
            ['2', 'Edit', 'Arrange clips on the timeline, add text, adjust color and audio. Undo anything.'],
          ].map(([n, t, d]) => <Step key={n} n={n} t={t} d={d} />)}
          <div className="md:col-start-2"><Step n="3" t="Export" d="Render an MP4 (720p to 4K where supported, any frame shape) and download it straight to your device." /></div>
          <div className="flex items-center gap-3 rounded-2xl bg-ink-50 p-4 text-sm text-ink-500 dark:bg-ink-850 dark:text-ink-300"><Cpu size={18} className="shrink-0 text-lagoon-400" /> Uses your computer's hardware video encoder (WebCodecs) for fast exports.</div>
        </div>
      </section>

      <section className="mx-auto mt-20 max-w-6xl px-5">
        <div className="relative overflow-hidden rounded-3xl bg-ink-900 p-10 text-center text-white md:p-16">
          <div className="absolute inset-0 grain opacity-60" />
          <div className="relative">
            <Smartphone className="mx-auto mb-4 text-saffron-400" />
            <h2 className="font-display text-3xl font-bold md:text-4xl">Your next video starts here.</h2>
            <p className="mx-auto mt-3 max-w-xl text-ink-300">Works best in the latest Chrome or Edge on a laptop or desktop. A mobile app is on our roadmap.</p>
            <LinkButton to="/app/new" variant="primary" size="lg" className="mt-8">Open the editor <ArrowRight size={18} /></LinkButton>
          </div>
        </div>
      </section>
    </>
  );
}

function Step({ n, t, d }: { n: string; t: string; d: string }) {
  return (
    <div>
      <span className="brand-gradient inline-flex h-8 w-8 items-center justify-center rounded-full text-sm font-bold text-ink-950">{n}</span>
      <h3 className="mt-3 font-semibold">{t}</h3>
      <p className="mt-1 text-sm text-ink-500 dark:text-ink-400">{d}</p>
    </div>
  );
}

/** Decorative, code-drawn picture of the editor (no stock imagery). */
function EditorIllustration() {
  const clips = [
    { l: 2, w: 28, c: 'bg-violet-clip' }, { l: 31, w: 22, c: 'bg-violet-clip/80' }, { l: 54, w: 34, c: 'bg-violet-clip' },
  ];
  return (
    <div className="mx-auto max-w-5xl px-5">
      <div className="animate-rise rounded-2xl border border-ink-700 bg-ink-900 p-3 shadow-[0_40px_120px_-40px_rgba(255,107,61,0.45)]">
        <div className="flex items-center gap-1.5 px-2 pb-3">
          <span className="h-2.5 w-2.5 rounded-full bg-ink-600" /><span className="h-2.5 w-2.5 rounded-full bg-ink-600" /><span className="h-2.5 w-2.5 rounded-full bg-ink-600" />
          <span className="ml-3 text-xs text-ink-400">Eid vlog · 9:16</span>
        </div>
        <div className="grid grid-cols-12 gap-3">
          <div className="col-span-3 hidden space-y-2 rounded-xl bg-ink-850 p-3 sm:block">
            {[0, 1, 2, 3].map((i) => <div key={i} className="aspect-video rounded-md bg-gradient-to-br from-ink-700 to-ink-800" />)}
          </div>
          <div className="col-span-12 flex items-center justify-center rounded-xl bg-ink-950 py-6 sm:col-span-6">
            <div className="relative aspect-[9/16] h-56 overflow-hidden rounded-lg bg-gradient-to-b from-ember-500/70 via-saffron-400/40 to-lagoon-500/50">
              <span className="absolute bottom-8 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-black/50 px-2 py-1 text-xs font-bold text-white">Chand raat ✨</span>
            </div>
          </div>
          <div className="col-span-3 hidden space-y-3 rounded-xl bg-ink-850 p-3 sm:block">
            {['Brightness', 'Contrast', 'Saturation', 'Volume'].map((l, i) => (
              <div key={l}><div className="mb-1 text-[10px] text-ink-400">{l}</div><div className="h-1 rounded bg-ink-700"><div className="h-1 rounded brand-gradient" style={{ width: `${40 + i * 12}%` }} /></div></div>
            ))}
          </div>
        </div>
        <div className="relative mt-3 space-y-1.5 rounded-xl bg-ink-850 p-3">
          <div className="absolute bottom-2 top-2 w-0.5 bg-ember-500" style={{ left: '46%' }} />
          <div className="relative h-5"><div className="absolute h-5 rounded bg-saffron-400/80" style={{ left: '35%', width: '18%' }} /></div>
          <div className="relative h-9">{clips.map((c, i) => <div key={i} className={`absolute h-9 rounded ${c.c}`} style={{ left: `${c.l}%`, width: `${c.w}%` }} />)}</div>
          <div className="relative h-6"><div className="absolute h-6 rounded bg-lagoon-500/70" style={{ left: '2%', width: '86%' }} /></div>
        </div>
      </div>
    </div>
  );
}
