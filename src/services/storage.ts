/**
 * Local-first persistence using IndexedDB.
 * - projects: project JSON (timeline, settings, asset metadata)
 * - media: original media Blobs, stored once per asset (no duplicate copies)
 * Nothing is uploaded anywhere.
 */
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Project } from '../types/project';

interface MediaRecord {
  id: string;
  projectId: string;
  blob: Blob;
}

interface ApniDB extends DBSchema {
  projects: { key: string; value: Project; indexes: { updatedAt: number } };
  media: { key: string; value: MediaRecord; indexes: { projectId: string } };
}

const DB_NAME = 'apni-editing';
const DB_VERSION = 1;
let dbPromise: Promise<IDBPDatabase<ApniDB>> | null = null;

export function getDB() {
  if (!dbPromise) {
    dbPromise = openDB<ApniDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        const projects = db.createObjectStore('projects', { keyPath: 'id' });
        projects.createIndex('updatedAt', 'updatedAt');
        const media = db.createObjectStore('media', { keyPath: 'id' });
        media.createIndex('projectId', 'projectId');
      },
    });
  }
  return dbPromise;
}

export async function listProjects(): Promise<Project[]> {
  const db = await getDB();
  const all = await db.getAll('projects');
  return all.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getProject(id: string): Promise<Project | undefined> {
  return (await getDB()).get('projects', id);
}

export async function saveProject(p: Project): Promise<void> {
  await (await getDB()).put('projects', p);
}

export async function deleteProject(id: string): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(['projects', 'media'], 'readwrite');
  await tx.objectStore('projects').delete(id);
  const keys = await tx.objectStore('media').index('projectId').getAllKeys(id);
  for (const k of keys) await tx.objectStore('media').delete(k);
  await tx.done;
  try { localStorage.removeItem(`apni:history:${id}`); } catch { /* ignore */ }
}

export async function putMedia(id: string, projectId: string, blob: Blob): Promise<void> {
  await (await getDB()).put('media', { id, projectId, blob });
}

export async function getMedia(id: string): Promise<Blob | undefined> {
  return (await (await getDB()).get('media', id))?.blob;
}

export async function deleteMedia(id: string): Promise<void> {
  await (await getDB()).delete('media', id);
}

/**
 * Delete stored media that the project no longer references. Run when a project is opened:
 * undo history lives only in memory, so nothing can bring these assets back after a reload.
 */
export async function purgeOrphanMedia(p: Project): Promise<number> {
  const db = await getDB();
  const keep = new Set(p.assets.map((a) => a.id));
  const tx = db.transaction('media', 'readwrite');
  const keys = await tx.store.index('projectId').getAllKeys(p.id);
  let n = 0;
  for (const k of keys) if (!keep.has(k)) { await tx.store.delete(k); n++; }
  await tx.done;
  return n;
}

export async function clearAll(): Promise<void> {
  const db = await getDB();
  await db.clear('projects');
  await db.clear('media');
}

export interface StorageInfo { usage: number; quota: number; persisted: boolean; supported: boolean }

export async function storageInfo(): Promise<StorageInfo> {
  if (!navigator.storage?.estimate) return { usage: 0, quota: 0, persisted: false, supported: false };
  const { usage = 0, quota = 0 } = await navigator.storage.estimate();
  const persisted = (await navigator.storage.persisted?.()) ?? false;
  return { usage, quota, persisted, supported: true };
}

/** Ask the browser not to evict our data under storage pressure. */
export async function requestPersistence(): Promise<boolean> {
  try { return (await navigator.storage?.persist?.()) ?? false; } catch { return false; }
}

/** Throws a readable error if the file will not fit in the remaining quota. */
export async function ensureSpaceFor(bytes: number): Promise<void> {
  const info = await storageInfo();
  if (!info.supported || !info.quota) return;
  const free = info.quota - info.usage;
  if (bytes > free * 0.9) {
    throw new Error(`Not enough browser storage: this file needs ${(bytes / 1e6).toFixed(0)} MB but only about ${(free / 1e6).toFixed(0)} MB is free. Delete old projects in Settings or free up disk space.`);
  }
}
