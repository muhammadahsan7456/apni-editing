/**
 * GPU colour-grading pass (WebGL2): white balance, tint, RGB gains, shadows/highlights,
 * tone curves, 3D LUT and vignette. Used by both the preview (main thread) and the
 * exporter (worker) through OffscreenCanvas, so the result is identical.
 * When WebGL2 is unavailable, the same maths runs on the CPU (slower, same result).
 */
import type { Adjustments, ChromaKey, CurvePoints, Curves } from '../types/project';
import { CHROMA_GLSL, chromaActive, chromaParams, chromaPixel } from './chroma';

export interface LutData { size: number; data: Uint8Array } // RGB, r fastest

const VS = `#version 300 es
in vec2 a_pos; out vec2 v_uv;
void main() { v_uv = vec2((a_pos.x + 1.0) * 0.5, 1.0 - (a_pos.y + 1.0) * 0.5); gl_Position = vec4(a_pos, 0.0, 1.0); }`;

const FS = `#version 300 es
precision highp float; precision highp sampler3D;
in vec2 v_uv; out vec4 o;
uniform sampler2D u_src; uniform sampler2D u_curves; uniform sampler3D u_lut;
uniform vec4 u_crop; uniform float u_temp, u_tint, u_hi, u_sh, u_lutAmt, u_lutSize, u_vig, u_sharp; uniform vec3 u_gain; uniform vec2 u_texel;
uniform vec3 u_lvl; uniform vec3 u_whS, u_whM, u_whH; uniform float u_hslH[6], u_hslS[6], u_hslL[6]; uniform float u_hslOn;
${CHROMA_GLSL}
vec3 rgb2hsv(vec3 c) {
  float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b)), d = mx - mn;
  float h = 0.0;
  if (d > 1e-5) { if (mx == c.r) h = mod((c.g - c.b) / d, 6.0); else if (mx == c.g) h = (c.b - c.r) / d + 2.0; else h = (c.r - c.g) / d + 4.0; }
  return vec3(h, mx > 1e-5 ? d / mx : 0.0, mx);
}
vec3 hsv2rgb(vec3 v) {
  float h = mod(v.x, 6.0), cc = v.z * v.y, x = cc * (1.0 - abs(mod(h, 2.0) - 1.0)), m = v.z - cc;
  vec3 r = h < 1.0 ? vec3(cc, x, 0) : h < 2.0 ? vec3(x, cc, 0) : h < 3.0 ? vec3(0, cc, x) : h < 4.0 ? vec3(0, x, cc) : h < 5.0 ? vec3(x, 0, cc) : vec3(cc, 0, x);
  return r + m;
}
vec3 proGrade(vec3 c) {
  // levels: black point u_lvl.x, white point u_lvl.y; vibrance u_lvl.z
  c = clamp((c - u_lvl.x) / max(1e-3, u_lvl.y - u_lvl.x), 0.0, 1.0);
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c += (1.0 - l) * (1.0 - l) * u_whS + 4.0 * l * (1.0 - l) * u_whM + l * l * u_whH;
  c = clamp(c, 0.0, 1.0);
  if (u_lvl.z != 0.0) {
    float sat = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
    float lv = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = clamp(lv + (c - lv) * (1.0 + u_lvl.z * (1.0 - sat)), 0.0, 1.0);
  }
  if (u_hslOn > 0.5) {
    vec3 v = rgb2hsv(c);
    float dh = 0.0, ds = 0.0, dl = 0.0;
    for (int i = 0; i < 6; i++) {
      float dist = abs(v.x - float(i)); dist = min(dist, 6.0 - dist);
      float w = max(0.0, 1.0 - dist);
      dh += w * u_hslH[i]; ds += w * u_hslS[i]; dl += w * u_hslL[i];
    }
    float k = clamp(v.y * 2.0, 0.0, 1.0); // greys are left alone
    v.x += dh * k; v.y = clamp(v.y * (1.0 + ds * k), 0.0, 1.0); v.z = clamp(v.z * (1.0 + dl * k * 0.6), 0.0, 1.0);
    c = hsv2rgb(v);
  }
  return c;
}
void main() {
  vec2 uv = u_crop.xy + v_uv * u_crop.zw;
  vec4 s = texture(u_src, uv);
  vec3 c = s.rgb;
  float ka = chromaKey(c);
  if (u_sharp > 0.0) {
    vec3 nb = texture(u_src, uv + vec2(u_texel.x, 0.0)).rgb + texture(u_src, uv - vec2(u_texel.x, 0.0)).rgb
            + texture(u_src, uv + vec2(0.0, u_texel.y)).rgb + texture(u_src, uv - vec2(0.0, u_texel.y)).rgb;
    c = clamp(c + u_sharp * (4.0 * c - nb), 0.0, 1.0);
  }
  c *= vec3(1.0 + 0.18 * u_temp, 1.0 - 0.12 * u_tint, 1.0 - 0.18 * u_temp);
  c *= 1.0 + u_gain * 0.5;
  float l = dot(clamp(c, 0.0, 1.0), vec3(0.2126, 0.7152, 0.0722));
  c += u_sh * 0.3 * (1.0 - l) * (1.0 - l);
  c += u_hi * 0.3 * l * l;
  c = clamp(c, 0.0, 1.0);
  c = proGrade(c);
  c = vec3(texture(u_curves, vec2(c.r, 0.5)).r, texture(u_curves, vec2(c.g, 0.5)).g, texture(u_curves, vec2(c.b, 0.5)).b);
  if (u_lutAmt > 0.0) {
    vec3 lc = c * ((u_lutSize - 1.0) / u_lutSize) + 0.5 / u_lutSize;
    c = mix(c, texture(u_lut, lc).rgb, u_lutAmt);
  }
  if (u_vig > 0.0) { float d = distance(v_uv, vec2(0.5)); c *= 1.0 - u_vig * smoothstep(0.25, 0.75, d); }
  o = vec4(c, s.a * ka);
}`;

const isIdentity = (p: CurvePoints) => Math.abs(p[0] - 0.25) < 1e-3 && Math.abs(p[1] - 0.5) < 1e-3 && Math.abs(p[2] - 0.75) < 1e-3;

export function curvesAreIdentity(c: Curves | undefined): boolean {
  return !c || (isIdentity(c.master) && isIdentity(c.r) && isIdentity(c.g) && isIdentity(c.b));
}

export interface ProParams {
  bp: number; wp: number; vib: number;
  wheels: [number, number, number][];
  hslH: number[]; hslS: number[]; hslL: number[]; hslOn: boolean;
  active: boolean;
}

/** Hue (degrees) to a zero-mean RGB direction, scaled by amount. */
function wheelOffset([hue, amt]: [number, number]): [number, number, number] {
  if (!amt) return [0, 0, 0];
  const h = (((hue % 360) + 360) % 360) / 60;
  const x = 1 - Math.abs((h % 2) - 1);
  const rgb: [number, number, number] = h < 1 ? [1, x, 0] : h < 2 ? [x, 1, 0] : h < 3 ? [0, 1, x] : h < 4 ? [0, x, 1] : h < 5 ? [x, 0, 1] : [1, 0, x];
  const m = (rgb[0] + rgb[1] + rgb[2]) / 3;
  const k = (amt / 100) * 0.25;
  return [(rgb[0] - m) * k, (rgb[1] - m) * k, (rgb[2] - m) * k];
}

/** The colour-workspace controls (whites/blacks, vibrance, wheels, HSL) as shader-ready numbers. */
export function proParams(a: Adjustments): ProParams {
  const hsl = a.hsl ?? { h: [0, 0, 0, 0, 0, 0], s: [0, 0, 0, 0, 0, 0], l: [0, 0, 0, 0, 0, 0] };
  const w = a.wheels ?? { shadows: [0, 0], midtones: [0, 0], highlights: [0, 0] };
  const bp = -0.15 * ((a.blacks ?? 0) / 100), wp = 1 - 0.15 * ((a.whites ?? 0) / 100), vib = (a.vibrance ?? 0) / 100;
  const hslH = hsl.h.map((v) => v / 60), hslS = hsl.s.map((v) => v / 100), hslL = hsl.l.map((v) => v / 100);
  const hslOn = [...hslH, ...hslS, ...hslL].some((v) => v !== 0);
  const wheels = [wheelOffset(w.shadows), wheelOffset(w.midtones), wheelOffset(w.highlights)];
  const active = bp !== 0 || wp !== 1 || vib !== 0 || hslOn || wheels.some((o) => o.some((v) => v !== 0));
  return { bp, wp, vib, wheels, hslH, hslS, hslL, hslOn, active };
}

/** CPU twin of the shader's proGrade() (in place, 0..1 RGB). */
export function proGradePixel(c: [number, number, number], p: ProParams) {
  const cl = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const span = Math.max(1e-3, p.wp - p.bp);
  let r = cl((c[0] - p.bp) / span), g = cl((c[1] - p.bp) / span), b = cl((c[2] - p.bp) / span);
  let l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const ws = (1 - l) * (1 - l), wm = 4 * l * (1 - l), wh = l * l;
  r = cl(r + ws * p.wheels[0][0] + wm * p.wheels[1][0] + wh * p.wheels[2][0]);
  g = cl(g + ws * p.wheels[0][1] + wm * p.wheels[1][1] + wh * p.wheels[2][1]);
  b = cl(b + ws * p.wheels[0][2] + wm * p.wheels[1][2] + wh * p.wheels[2][2]);
  if (p.vib !== 0) {
    const sat = Math.max(r, g, b) - Math.min(r, g, b);
    l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const f = 1 + p.vib * (1 - sat);
    r = cl(l + (r - l) * f); g = cl(l + (g - l) * f); b = cl(l + (b - l) * f);
  }
  if (p.hslOn) {
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    let h = 0;
    if (d > 1e-5) h = mx === r ? ((((g - b) / d) % 6) + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    let s = mx > 1e-5 ? d / mx : 0, v = mx;
    let dh = 0, ds = 0, dl = 0;
    for (let i = 0; i < 6; i++) {
      let dist = Math.abs(h - i); dist = Math.min(dist, 6 - dist);
      const w = Math.max(0, 1 - dist);
      dh += w * p.hslH[i]; ds += w * p.hslS[i]; dl += w * p.hslL[i];
    }
    const k = cl(s * 2);
    h = (((h + dh * k) % 6) + 6) % 6; s = cl(s * (1 + ds * k)); v = cl(v * (1 + dl * k * 0.6));
    const cc = v * s, x = cc * (1 - Math.abs((h % 2) - 1)), m = v - cc;
    const [rr, gg, bb] = h < 1 ? [cc, x, 0] : h < 2 ? [x, cc, 0] : h < 3 ? [0, cc, x] : h < 4 ? [0, x, cc] : h < 5 ? [x, 0, cc] : [cc, 0, x];
    r = rr + m; g = gg + m; b = bb + m;
  }
  c[0] = r; c[1] = g; c[2] = b;
}

/** Does this clip need the GPU pass at all? (Keeps clips without grading on the cheap 2D path.) */
export function needsGrading(a: Adjustments): boolean {
  return !!(a.temperature || a.tint || a.highlights || a.shadows || a.red || a.green || a.blue || a.vignette || a.sharpen
    || (a.lutAssetId && a.lutIntensity > 0) || !curvesAreIdentity(a.curves) || proParams(a).active);
}

/** Monotone cubic (Fritsch–Carlson) through (0,0),(.25,a),(.5,b),(.75,c),(1,1) sampled to 256 values. */
export function curveTable(p: CurvePoints): Float32Array {
  const xs = [0, 0.25, 0.5, 0.75, 1];
  const ys = [0, p[0], p[1], p[2], 1];
  const n = xs.length;
  const d: number[] = [], m: number[] = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], h = a * a + b * b;
    if (h > 9) { const t = 3 / Math.sqrt(h); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
  }
  const out = new Float32Array(256);
  for (let k = 0; k < 256; k++) {
    const x = k / 255;
    let i = Math.min(n - 2, Math.floor(x / 0.25));
    const hgt = xs[i + 1] - xs[i], t = (x - xs[i]) / hgt;
    const t2 = t * t, t3 = t2 * t;
    const y = (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * hgt * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * hgt * m[i + 1];
    out[k] = Math.min(1, Math.max(0, y));
    i = 0;
  }
  return out;
}

/** Combined per-channel table: channel curve followed by the master curve. */
export function curvesTexture(c: Curves): Uint8Array {
  const m = curveTable(c.master), r = curveTable(c.r), g = curveTable(c.g), b = curveTable(c.b);
  const look = (t: Float32Array, v: number) => t[Math.round(Math.min(1, Math.max(0, v)) * 255)];
  const px = new Uint8Array(256 * 4);
  for (let i = 0; i < 256; i++) {
    px[i * 4] = Math.round(look(m, r[i]) * 255);
    px[i * 4 + 1] = Math.round(look(m, g[i]) * 255);
    px[i * 4 + 2] = Math.round(look(m, b[i]) * 255);
    px[i * 4 + 3] = 255;
  }
  return px;
}

type AnyCanvas = OffscreenCanvas;

export class ColorProcessor {
  readonly canvas: AnyCanvas | null = null;
  private gl: WebGL2RenderingContext | null = null;
  private prog: WebGLProgram | null = null;
  private srcTex: WebGLTexture | null = null;
  private curveTex: WebGLTexture | null = null;
  private dummyLut: WebGLTexture | null = null;
  private luts = new Map<string, { tex: WebGLTexture; size: number }>();
  private lastCurves = '';
  private u: Record<string, WebGLUniformLocation | null> = {};

  constructor() {
    try {
      if (typeof OffscreenCanvas === 'undefined') return;
      const canvas = new OffscreenCanvas(2, 2);
      const gl = canvas.getContext('webgl2', { premultipliedAlpha: false, preserveDrawingBuffer: true, antialias: false }) as WebGL2RenderingContext | null;
      if (!gl) return;
      const sh = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader'); return s; };
      const prog = gl.createProgram()!;
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS));
      gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) ?? 'link');
      gl.useProgram(prog);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(prog, 'a_pos');
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      for (const n of ['u_src', 'u_curves', 'u_lut', 'u_crop', 'u_temp', 'u_tint', 'u_hi', 'u_sh', 'u_lutAmt', 'u_lutSize', 'u_vig', 'u_gain', 'u_sharp', 'u_texel', 'u_lvl', 'u_whS', 'u_whM', 'u_whH', 'u_hslH', 'u_hslS', 'u_hslL', 'u_hslOn', 'u_ckOn', 'u_ckKey', 'u_ckP']) this.u[n] = gl.getUniformLocation(prog, n);
      gl.uniform1i(this.u.u_src, 0); gl.uniform1i(this.u.u_curves, 1); gl.uniform1i(this.u.u_lut, 2);
      const tex2d = () => { const t = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; };
      this.srcTex = tex2d();
      this.curveTex = tex2d();
      (this as { canvas: AnyCanvas | null }).canvas = canvas;
      this.gl = gl;
      this.prog = prog;
      this.dummyLut = this.makeLut3D({ size: 2, data: new Uint8Array([0, 0, 0, 255, 0, 0, 0, 255, 0, 255, 255, 0, 0, 0, 255, 255, 0, 255, 0, 255, 255, 255, 255, 255]) });
    } catch (e) {
      console.warn('[Apni Editing] colour grading unavailable:', e);
      this.gl = null;
    }
  }

  private cpu: { canvas: OffscreenCanvas; ctx: OffscreenCanvasRenderingContext2D; luts: Map<string, LutData> } | null = null;

  /** 'gpu' (WebGL2), 'cpu' (fallback) or 'none'. */
  get mode(): 'gpu' | 'cpu' | 'none' { return this.gl ? 'gpu' : this.cpuReady() ? 'cpu' : 'none'; }
  get available() { return this.mode !== 'none'; }

  private cpuReady() {
    if (this.cpu) return true;
    if (typeof OffscreenCanvas === 'undefined') return false;
    const canvas = new OffscreenCanvas(2, 2);
    const ctx = canvas.getContext('2d', { willReadFrequently: true }) as OffscreenCanvasRenderingContext2D | null;
    if (!ctx) return false;
    this.cpu = { canvas, ctx, luts: new Map() };
    return true;
  }

  private processCpu(src: TexImageSource, sx: number, sy: number, sw: number, sh: number, w: number, h: number, a: Adjustments, chroma?: ChromaKey | null): OffscreenCanvas | null {
    if (!this.cpuReady()) return null;
    const { canvas, ctx, luts } = this.cpu!;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(src as CanvasImageSource, sx, sy, sw, sh, 0, 0, w, h);
    const img = ctx.getImageData(0, 0, w, h);
    const d = img.data;
    const sharp = (a.sharpen ?? 0) / 100;
    const orig = sharp > 0 ? new Uint8ClampedArray(d) : null;
    const curves = curvesTexture(a.curves);
    const t = a.temperature / 100, ti = a.tint / 100, hi = a.highlights / 100, shd = a.shadows / 100, vig = a.vignette / 100;
    const mr = (1 + 0.18 * t) * (1 + (a.red / 100) * 0.5), mg = (1 - 0.12 * ti) * (1 + (a.green / 100) * 0.5), mb = (1 - 0.18 * t) * (1 + (a.blue / 100) * 0.5);
    const lut = a.lutAssetId ? luts.get(a.lutAssetId) : undefined;
    const amt = lut ? a.lutIntensity : 0;
    const pg = proParams(a);
    const pgOn = pg.active;
    const px: [number, number, number] = [0, 0, 0];
    const ck = chromaActive(chroma) ? chromaParams(chroma) : null;
    const cl = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
    const ss = (e0: number, e1: number, x: number) => { const k = cl((x - e0) / (e1 - e0)); return k * k * (3 - 2 * k); };
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        let r0 = d[i] / 255, g0 = d[i + 1] / 255, b0 = d[i + 2] / 255;
        if (orig) {
          const xl = x > 0 ? i - 4 : i, xr = x < w - 1 ? i + 4 : i, yu = y > 0 ? i - w * 4 : i, yd = y < h - 1 ? i + w * 4 : i;
          r0 = cl(r0 + sharp * (4 * r0 - (orig[xl] + orig[xr] + orig[yu] + orig[yd]) / 255));
          g0 = cl(g0 + sharp * (4 * g0 - (orig[xl + 1] + orig[xr + 1] + orig[yu + 1] + orig[yd + 1]) / 255));
          b0 = cl(b0 + sharp * (4 * b0 - (orig[xl + 2] + orig[xr + 2] + orig[yu + 2] + orig[yd + 2]) / 255));
        }
        let ka = 1;
        if (ck) { px[0] = r0; px[1] = g0; px[2] = b0; ka = chromaPixel(px, ck); r0 = px[0]; g0 = px[1]; b0 = px[2]; }
        let r = r0 * mr, g = g0 * mg, b = b0 * mb;
        const l = 0.2126 * cl(r) + 0.7152 * cl(g) + 0.0722 * cl(b);
        const add = shd * 0.3 * (1 - l) * (1 - l) + hi * 0.3 * l * l;
        r = cl(r + add); g = cl(g + add); b = cl(b + add);
        if (pgOn) { px[0] = r; px[1] = g; px[2] = b; proGradePixel(px, pg); r = px[0]; g = px[1]; b = px[2]; }
        r = curves[Math.round(r * 255) * 4] / 255; g = curves[Math.round(g * 255) * 4 + 1] / 255; b = curves[Math.round(b * 255) * 4 + 2] / 255;
        if (amt > 0 && lut) {
          const [lr, lg, lb] = sampleLut(lut, r, g, b);
          r += (lr - r) * amt; g += (lg - g) * amt; b += (lb - b) * amt;
        }
        if (vig > 0) {
          const dx = (x + 0.5) / w - 0.5, dy = (y + 0.5) / h - 0.5;
          const f = 1 - vig * ss(0.25, 0.75, Math.sqrt(dx * dx + dy * dy));
          r *= f; g *= f; b *= f;
        }
        d[i] = r * 255 + 0.5; d[i + 1] = g * 255 + 0.5; d[i + 2] = b * 255 + 0.5;
        if (ka < 1) d[i + 3] = d[i + 3] * ka;
      }
    }
    ctx.putImageData(img, 0, 0);
    return canvas;
  }

  private makeLut3D(l: LutData): WebGLTexture {
    const gl = this.gl ?? (this.canvas?.getContext('webgl2') as WebGL2RenderingContext);
    const t = gl.createTexture()!;
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_3D, t);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGB8, l.size, l.size, l.size, 0, gl.RGB, gl.UNSIGNED_BYTE, l.data);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_3D, k, v);
    gl.activeTexture(gl.TEXTURE0);
    return t;
  }

  hasLut(id: string) { return this.luts.has(id) || !!this.cpu?.luts.has(id); }

  setLut(id: string, l: LutData) {
    if (!this.gl) { if (this.cpuReady()) this.cpu!.luts.set(id, l); return; }
    if (this.luts.has(id)) return;
    this.luts.set(id, { tex: this.makeLut3D(l), size: l.size });
  }

  /**
   * Grade the source rectangle (sx, sy, sw, sh in source pixels) into an outW×outH canvas.
   * Returns null when grading is unavailable (caller then draws the source directly).
   */
  process(src: TexImageSource, srcW: number, srcH: number, sx: number, sy: number, sw: number, sh: number, outW: number, outH: number, a: Adjustments, chroma?: ChromaKey | null): AnyCanvas | null {
    const gl = this.gl;
    const canvas = this.canvas;
    const w = Math.max(1, Math.min(4096, Math.round(outW)));
    const h = Math.max(1, Math.min(4096, Math.round(outH)));
    if (!gl || !canvas) return this.processCpu(src, sx, sy, sw, sh, w, h, a, chroma);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h);
    gl.useProgram(this.prog);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.srcTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    const key = JSON.stringify(a.curves);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.curveTex);
    if (key !== this.lastCurves) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, curvesTexture(a.curves));
      this.lastCurves = key;
    }
    const lut = a.lutAssetId ? this.luts.get(a.lutAssetId) : undefined;
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_3D, lut?.tex ?? this.dummyLut);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform4f(this.u.u_crop, sx / srcW, sy / srcH, sw / srcW, sh / srcH);
    gl.uniform1f(this.u.u_temp, a.temperature / 100);
    gl.uniform1f(this.u.u_tint, a.tint / 100);
    gl.uniform1f(this.u.u_hi, a.highlights / 100);
    gl.uniform1f(this.u.u_sh, a.shadows / 100);
    gl.uniform3f(this.u.u_gain, a.red / 100, a.green / 100, a.blue / 100);
    gl.uniform1f(this.u.u_lutAmt, lut ? a.lutIntensity : 0);
    gl.uniform1f(this.u.u_lutSize, lut?.size ?? 2);
    gl.uniform1f(this.u.u_vig, a.vignette / 100);
    const pg = proParams(a);
    gl.uniform3f(this.u.u_lvl, pg.bp, pg.wp, pg.vib);
    gl.uniform3fv(this.u.u_whS, pg.wheels[0]); gl.uniform3fv(this.u.u_whM, pg.wheels[1]); gl.uniform3fv(this.u.u_whH, pg.wheels[2]);
    gl.uniform1fv(this.u.u_hslH, pg.hslH); gl.uniform1fv(this.u.u_hslS, pg.hslS); gl.uniform1fv(this.u.u_hslL, pg.hslL);
    gl.uniform1f(this.u.u_hslOn, pg.hslOn ? 1 : 0);
    gl.uniform1f(this.u.u_sharp, (a.sharpen ?? 0) / 100);
    const ck = chromaActive(chroma) ? chromaParams(chroma) : null;
    gl.uniform1f(this.u.u_ckOn, ck ? 1 : 0);
    gl.uniform2f(this.u.u_ckKey, ck?.kcb ?? 0, ck?.kcr ?? 0);
    gl.uniform3f(this.u.u_ckP, ck?.sim ?? 0.4, ck?.smooth ?? 0.1, ck?.spill ?? 0);
    // one output pixel in source texture coordinates
    gl.uniform2f(this.u.u_texel, sw / srcW / w, sh / srcH / h);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return canvas;
  }
}

/** Trilinear lookup in a 3D LUT (RGB bytes, red fastest). */
export function sampleLut(l: LutData, r: number, g: number, b: number): [number, number, number] {
  const n = l.size - 1;
  const fr = r * n, fg = g * n, fb = b * n;
  const r0 = Math.min(n - 1, Math.floor(fr)), g0 = Math.min(n - 1, Math.floor(fg)), b0 = Math.min(n - 1, Math.floor(fb));
  const dr = fr - r0, dg = fg - g0, db = fb - b0;
  const out: [number, number, number] = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    const at = (ri: number, gi: number, bi: number) => l.data[((bi * l.size + gi) * l.size + ri) * 3 + c] / 255;
    const c00 = at(r0, g0, b0) * (1 - dr) + at(r0 + 1, g0, b0) * dr;
    const c10 = at(r0, g0 + 1, b0) * (1 - dr) + at(r0 + 1, g0 + 1, b0) * dr;
    const c01 = at(r0, g0, b0 + 1) * (1 - dr) + at(r0 + 1, g0, b0 + 1) * dr;
    const c11 = at(r0, g0 + 1, b0 + 1) * (1 - dr) + at(r0 + 1, g0 + 1, b0 + 1) * dr;
    out[c] = (c00 * (1 - dg) + c10 * dg) * (1 - db) + (c01 * (1 - dg) + c11 * dg) * db;
  }
  return out;
}
