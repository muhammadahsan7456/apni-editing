/**
 * Real-time preview engine. Uses the browser's native media pipeline (HTMLVideoElement /
 * HTMLAudioElement, hardware decoded) routed through Web Audio for gain, and composites
 * frames with the same drawFrame() used by the exporter.
 */
import type { AudioClip, Project, VideoClip } from '../types/project';
import { drawFrame } from './render';
import { audibleTrackIds, clipGainAt, duckFactor, isActiveAt, projectDuration, sourceTime } from './timeline';
import { fxChain } from '../utils/biquad';
import { ColorProcessor } from './color';
import { parseCube } from '../utils/lut';
import { bgActive, matteTime } from './matte';

type MediaEl = HTMLVideoElement | HTMLAudioElement;

interface ClipPlayer { el: MediaEl; gain: GainNode | null; assetId: string; src?: MediaElementAudioSourceNode; filters?: BiquadFilterNode[]; fxKey?: string }

export class PreviewEngine {
  private project: Project | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private players = new Map<string, ClipPlayer>();
  /** Background-removal matte videos, one per clip (muted, synced to the clip). */
  private mattes = new Map<string, { el: HTMLVideoElement; assetId: string }>();
  private urls = new Map<string, string>();
  private images = new Map<string, ImageBitmap | 'loading' | 'error'>();
  private lutState = new Map<string, 'loading' | 'ok' | 'error'>();
  private color: ColorProcessor | null = null;
  private audioCtx: AudioContext | null = null;
  private raf = 0;
  private hasDrawn = false;
  private playing = false;
  private time = 0;
  private wallStart = 0;
  private timeStart = 0;
  private listeners = new Set<(t: number, playing: boolean) => void>();
  private resolveBlob: (assetId: string) => Promise<Blob | undefined>;
  constructor(resolveBlob: (assetId: string) => Promise<Blob | undefined>) { this.resolveBlob = resolveBlob; }

  attach(canvas: HTMLCanvasElement | null) {
    this.canvas = canvas;
    this.render();
  }

  subscribe(fn: (t: number, playing: boolean) => void) {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  }

  private emit() { for (const l of this.listeners) l(this.time, this.playing); }

  get currentTime() { return this.time; }
  get isPlaying() { return this.playing; }

  async setProject(p: Project) {
    this.project = p;
    // drop players of removed clips (or clips whose media changed), then create the ones near the playhead
    const live = new Map<string, string>();
    for (const a of p.assets) if (a.kind === 'font' && a.fontFamily) void this.loadFont(a.id, a.fontFamily);
    for (const tr of p.tracks) for (const c of tr.clips) {
      if (c.type === 'image') void this.loadImage(c.assetId);
      if ((c.type === 'video' || c.type === 'image') && c.adjustments.lutAssetId) void this.loadLut(c.adjustments.lutAssetId);
      if (c.type === 'video' || c.type === 'audio') live.set(c.id, c.assetId);
    }
    for (const [id, pl] of [...this.players]) if (live.get(id) !== pl.assetId) this.disposePlayer(id);
    const liveMattes = new Map<string, string>();
    for (const tr of p.tracks) for (const c of tr.clips) if (c.type === 'video' && bgActive(c.bgRemoval)) liveMattes.set(c.id, c.bgRemoval.matteAssetId);
    for (const [id, m] of [...this.mattes]) if (liveMattes.get(id) !== m.assetId) this.disposeMatte(id);
    await this.ensurePlayers(true);
    if (!this.playing) this.syncPaused();
    this.render();
  }

  /** Players exist only for clips near the playhead (keeps memory and undo fast on long timelines). */
  private static readonly AHEAD = 8;
  private static readonly KEEP = 15;
  private pending = new Set<string>();
  private lastEnsure = 0;
  private async ensurePlayers(force = false) {
    const p = this.project;
    if (!p) return;
    const now = performance.now();
    if (!force && now - this.lastEnsure < 250) return;
    this.lastEnsure = now;
    const t = this.time;
    const want: (VideoClip | AudioClip)[] = [];
    const keep = new Set<string>();
    for (const tr of p.tracks) for (const c of tr.clips) {
      if (c.type !== 'video' && c.type !== 'audio') continue;
      const a = c.start, b = c.start + (c.out - c.in) / c.speed;
      if (a < t + PreviewEngine.KEEP && b > t - PreviewEngine.KEEP) keep.add(c.id);
      if (a < t + PreviewEngine.AHEAD && b > t - 1) want.push(c);
    }
    for (const id of [...this.players.keys()]) if (!keep.has(id)) this.disposePlayer(id);
    for (const id of [...this.mattes.keys()]) if (!keep.has(id)) this.disposeMatte(id);
    const jobs: Promise<void>[] = [];
    for (const c of want) {
      if (c.type !== 'video' || !bgActive(c.bgRemoval) || this.mattes.has(c.id) || this.pending.has(`${c.id}#m`)) continue;
      this.pending.add(`${c.id}#m`);
      jobs.push(this.createMatte(c).finally(() => this.pending.delete(`${c.id}#m`)));
    }
    for (const c of want) {
      if (this.players.has(c.id) || this.pending.has(c.id)) continue;
      this.pending.add(c.id);
      jobs.push(this.createPlayer(c).finally(() => this.pending.delete(c.id)));
    }
    if (jobs.length) {
      await Promise.all(jobs);
      if (this.playing) this.syncPlaying(true); else this.syncPaused();
      this.render();
    }
  }

  private fonts = new Set<string>();
  /** Register an uploaded font with the page so text clips can use it. */
  private async loadFont(assetId: string, family: string) {
    if (this.fonts.has(assetId)) return;
    this.fonts.add(assetId);
    try {
      const blob = await this.resolveBlob(assetId);
      if (!blob) return;
      const face = new FontFace(family, await blob.arrayBuffer());
      await face.load();
      document.fonts.add(face);
      this.render();
    } catch { /* unreadable font: text falls back to the system font */ }
  }

  private async loadImage(assetId: string) {
    if (this.images.has(assetId)) return;
    this.images.set(assetId, 'loading');
    try {
      const blob = await this.resolveBlob(assetId);
      if (!blob) throw new Error('missing');
      this.images.set(assetId, await createImageBitmap(blob));
    } catch {
      this.images.set(assetId, 'error');
    }
    this.render();
  }

  private async loadLut(assetId: string) {
    if (this.lutState.has(assetId)) return;
    this.lutState.set(assetId, 'loading');
    try {
      const blob = await this.resolveBlob(assetId);
      if (!blob) throw new Error('missing');
      this.colorProcessor()?.setLut(assetId, parseCube(await blob.text()));
      this.lutState.set(assetId, 'ok');
    } catch {
      this.lutState.set(assetId, 'error');
    }
    this.render();
  }

  private colorProcessor() {
    if (!this.color) this.color = new ColorProcessor();
    return this.color.available ? this.color : null;
  }

  /** True when WebGL2 colour grading works in this browser. */
  get gradingAvailable() { return !!this.colorProcessor(); }
  /** 'gpu' (WebGL2), 'cpu' (slower fallback) or 'none'. */
  get gradingMode() { return this.colorProcessor()?.mode ?? 'none'; }

  private async urlFor(assetId: string) {
    let u = this.urls.get(assetId);
    if (!u) {
      const blob = await this.resolveBlob(assetId);
      if (!blob) return null;
      u = URL.createObjectURL(blob);
      this.urls.set(assetId, u);
    }
    return u;
  }

  private async createPlayer(c: VideoClip | AudioClip) {
    const url = await this.urlFor(c.assetId);
    if (!url || this.players.has(c.id)) return;
    // the clip may have been removed while the URL was being prepared
    if (!this.project?.tracks.some((t) => t.clips.some((x) => x.id === c.id))) return;
    const el = c.type === 'video' ? document.createElement('video') : document.createElement('audio');
    el.preload = 'auto';
    el.crossOrigin = 'anonymous';
    if (el instanceof HTMLVideoElement) el.playsInline = true;
    el.src = url;
    el.addEventListener('seeked', () => { if (!this.playing) this.render(); });
    el.addEventListener('loadeddata', () => { if (!this.playing) { this.syncPaused(); this.render(); } });
    const pl: ClipPlayer = { el, gain: null, assetId: c.assetId };
    this.players.set(c.id, pl);
    // created during playback (or after the first play): route it through Web Audio right away
    if (this.audioCtx) this.ensureAudioGraph(pl);
  }

  private async createMatte(c: VideoClip) {
    if (!bgActive(c.bgRemoval)) return;
    const assetId = c.bgRemoval.matteAssetId;
    const url = await this.urlFor(assetId);
    if (!url || this.mattes.has(c.id)) return;
    const el = document.createElement('video');
    el.muted = true; el.preload = 'auto'; el.playsInline = true; el.crossOrigin = 'anonymous';
    el.src = url;
    el.addEventListener('seeked', () => { if (!this.playing) this.render(); });
    el.addEventListener('loadeddata', () => { if (!this.playing) { this.syncPaused(); this.render(); } });
    this.mattes.set(c.id, { el, assetId });
  }

  private disposeMatte(id: string) {
    const m = this.mattes.get(id);
    if (!m) return;
    m.el.pause(); m.el.removeAttribute('src'); m.el.load();
    this.mattes.delete(id);
  }

  private ensureAudioGraph(p: ClipPlayer) {
    if (p.gain) return;
    if (!this.audioCtx) this.audioCtx = new AudioContext();
    try {
      const srcNode = this.audioCtx.createMediaElementSource(p.el);
      p.gain = this.audioCtx.createGain();
      p.src = srcNode;
      p.fxKey = '[]';
      srcNode.connect(p.gain).connect(this.audioCtx.destination);
    } catch {
      /* element already connected */
    }
  }

  /** Rebuild the clip's EQ / clean-up filter chain when its settings change (same maths as export). */
  private applyAudioFx(p: ClipPlayer, clip: VideoClip | AudioClip) {
    if (!p.src || !p.gain || !this.audioCtx) return;
    const chain = fxChain(clip.audioFx);
    const key = JSON.stringify(chain);
    if (key === p.fxKey) return;
    p.fxKey = key;
    p.src.disconnect();
    for (const f of p.filters ?? []) f.disconnect();
    p.filters = chain.map((spec) => {
      const f = this.audioCtx!.createBiquadFilter();
      f.type = spec.type;
      f.frequency.value = spec.freq;
      f.gain.value = spec.gain;
      // Web Audio's high/low-pass Q is in dB: -3.01 dB = Butterworth (1/√2)
      f.Q.value = spec.type === 'highpass' || spec.type === 'lowpass' ? 20 * Math.log10(spec.q) : spec.q;
      return f;
    });
    let node: AudioNode = p.src;
    for (const f of p.filters) { node.connect(f); node = f; }
    node.connect(p.gain);
  }

  private disposePlayer(id: string) {
    const p = this.players.get(id);
    if (!p) return;
    p.el.pause();
    p.el.removeAttribute('src');
    p.el.load();
    p.gain?.disconnect();
    for (const f of p.filters ?? []) f.disconnect();
    this.players.delete(id);
  }

  duration() { return this.project ? projectDuration(this.project) : 0; }

  async play() {
    if (!this.project) return;
    if (this.time >= this.duration() - 0.05) this.time = 0;
    if (!this.audioCtx) this.audioCtx = new AudioContext();
    // Don't await: some browsers (Firefox) can keep resume() pending, which would block playback.
    void this.audioCtx.resume().catch(() => {});
    for (const p of this.players.values()) this.ensureAudioGraph(p);
    this.playing = true;
    this.wallStart = performance.now();
    this.timeStart = this.time;
    this.loop();
    this.emit();
  }

  pause() {
    this.playing = false;
    cancelAnimationFrame(this.raf);
    for (const p of this.players.values()) p.el.pause();
    for (const m of this.mattes.values()) m.el.pause();
    // land every element exactly on the paused frame; 'seeked' then redraws it
    this.syncPaused();
    this.render();
    this.emit();
  }

  toggle() { return this.playing ? this.pause() : this.play(); }

  seek(t: number) {
    this.time = Math.max(0, Math.min(t, this.duration()));
    void this.ensurePlayers(true);
    if (this.playing) { this.wallStart = performance.now(); this.timeStart = this.time; this.syncPlaying(true); }
    else this.syncPaused();
    this.render();
    this.emit();
  }

  private loop = () => {
    if (!this.playing) return;
    this.time = this.timeStart + (performance.now() - this.wallStart) / 1000;
    const d = this.duration();
    if (this.time >= d) { this.time = d; this.pause(); this.render(); return; }
    void this.ensurePlayers();
    this.syncPlaying(false);
    this.render();
    this.emit();
    this.raf = requestAnimationFrame(this.loop);
  };

  private clipsWithTracks() {
    const out: { clip: VideoClip | AudioClip; trackMuted: boolean; trackHidden: boolean }[] = [];
    if (!this.project) return out;
    const audible = audibleTrackIds(this.project);
    for (const tr of this.project.tracks) for (const c of tr.clips) {
      if (c.type === 'video' || c.type === 'audio') out.push({ clip: c, trackMuted: !audible.has(tr.id), trackHidden: tr.hidden });
    }
    return out;
  }

  private syncPlaying(force: boolean) {
    for (const { clip, trackMuted, trackHidden } of this.clipsWithTracks()) {
      const p = this.players.get(clip.id);
      if (!p) continue;
      const active = isActiveAt(clip, this.time);
      if (!active) { if (!p.el.paused) p.el.pause(); continue; }
      const want = sourceTime(clip, this.time);
      if (p.el.playbackRate !== clip.speed) p.el.playbackRate = clip.speed;
      const keepPitch = clip.preservePitch !== false;
      if (p.el.preservesPitch !== keepPitch) p.el.preservesPitch = keepPitch;
      const muted = trackMuted || (clip.type === 'video' && trackHidden);
      this.applyAudioFx(p, clip);
      const g = muted ? 0 : clipGainAt(clip, this.time) * (this.project ? duckFactor(this.project, clip, this.time) : 1);
      if (p.gain) p.gain.gain.value = g; else p.el.volume = Math.min(1, g);
      if (force || p.el.paused || Math.abs(p.el.currentTime - want) > 0.3) {
        p.el.currentTime = want;
      }
      if (p.el.paused) p.el.play().catch(() => {});
      const m = clip.type === 'video' && bgActive(clip.bgRemoval) ? this.mattes.get(clip.id) : undefined;
      if (m && clip.type === 'video' && clip.bgRemoval) {
        // follow the clip's own element (not the wall clock) so the cut-out stays on its frame
        const mt = matteTime(clip.bgRemoval, p.el.currentTime);
        if (m.el.playbackRate !== clip.speed) m.el.playbackRate = clip.speed;
        if (force || m.el.paused || Math.abs(m.el.currentTime - mt) > 0.08) m.el.currentTime = mt;
        if (m.el.paused) m.el.play().catch(() => {});
      }
    }
    for (const [id, m] of this.mattes) {
      const c = this.clipsWithTracks().find((x) => x.clip.id === id)?.clip;
      if (!c || !isActiveAt(c, this.time)) { if (!m.el.paused) m.el.pause(); }
    }
  }

  private syncPaused() {
    for (const { clip } of this.clipsWithTracks()) {
      const p = this.players.get(clip.id);
      if (!p) continue;
      if (isActiveAt(clip, this.time) && clip.type === 'video') {
        const want = sourceTime(clip, this.time);
        if (Math.abs(p.el.currentTime - want) > 0.01) p.el.currentTime = want;
        const m = bgActive(clip.bgRemoval) ? this.mattes.get(clip.id) : undefined;
        if (m && clip.bgRemoval) {
          if (!m.el.paused) m.el.pause();
          const mt = matteTime(clip.bgRemoval, want);
          if (Math.abs(m.el.currentTime - mt) > 0.01) m.el.currentTime = mt;
        }
      }
    }
  }

  render() {
    const canvas = this.canvas;
    const project = this.project;
    if (!canvas || !project) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { width: W, height: H } = canvas;
    // If a visible clip's frame isn't decoded yet (e.g. mid-seek), keep the previous picture
    // instead of flashing black; the element's 'seeked'/'loadeddata' event triggers a redraw.
    for (const { clip, trackHidden } of this.clipsWithTracks()) {
      if (clip.type !== 'video' || trackHidden || !isActiveAt(clip, this.time)) continue;
      const v = this.players.get(clip.id)?.el as HTMLVideoElement | undefined;
      if (v && (v.readyState < 2 || v.seeking) && this.hasDrawn) return;
      const m = clip.type === 'video' && bgActive(clip.bgRemoval) ? this.mattes.get(clip.id)?.el : undefined;
      if (m && (m.readyState < 2 || m.seeking) && this.hasDrawn && !this.playing) return;
    }
    this.hasDrawn = true;
    const source = (clip: Parameters<Parameters<typeof drawFrame>[5]>[0]) => {
      if (clip.type === 'image') {
        const img = this.images.get(clip.assetId);
        return img && typeof img !== 'string' ? { image: img, width: img.width, height: img.height } : null;
      }
      const p = this.players.get(clip.id);
      const v = p?.el as HTMLVideoElement | undefined;
      if (!v || v.readyState < 2 || !v.videoWidth) return null;
      const m = clip.type === 'video' && bgActive(clip.bgRemoval) ? this.mattes.get(clip.id)?.el : undefined;
      const matte = m && m.readyState >= 2 && m.videoWidth ? { image: m, width: m.videoWidth, height: m.videoHeight } : null;
      return { image: v, width: v.videoWidth, height: v.videoHeight, matte };
    };
    drawFrame(ctx, W, H, project, this.time, source, { color: this.colorProcessor() });
    if (this.compare) {
      // before/after: the left half shows the clips without colour work or effects
      ctx.save();
      ctx.beginPath(); ctx.rect(0, 0, W / 2, H); ctx.clip();
      drawFrame(ctx, W, H, project, this.time, source, { original: true });
      ctx.restore();
      ctx.save();
      ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.fillRect(W / 2 - 1, 0, 2, H);
      ctx.font = `${Math.max(10, Math.round(H / 32))}px system-ui, sans-serif`; ctx.textBaseline = 'top';
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      const pad = Math.round(H / 60), bh = Math.round(H / 22);
      ctx.fillRect(pad, pad, Math.round(H / 7), bh); ctx.fillRect(W - pad - Math.round(H / 7), pad, Math.round(H / 7), bh);
      ctx.fillStyle = '#fff'; ctx.fillText('Before', pad * 1.6, pad * 1.4); ctx.fillText('After', W - pad - Math.round(H / 7) + pad * 0.6, pad * 1.4);
      ctx.restore();
    }
  }

  private compare = false;
  /** Split-screen before/after in the preview (never affects export). */
  setCompare(on: boolean) { this.compare = on; this.render(); }
  get comparing() { return this.compare; }

  destroy() {
    this.pause();
    for (const id of [...this.players.keys()]) this.disposePlayer(id);
    for (const id of [...this.mattes.keys()]) this.disposeMatte(id);
    for (const u of this.urls.values()) URL.revokeObjectURL(u);
    this.urls.clear();
    for (const img of this.images.values()) if (typeof img !== 'string') img.close();
    this.images.clear();
    this.lutState.clear();
    this.color = null;
    this.audioCtx?.close().catch(() => {});
    // Reset so the same instance can be re-used (React StrictMode mounts effects twice in development).
    this.audioCtx = null;
    this.project = null;
    this.time = 0;
    this.hasDrawn = false;
  }
}
