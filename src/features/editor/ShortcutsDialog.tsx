import { Dialog } from '../../components/ui/Dialog';

const GROUPS: { title: string; items: [string, string][] }[] = [
  { title: 'Playback', items: [['Space', 'Play / pause'], ['← / →', 'Previous / next frame'], ['Shift + ← / →', 'Back / forward 1 second'], ['Home / End', 'Go to start / end'], ['↑ / ↓', 'Previous / next edit point']] },
  { title: 'Editing', items: [['S', 'Split at playhead'], ['Ctrl + D', 'Duplicate selection'], ['Delete', 'Delete selection'], ['Shift + Delete', 'Ripple delete'], ['Ctrl + A', 'Select all clips'], ['Shift/Ctrl + click', 'Add clip to selection'], ['Ctrl + G', 'Group selection'], ['Ctrl + Shift + G', 'Ungroup'], ['R', 'Ripple editing on/off'], ['N', 'Snapping on/off'], ['Right-click', 'Clip or track menu'], ['Double-click track name', 'Rename track'], ['Esc', 'Clear selection']] },
  { title: 'Project', items: [['Ctrl + Z', 'Undo'], ['Ctrl + Shift + Z / Ctrl + Y', 'Redo'], ['Ctrl + S', 'Save now'], ['+ / −', 'Zoom timeline'], ['?', 'This list']] },
];

export function ShortcutsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title="Keyboard shortcuts" wide>
      <div className="grid gap-6 sm:grid-cols-3">
        {GROUPS.map((g) => (
          <div key={g.title}>
            <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-ink-400">{g.title}</h3>
            <dl className="space-y-1.5">
              {g.items.map(([k, v]) => (
                <div key={k} className="flex items-baseline justify-between gap-3 text-xs">
                  <dt className="text-ink-300">{v}</dt>
                  <dd><kbd className="kbd whitespace-nowrap">{k}</kbd></dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </div>
    </Dialog>
  );
}
