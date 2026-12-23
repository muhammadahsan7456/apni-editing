import { Film, Music2, Type, Palette, Wand2, Sparkles, Sticker as StickerIcon, Captions } from 'lucide-react';
import type { ToolTab } from '../../stores/workspaceStore';

export const TOOL_TABS: { id: ToolTab; label: string; icon: typeof Film }[] = [
  { id: 'media', label: 'Media', icon: Film },
  { id: 'audio', label: 'Audio', icon: Music2 },
  { id: 'text', label: 'Text', icon: Type },
  { id: 'captions', label: 'Subtitles', icon: Captions },
  { id: 'stickers', label: 'Stickers', icon: StickerIcon },
  { id: 'filters', label: 'Filters', icon: Palette },
  { id: 'effects', label: 'Effects', icon: Wand2 },
  { id: 'smart', label: 'Smart', icon: Sparkles },
];

