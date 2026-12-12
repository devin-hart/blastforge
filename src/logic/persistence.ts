/**
 * Browser persistence (SPEC §2, Phase 4): autosaved session, user presets, JSON project backup.
 * Storage is injectable for tests. Failures are reported, never swallowed: an unreadable session is
 * copied to BACKUP_KEY before the app starts fresh.
 */
import type { Hit, Pattern, Project, Subdivision, TimeSignature } from '../types/sequencer';
import { migrate } from './project';
import { stepsCount } from './timing';

export const SESSION_KEY = 'blastforge:session:v1';
export const BACKUP_KEY = 'blastforge:session:unreadable';
export const PRESETS_KEY = 'blastforge:userPresets:v1';

type KV = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export type LoadResult =
  | { kind: 'empty' }
  | { kind: 'ok'; project: Project }
  | { kind: 'error'; message: string };

export function loadSession(storage: KV = localStorage): LoadResult {
  const raw = storage.getItem(SESSION_KEY);
  if (raw === null) return { kind: 'empty' };
  try {
    return { kind: 'ok', project: migrate(JSON.parse(raw)) };
  } catch (err) {
    storage.setItem(BACKUP_KEY, raw);
    const why = err instanceof Error ? err.message : String(err);
    return { kind: 'error', message: `Your saved session couldn't be loaded (${why}). Its raw data was kept in localStorage under "${BACKUP_KEY}".` };
  }
}

/** Throws (e.g. quota exceeded) so the caller can show it. */
export function saveSession(project: Project, storage: KV = localStorage): void {
  try {
    storage.setItem(SESSION_KEY, JSON.stringify(project));
  } catch (err) {
    throw new Error(`Autosave failed: ${err instanceof Error ? err.message : String(err)}`);
  }
}

// ---------- User presets ----------

export interface UserPreset {
  id: string;
  name: string;
  timeSignature: TimeSignature;
  subdivision: Subdivision;
  hits: Array<Pick<Hit, 'trackId' | 'stepIndex' | 'velocity' | 'microTimingOffset'>>;
}

function isUserPreset(x: unknown): x is UserPreset {
  const p = x as UserPreset;
  return typeof p?.id === 'string' && typeof p.name === 'string' && Array.isArray(p.hits)
    && Array.isArray(p.timeSignature) && stepsCount(p.timeSignature, p.subdivision) !== null;
}

export function loadUserPresets(storage: KV = localStorage): UserPreset[] {
  const raw = storage.getItem(PRESETS_KEY);
  if (raw === null) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(`Saved presets are corrupt (localStorage "${PRESETS_KEY}" is not valid JSON).`);
  }
  if (!Array.isArray(parsed) || !parsed.every(isUserPreset)) {
    throw new Error(`Saved presets are in an unexpected format (localStorage "${PRESETS_KEY}").`);
  }
  return parsed;
}

export function saveUserPresets(presets: UserPreset[], storage: KV = localStorage): void {
  try {
    storage.setItem(PRESETS_KEY, JSON.stringify(presets));
  } catch (err) {
    throw new Error(`Saving presets failed: ${err instanceof Error ? err.message : String(err)}`);
  }
}

export function presetFromPattern(pattern: Pattern, name: string, id: string): UserPreset {
  return {
    id,
    name: name.trim() || pattern.name,
    timeSignature: pattern.timeSignature,
    subdivision: pattern.subdivision,
    hits: pattern.hits.map(({ trackId, stepIndex, velocity, microTimingOffset }) => ({ trackId, stepIndex, velocity, microTimingOffset })),
  };
}

// ---------- JSON backup ----------

export function projectToJson(project: Project): string {
  return JSON.stringify(project, null, 2);
}

export function projectFromJson(text: string): Project {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('That file is not valid JSON.');
  }
  return migrate(parsed);
}

export function safeFileName(title: string, fallback = 'blastforge'): string {
  return title.trim().replace(/[^\w\- ]+/g, '').replace(/\s+/g, '_') || fallback;
}

export function downloadBlob(data: BlobPart, type: string, fileName: string): void {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
