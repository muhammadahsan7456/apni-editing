import { Captions, Mic, Scissors, Sparkles, ScanFace, Crop, VolumeX, Film, Wand2, Eraser, Lightbulb, Brush } from 'lucide-react';
import { PageHeader, Section, StatusPill } from './_shared';

const tools = [
  [Captions, 'Automatic subtitles', 'Speech-to-text that runs on your device with the open-source Whisper Base model (one-time ~77 MB download, then offline).', 'available'],
  [Film, 'Podcast to Shorts', 'Find the strongest moments in a long recording and cut them into vertical clips.', 'planned'],
  [VolumeX, 'Silence removal', 'Detect pauses and remove them in one click (no AI model needed).', 'available'],
  [Scissors, 'Scene detection', 'Split footage automatically at cuts and scene changes.', 'available'],
  [Lightbulb, 'Clip suggestions (heuristics)', 'Suggest active segments from silence and scene analysis (local heuristics, not AI).', 'available'],
  [Wand2, 'Video summarisation', 'Turn a long video into a short recap.', 'planned'],
  [Eraser, 'Background removal', 'Remove or replace the background on your device with MODNet (one-time ~6.6 MB download).', 'available'],
  [Mic, 'Audio clean-up & loudness', 'Normalize loudness (−18 dB), 3-band EQ, ducking and basic rumble/hiss filtering.', 'available'],
  [Crop, 'Smart reframe (heuristics)', 'Follow moving subjects into 16:9, 9:16, 1:1 or 4:5 using motion/contrast tracking.', 'available'],
  [ScanFace, 'Face tracking', 'Follow faces for reframing and effects.', 'planned'],
  [Brush, 'Caption styling & karaoke', 'Word-by-word karaoke highlight, speaker labels and caption animations.', 'available'],
] as const;

export default function AiTools() {
  return (
    <>
      <PageHeader eyebrow="AI Tools" title={<>Smart tools, <span className="brand-text">on your device</span></>} intro="Smart tools run locally in your browser with open-source models, so your videos are never sent to a cloud AI." />
      <Section>
        <div className="mb-8 flex items-start gap-3 rounded-2xl border border-saffron-400/30 bg-saffron-400/5 p-5 text-sm text-ink-600 dark:text-ink-300">
          <Sparkles className="shrink-0 text-saffron-400" size={18} />
          Honest status: tools marked “Available now” work in the editor today. Everything else is in development, and nothing here shows demo or fake results.
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {tools.map(([Icon, t, d, s]) => (
            <div key={t} className="rounded-2xl border border-ink-200 bg-white p-6 dark:border-ink-800 dark:bg-ink-900">
              <div className="mb-4 flex items-center justify-between"><Icon className="text-ember-500" size={22} /><StatusPill status={s} /></div>
              <h2 className="font-semibold">{t}</h2>
              <p className="mt-2 text-sm text-ink-500 dark:text-ink-400">{d}</p>
            </div>
          ))}
        </div>
      </Section>
    </>
  );
}
