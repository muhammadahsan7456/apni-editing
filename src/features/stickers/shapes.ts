/**
 * Basic graphics: shapes drawn to a PNG (transparent background) and added as image clips, so they
 * position, resize, rotate, animate, keyframe and export like any other overlay.
 */
export type ShapeKind = 'rectangle' | 'rounded' | 'circle' | 'frame' | 'line' | 'arrow';

export const SHAPES: { kind: ShapeKind; name: string }[] = [
  { kind: 'rectangle', name: 'Rectangle' }, { kind: 'rounded', name: 'Rounded box' }, { kind: 'circle', name: 'Circle' },
  { kind: 'frame', name: 'Frame' }, { kind: 'line', name: 'Line' }, { kind: 'arrow', name: 'Arrow' },
];

const SIZE: Record<ShapeKind, [number, number]> = {
  rectangle: [800, 450], rounded: [800, 450], circle: [600, 600], frame: [800, 450], line: [900, 60], arrow: [800, 240],
};

/** Draw a shape on a 2D context of size w×h. */
export function drawShape(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, kind: ShapeKind, color: string, w: number, h: number) {
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const r = Math.min(w, h) * 0.12;
  switch (kind) {
    case 'rectangle': ctx.fillRect(0, 0, w, h); break;
    case 'rounded': ctx.beginPath(); ctx.roundRect(0, 0, w, h, r); ctx.fill(); break;
    case 'circle': ctx.beginPath(); ctx.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2); ctx.fill(); break;
    case 'frame': ctx.lineWidth = Math.min(w, h) * 0.06; ctx.strokeRect(ctx.lineWidth / 2, ctx.lineWidth / 2, w - ctx.lineWidth, h - ctx.lineWidth); break;
    case 'line': ctx.lineWidth = h * 0.5; ctx.beginPath(); ctx.moveTo(h / 2, h / 2); ctx.lineTo(w - h / 2, h / 2); ctx.stroke(); break;
    case 'arrow': {
      const t = h * 0.22, head = h * 0.95;
      ctx.lineWidth = t;
      ctx.beginPath(); ctx.moveTo(t, h / 2); ctx.lineTo(w - head * 0.8, h / 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(w - 2, h / 2); ctx.lineTo(w - head, h / 2 - head / 2 + t / 2); ctx.lineTo(w - head, h / 2 + head / 2 - t / 2); ctx.closePath(); ctx.fill();
      break;
    }
  }
}

export async function shapeToPng(kind: ShapeKind, color: string): Promise<File> {
  const [w, h] = SIZE[kind];
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  drawShape(c.getContext('2d')!, kind, color, w, h);
  const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Could not draw the shape.'))), 'image/png'));
  return new File([blob], `${kind}.png`, { type: 'image/png' });
}
