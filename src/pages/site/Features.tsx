import { PageHeader, Section, StatusPill } from './_shared';

const groups: { title: string; items: [string, 'available' | 'soon' | 'planned'][] }[] = [
  { title: 'Basic editing', items: [['Import multiple video clips (MP4, MOV, WebM)', 'available'], ['Trim, split, delete, duplicate, reorder', 'available'], ['Playback speed 0.25x – 4x', 'available'], ['Crop, rotate, flip, scale, position', 'available'], ['Undo / redo (100 steps)', 'available'], ['Multi-track timeline with zoom and snapping', 'available']] },
  { title: 'Audio', items: [['Import music and voice (MP3, WAV, M4A, OGG, FLAC)', 'available'], ['Multiple audio tracks', 'available'], ['Volume 0–200%, mute, fade in / out', 'available'], ['Waveform preview', 'available'], ['Noise reduction / audio enhancement', 'planned']] },
  { title: 'Text & captions', items: [['Text overlays with font, size, colour, background', 'available'], ['Fade, slide-up, pop and typewriter animations', 'available'], ['Text rendered into the exported video', 'available'], ['Automatic subtitles', 'soon']] },
  { title: 'Look & color', items: [['Brightness, contrast, saturation, exposure', 'available'], ['Blur', 'available'], ['Filters: Mono, Sepia, Warm, Cool, Vivid, Fade', 'available'], ['Keyframe animation', 'planned'], ['Advanced color grading (curves, LUTs)', 'planned']] },
  { title: 'Export', items: [['MP4 (H.264 + AAC) where your browser supports it', 'available'], ['720p and 1080p presets for every aspect ratio', 'available'], ['Progress, cancel and error messages', 'available'], ['4K export', 'planned']] },
  { title: 'Projects', items: [['Autosave to your browser', 'available'], ['Reopen, rename, duplicate, delete projects', 'available'], ['Cloud sync across devices', 'planned']] },
];

export default function Features() {
  return (
    <>
      <PageHeader eyebrow="Features" title="What Apni Editing can do today" intro="We label every feature honestly. If it says available, it works in the editor right now." />
      <Section>
        <div className="grid gap-5 md:grid-cols-2">
          {groups.map((g) => (
            <div key={g.title} className="rounded-2xl border border-ink-200 bg-white p-6 dark:border-ink-800 dark:bg-ink-900">
              <h2 className="mb-4 text-lg font-semibold">{g.title}</h2>
              <ul className="space-y-3">
                {g.items.map(([t, s]) => (
                  <li key={t} className="flex items-start justify-between gap-4 text-sm"><span className="text-ink-600 dark:text-ink-300">{t}</span><StatusPill status={s} /></li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </Section>
    </>
  );
}
