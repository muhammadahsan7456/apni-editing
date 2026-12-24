/**
 * Project backup files (.apni): one file holding the project and every media file it uses, so a
 * project can be moved to another browser/computer or restored after clearing browser data.
 *
 * Layout: "APNIBAK1" (8 bytes) · header length (uint32, little endian) · header JSON (UTF-8) ·
 * media blobs back to back in header order. No compression (video is already compressed), no
 * dependencies, and it is built from Blob slices so large projects never sit in memory twice.
 */
import type { Project } from '../types/project';
import { getMedia, putMedia, saveProject, ensureSpaceFor } from './storage';
import { isValidProject, migrateProject } from './projects';
import { uid } from '../utils/id';
import { sanitizeText } from '../utils/format';

const MAGIC = 'APNIBAK1';
const MAX_HEADER = 20 * 1024 * 1024;

interface Header { format: 1; app: 'apni-editing'; project: Project; media: { id: string; size: number; type: string }[] }

export async function exportBackup(p: Project): Promise<Blob> {
  const media: Header['media'] = [];
  const blobs: Blob[] = [];
  const missing: string[] = [];
  for (const a of p.assets) {
    const b = await getMedia(a.id);
    if (!b) { missing.push(a.name); continue; }
    media.push({ id: a.id, size: b.size, type: b.type || a.mimeType || 'application/octet-stream' });
    blobs.push(b);
  }
  if (missing.length) throw new Error(`Some media is missing from this browser and can't be backed up: ${missing.slice(0, 3).join(', ')}${missing.length > 3 ? '…' : ''}`);
  const header: Header = { format: 1, app: 'apni-editing', project: p, media };
  const json = new TextEncoder().encode(JSON.stringify(header));
  const len = new Uint8Array(4);
  new DataView(len.buffer).setUint32(0, json.length, true);
  return new Blob([MAGIC, len, json, ...blobs], { type: 'application/x-apni-backup' });
}

/** Restore a backup as a NEW project (new ids, so it never overwrites an existing one). */
export async function importBackup(file: Blob): Promise<Project> {
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (head.length < 12 || new TextDecoder().decode(head.slice(0, 8)) !== MAGIC) throw new Error('This is not an Apni Editing backup file (.apni).');
  const hlen = new DataView(head.buffer).getUint32(8, true);
  if (hlen <= 0 || hlen > MAX_HEADER || 12 + hlen > file.size) throw new Error('This backup file is damaged.');
  let header: Header;
  try { header = JSON.parse(await file.slice(12, 12 + hlen).text()); } catch { throw new Error('This backup file is damaged.'); }
  if (header?.app !== 'apni-editing' || header.format !== 1 || !isValidProject(header.project) || !Array.isArray(header.media)) throw new Error('This backup file is damaged or from a newer version.');
  const total = header.media.reduce((n, m) => n + (Number.isFinite(m.size) && m.size >= 0 ? m.size : NaN), 0);
  if (!Number.isFinite(total) || 12 + hlen + total !== file.size) throw new Error('This backup file is incomplete (was the download interrupted?).');
  await ensureSpaceFor(total);

  const src = migrateProject(header.project);
  const p: Project = structuredClone(src);
  p.id = uid('prj');
  p.name = sanitizeText(`${src.name}`.trim(), 80) || 'Restored project';
  p.createdAt = p.updatedAt = Date.now();
  const idMap = new Map<string, string>();
  let off = 12 + hlen;
  for (const m of header.media) {
    const nid = uid('asset');
    idMap.set(m.id, nid);
    await putMedia(nid, p.id, file.slice(off, off + m.size, m.type));
    off += m.size;
  }
  p.assets = p.assets.filter((a) => idMap.has(a.id)).map((a) => ({ ...a, id: idMap.get(a.id)!, ...(a.derived ? { derived: { ...a.derived, from: idMap.get(a.derived.from) ?? a.derived.from } } : {}) }));
  for (const t of p.tracks) {
    t.id = uid('trk');
    t.clips = t.clips.filter((c) => c.type === 'text' || idMap.has(c.assetId));
    for (const c of t.clips) {
      c.id = uid('clip');
      if (c.type !== 'text') c.assetId = idMap.get(c.assetId)!;
      if (c.type === 'video' && c.bgRemoval) c.bgRemoval = idMap.has(c.bgRemoval.matteAssetId) ? { ...c.bgRemoval, matteAssetId: idMap.get(c.bgRemoval.matteAssetId)! } : null;
      if (c.type === 'video' && c.reversed) c.reversed = idMap.has(c.reversed.assetId) ? { ...c.reversed, assetId: idMap.get(c.reversed.assetId)! } : null;
      if ((c.type === 'video' || c.type === 'image') && c.adjustments.lutAssetId) c.adjustments.lutAssetId = idMap.get(c.adjustments.lutAssetId) ?? null;
    }
  }
  await saveProject(p);
  return p;
}
