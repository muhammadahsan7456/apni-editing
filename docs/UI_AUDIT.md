# UI/UX audit — baseline v1.0.0-rc.1 (293ccb1), 2026-12-23

Method: production build served locally, Playwright Chromium screenshots and overflow scans of the dashboard, editor (with a video + music on the timeline) and export dialog at 320×568, 375×812, 430×932, 768×1024, 1024×768, 1366×768, 1440×900 and 1920×1080.

## Screens and components inventory
- App shell (`layouts/AppLayout.tsx`): left sidebar on desktop, icon row on mobile. Pages: Dashboard, Projects, New project, Settings, Editor.
- Editor (`pages/app/Editor.tsx`): TopBar, LeftPanel (rail + Media, Audio, Text, Subtitles, Stickers, Filters, Effects, Smart), Preview, Inspector (tabs Edit / Color / Animate / Audio / Style), Timeline, ExportDialog, ShortcutsDialog.
- Shared UI (`components/ui`): Button/LinkButton, Dialog/ConfirmDialog, Slider, Tabs, Toast, Logo, ComingSoon.
- Public site (`layouts/SiteLayout.tsx`, `pages/site/*`).

## Findings
| # | Area | Problem | Severity |
|---|---|---|---|
| 1 | Editor ≤430 px | The preview row collapses to **0 px**: the tools panel (fixed 256 px) and timeline (34 vh, min 190 px) take the whole height, so the video is not visible at all on phones. | Blocker |
| 2 | Editor mobile | Timeline toolbar does not fit (zoom controls cut off); the tool rail labels overlap the timeline; project name truncated to 1–3 letters. | High |
| 3 | Export dialog mobile | Dialog taller than the viewport: title and close button scroll out of view; no sheet layout. | High |
| 4 | Editor 1024 px | Three fixed columns (340 + 300) leave a small preview; timecode wraps on two lines; inspector cramped. Tablet is treated like desktop. | Medium |
| 5 | Visual language | Orange→yellow gradient with glow on every primary button, rounded-2xl cards, blue-tinted greys: reads as a generic SaaS template rather than an editing tool. | Medium |
| 6 | Dashboard | Large dashed drop zone + quick-start cards dominate; project actions (rename, duplicate, back up, delete) only exist on the Projects page; no menu on cards. | Medium |
| 7 | Timeline | No context menu; timeline height fixed (34 vh), not resizable; clip labels low contrast on bright thumbnails. | Medium |
| 8 | Sliders | Values can only be dragged (no numeric entry); double-click reset is undiscoverable. | Medium |
| 9 | Tokens | Colours are raw palette classes everywhere (`ink-*`, `ember-*`); no semantic tokens for panel / line / selection; z-index ad hoc. | Low |
| 10 | Overflow scan | No document-level horizontal overflow at any tested width (good baseline). | — |

## Redesign plan (implemented in milestones)
1. Design system: neutral professional greys, semantic tokens (app, panel, raised, line, text, muted, accent, selection, track colours, z-layers), solid accent buttons without glow, 6 px radius, numeric slider fields, menu component.
2. Dashboard: compact app header, "New project" + format presets row, recent projects grid with real metadata and a per-card menu (Open, Rename, Duplicate, Back up, Delete), backup import.
3. Desktop editor: compact top bar, panel headers, preview monitor header (resolution · fps · timecode), resizable timeline, clip context menu, clearer selection and labels.
4. Tablet (768–1279): rail + slide-over tool panel and inspector drawer so the preview keeps the space.
5. Mobile (<768): compact top bar, preview always visible (aspect-correct), transport, compact timeline with narrow headers, bottom tool bar opening bottom sheets for tools and properties, full-height sheets for dialogs.
6. Responsive Playwright suite asserting no overflow, visible preview and reachable controls at all eight viewports.
