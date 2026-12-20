/**
 * Built-in stickers: original vector artwork drawn for Apni Editing (no third-party assets).
 * Rendered to transparent PNGs on demand and stored like any imported image.
 */
export interface Sticker { id: string; name: string; svg: string }

const wrap = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">${body}</svg>`;

export const STICKERS: Sticker[] = [
  { id: 'star', name: 'Star', svg: wrap('<path d="M100 14l25 55 60 6-45 40 13 59-53-31-53 31 13-59-45-40 60-6z" fill="#ffb547" stroke="#0c0e14" stroke-width="8" stroke-linejoin="round"/>') },
  { id: 'heart', name: 'Heart', svg: wrap('<path d="M100 172S22 124 22 70c0-26 20-44 43-44 16 0 28 9 35 21 7-12 19-21 35-21 23 0 43 18 43 44 0 54-78 102-78 102z" fill="#ff5470" stroke="#0c0e14" stroke-width="8" stroke-linejoin="round"/>') },
  { id: 'arrow', name: 'Arrow', svg: wrap('<path d="M20 86h104V40l62 60-62 60v-46H20z" fill="#ff6b3d" stroke="#0c0e14" stroke-width="8" stroke-linejoin="round"/>') },
  { id: 'bubble', name: 'Speech bubble', svg: wrap('<path d="M30 34h140a16 16 0 0 1 16 16v76a16 16 0 0 1-16 16H90l-40 34v-34H30a16 16 0 0 1-16-16V50a16 16 0 0 1 16-16z" fill="#fff" stroke="#0c0e14" stroke-width="8" stroke-linejoin="round"/>') },
  { id: 'new', name: 'NEW badge', svg: wrap('<path d="M100 8l20 22 29-7 6 29 28 10-12 27 16 25-26 14 1 30-30-1-14 26-25-16-27 12-10-28-29-6 7-29-22-20 22-20-7-29 29-6 10-28 27 12z" fill="#2dd4bf" stroke="#0c0e14" stroke-width="7" stroke-linejoin="round"/><text x="100" y="116" font-family="Arial Black, Arial, sans-serif" font-size="46" font-weight="900" text-anchor="middle" fill="#0c0e14">NEW</text>') },
  { id: 'ring', name: 'Highlight circle', svg: wrap('<ellipse cx="100" cy="100" rx="84" ry="70" fill="none" stroke="#ff3d3d" stroke-width="12" stroke-dasharray="420 40" transform="rotate(-12 100 100)"/>') },
  { id: 'sparkle', name: 'Sparkle', svg: wrap('<path d="M100 10c8 50 40 82 90 90-50 8-82 40-90 90-8-50-40-82-90-90 50-8 82-40 90-90z" fill="#ffe14d" stroke="#0c0e14" stroke-width="7" stroke-linejoin="round"/>') },
  { id: 'check', name: 'Check', svg: wrap('<circle cx="100" cy="100" r="84" fill="#22c55e" stroke="#0c0e14" stroke-width="8"/><path d="M58 102l28 28 58-62" fill="none" stroke="#fff" stroke-width="20" stroke-linecap="round" stroke-linejoin="round"/>') },
  { id: 'subscribe', name: 'Subscribe button', svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 100"><rect x="6" y="6" width="308" height="88" rx="44" fill="#ff3d3d" stroke="#0c0e14" stroke-width="8"/><text x="160" y="63" font-family="Arial, sans-serif" font-size="34" font-weight="700" text-anchor="middle" fill="#fff">SUBSCRIBE</text></svg>` },
];

export const stickerDataUrl = (s: Sticker) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(s.svg)}`;

/** Rasterise a sticker to a transparent PNG File (max side 640 px). */
export async function stickerToPng(s: Sticker): Promise<File> {
  const img = new Image();
  img.src = stickerDataUrl(s);
  await img.decode();
  const vb = s.svg.match(/viewBox="0 0 (\d+) (\d+)"/);
  const w0 = vb ? Number(vb[1]) : 200, h0 = vb ? Number(vb[2]) : 200;
  const k = 640 / Math.max(w0, h0);
  const c = document.createElement('canvas');
  c.width = Math.round(w0 * k); c.height = Math.round(h0 * k);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/png'));
  if (!blob) throw new Error('Could not create the sticker image.');
  return new File([blob], `sticker-${s.id}.png`, { type: 'image/png' });
}
