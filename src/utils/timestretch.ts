/**
 * WSOLA time-stretch (waveform-similarity overlap-add): changes duration without changing pitch.
 * `rate` > 1 plays faster (shorter output), < 1 slower. Works on planar channels at any sample rate.
 */
export function timeStretch(channels: Float32Array[], rate: number, sampleRate: number): Float32Array[] {
  if (Math.abs(rate - 1) < 1e-3 || channels.length === 0) return channels.map((c) => c.slice());
  const len = channels[0].length;
  const N = Math.max(256, Math.round(0.04 * sampleRate) & ~1); // 40 ms frames
  const Hs = N / 2; // synthesis hop
  const Ha = Hs * rate; // analysis hop
  const delta = Math.round(0.012 * sampleRate); // ±12 ms search
  const outLen = Math.max(1, Math.ceil(len / rate));
  const win = new Float32Array(N);
  for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1));
  const out = channels.map(() => new Float32Array(outLen + N));
  const norm = new Float32Array(outLen + N);
  // mono guide signal for the similarity search
  const mono = new Float32Array(len);
  for (const c of channels) for (let i = 0; i < len; i++) mono[i] += c[i] / channels.length;
  const STRIDE = 4;
  let prev = 0; // analysis position chosen for the previous frame
  for (let k = 0; ; k++) {
    const sPos = k * Hs;
    if (sPos >= outLen) break;
    const nominal = Math.round(k * Ha);
    let best = nominal;
    if (k > 0) {
      const natural = prev + Hs; // where the previous frame would naturally continue
      let bestScore = -Infinity;
      const lo = Math.max(0, nominal - delta), hi = Math.min(len - N, nominal + delta);
      for (let cand = lo; cand <= hi; cand += 2) {
        let score = 0;
        for (let i = 0; i < Hs; i += STRIDE) {
          const a = natural + i < len ? mono[natural + i] : 0;
          score += a * mono[cand + i];
        }
        if (score > bestScore) { bestScore = score; best = cand; }
      }
      if (hi < lo) best = Math.max(0, Math.min(nominal, len - 1));
    }
    prev = best;
    for (let ch = 0; ch < channels.length; ch++) {
      const src = channels[ch], dst = out[ch];
      for (let i = 0; i < N; i++) {
        const si = best + i;
        if (si >= len) break;
        dst[sPos + i] += src[si] * win[i];
      }
    }
    for (let i = 0; i < N; i++) norm[sPos + i] += win[i];
  }
  return out.map((o) => {
    const r = new Float32Array(outLen);
    for (let i = 0; i < outLen; i++) r[i] = norm[i] > 1e-3 ? o[i] / norm[i] : 0;
    return r;
  });
}
