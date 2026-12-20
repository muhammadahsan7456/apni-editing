import { PageHeader, Section } from './_shared';

const faqs: [string, string][] = [
  ['Do I need an account?', 'No. Open the editor and start. Accounts will be optional when cloud sync arrives.'],
  ['Where are my projects saved?', 'In your browser\'s local storage (IndexedDB) on this computer. Clearing site data or using a private window will remove them, so export finished videos and keep your original media files.'],
  ['Are my videos uploaded?', 'No. Import, preview, editing and export all happen on your device. Nothing is sent to our servers.'],
  ['Which browsers work best?', 'The latest Google Chrome or Microsoft Edge on Windows, macOS or Linux. Firefox works for editing; export depends on its WebCodecs support. Safari support is limited for now.'],
  ['Which file types can I import?', 'Video: MP4, MOV, WebM (H.264, VP8/VP9, AV1, and HEVC if your browser decodes it). Audio: MP3, WAV, M4A/AAC, OGG, FLAC. Max 4 GB per file.'],
  ['What does export produce?', 'An MP4 file at 720p or 1080p, using H.264 video and AAC audio when your browser supports them. The exact codecs are shown after export.'],
  ['Why is export slower than real time?', 'Export decodes every frame, applies your edits and re-encodes. Speed depends on your computer. Keep the tab open until it finishes.'],
  ['Keyboard shortcuts', 'Space play/pause · S split at playhead · Delete remove clip · Ctrl+D duplicate · Ctrl+Z undo · Ctrl+Shift+Z or Ctrl+Y redo · ←/→ move 1 frame (Shift: 1 second) · +/- zoom timeline.'],
];

export default function Help() {
  return (
    <>
      <PageHeader eyebrow="Help & FAQ" title="Answers to common questions" />
      <Section>
        <div className="mx-auto max-w-3xl divide-y divide-ink-200 rounded-2xl border border-ink-200 bg-white dark:divide-ink-800 dark:border-ink-800 dark:bg-ink-900">
          {faqs.map(([q, a]) => (
            <details key={q} className="group p-5">
              <summary className="flex cursor-pointer list-none items-center justify-between font-medium">{q}<span className="text-ember-500 transition group-open:rotate-45">+</span></summary>
              <p className="mt-3 text-sm leading-relaxed text-ink-500 dark:text-ink-300">{a}</p>
            </details>
          ))}
        </div>
      </Section>
    </>
  );
}
