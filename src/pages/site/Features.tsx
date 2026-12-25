import { PageHeader, Section, StatusPill } from './_shared';

const groups: { title: string; items: [string, 'available' | 'soon' | 'planned'][] }[] = [
  { title: 'Editing', items: [['Import video, audio and images (MP4, MOV, WebM, MP3, WAV, PNG, JPG, WebP)', 'available'], ['Trim, split, delete, duplicate, reorder', 'available'], ['Multi-track timeline: lock, hide, mute, solo, reorder tracks', 'available'], ['Multi-select, snapping with guide, zoom to fit', 'available'], ['Playback speed 0.25x – 4x with pitch preservation', 'available'], ['Undo / redo (100 steps)', 'available'], ['Reverse playback (reversed copy on device)', 'available']] },
  { title: 'Layers & motion', items: [['Image and sticker layers', 'available'], ['Keyframes: position, scale, rotation, opacity (linear and ease)', 'available'], ['Transitions: fade, dissolve, slide, wipe, zoom, cross dissolve', 'available'], ['Crop, rotate, flip', 'available']] },
  { title: 'Audio', items: [['Multiple audio tracks with waveforms', 'available'], ['Volume 0–200%, mute, solo, fade in / out', 'available'], ['Volume automation (keyframes)', 'available'], ['3-band EQ, rumble/hiss filter, ducking & loudness normalisation', 'available']] },
  { title: 'Text & subtitles', items: [['Text with font, weight, colour, outline, shadow, box, animations', 'available'], ['Lower thirds and text presets', 'available'], ['Automatic subtitles (on-device Whisper, one-time ~77 MB model download)', 'available'], ['Edit, restyle and re-time subtitles; SRT import and export', 'available']] },
  { title: 'Look & colour', items: [['Exposure, brightness, contrast, saturation, blur, sharpen', 'available'], ['Temperature, tint, highlights, shadows, RGB, curves, vignette', 'available'], ['.cube LUTs', 'available'], ['Filters and saved looks, copy / paste grade', 'available']] },
  { title: 'Smart tools (on your device)', items: [['Silence removal', 'available'], ['Scene-cut detection and split', 'available'], ['Background removal (on-device MODNet, ~6.6 MB)', 'available']] },
  { title: 'Export', items: [['MP4: H.264 (plus VP9 / AV1 / HEVC where the browser can encode them)', 'available'], ['720p, 1080p, 1440p and 4K where supported', 'available'], ['Frame shapes: project, 16:9, 9:16, 1:1, 4:5 (fit or fill)', 'available'], ['Frame rate, quality or bitrate, progress, cancel and export queue', 'available'], ['AAC audio where the browser supports it (otherwise Opus)', 'available']] },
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
