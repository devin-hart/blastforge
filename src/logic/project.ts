import { defaultTracks, GM_MAP } from '../data/drumMaps';
import type { Hit, Pattern, Project, Track } from '../types/sequencer';
import { stepsCount } from './timing';

export const SCHEMA_VERSION = 1;

export const VELOCITY = { accent: 122, normal: 95, ghost: 65 } as const;

let idCounter = 0;
export function newId(prefix: string): string {
  idCounter += 1;
  return `${prefix}-${Date.now().toString(36)}${idCounter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function createPattern(name = 'Pattern 1'): Pattern {
  return {
    id: newId('pat'),
    name,
    timeSignature: [4, 4],
    subdivision: '16',
    humanize: null,
    hits: [],
  };
}

export function createProject(): Project {
  const pattern = createPattern();
  return {
    version: SCHEMA_VERSION,
    title: 'Untitled Black Metal Track',
    tempo: 210,
    ppq: 480,
    drumMapId: GM_MAP.id,
    humanize: null,
    tracks: defaultTracks(),
    patterns: [pattern],
    arrangement: [{ id: newId('slot'), patternId: pattern.id, repeats: 1, tempo: null }],
  };
}

/** Step through schema migrations. Rejects unknown/future versions loudly. */
export function migrate(raw: unknown): Project {
  if (typeof raw !== 'object' || raw === null) {
    throw new Error('migrate: project is not an object');
  }
  const version = (raw as { version?: unknown }).version;
  if (version !== SCHEMA_VERSION) {
    throw new Error(`migrate: unsupported project version ${String(version)} (this build supports ${SCHEMA_VERSION})`);
  }
  return validateProject(raw as Project);
}

/** Structural checks so a bad file fails here with a clear message instead of deep in the UI. */
export function validateProject(p: Project): Project {
  const fail = (msg: string): never => { throw new Error(`Invalid project: ${msg}`); };
  if (!Array.isArray(p.tracks) || p.tracks.length === 0) fail('no tracks');
  if (!Array.isArray(p.patterns) || p.patterns.length === 0) fail('no patterns');
  if (!Array.isArray(p.arrangement) || p.arrangement.length === 0) fail('empty arrangement');
  if (typeof p.tempo !== 'number' || p.tempo <= 0) fail(`bad tempo ${String(p.tempo)}`);
  const trackIds = new Set(p.tracks.map((t) => t.id));
  const patternIds = new Set(p.patterns.map((x) => x.id));
  for (const slot of p.arrangement) {
    if (!patternIds.has(slot.patternId)) fail(`slot ${slot.id} points at missing pattern ${slot.patternId}`);
    if (!Number.isInteger(slot.repeats) || slot.repeats < 1) fail(`slot ${slot.id} has bad repeats ${slot.repeats}`);
  }
  for (const pat of p.patterns) {
    const n = stepsCount(pat.timeSignature, pat.subdivision);
    if (n === null) fail(`pattern "${pat.name}" grid ${pat.subdivision} does not fit ${pat.timeSignature?.join('/')}`);
    for (const h of pat.hits) {
      if (!trackIds.has(h.trackId)) fail(`pattern "${pat.name}" has a hit on unknown track ${h.trackId}`);
      if (h.stepIndex < 0 || h.stepIndex >= n!) fail(`pattern "${pat.name}" has a hit at step ${h.stepIndex} (of ${n})`);
      if (h.velocity < 1 || h.velocity > 127) fail(`pattern "${pat.name}" has velocity ${h.velocity}`);
    }
  }
  return p;
}

export function stepCountOf(p: Pattern): number {
  const n = stepsCount(p.timeSignature, p.subdivision);
  if (n === null) {
    throw new Error(`Pattern "${p.name}": subdivision ${p.subdivision} does not fit ${p.timeSignature.join('/')}`);
  }
  return n;
}

export function findPattern(project: Project, id: string): Pattern {
  const p = project.patterns.find((x) => x.id === id);
  if (!p) throw new Error(`Pattern ${id} not found`);
  return p;
}

export function hitsAt(p: Pattern, trackId: string, step: number): Hit[] {
  return p.hits.filter((h) => h.trackId === trackId && h.stepIndex === step);
}

/**
 * Primary hit of a (possibly stacked) cell: the loudest, then the one closest to the grid line. Loudest
 * first so a flam's main hit stays primary even after the whole cell is nudged early or late.
 */
export function primaryHit(hits: Hit[]): Hit | undefined {
  let best: Hit | undefined;
  for (const h of hits) {
    if (!best || h.velocity > best.velocity || (h.velocity === best.velocity && Math.abs(h.microTimingOffset) < Math.abs(best.microTimingOffset))) best = h;
  }
  return best;
}

/** Left-click cycle: off → accent → normal → ghost → off. Non-tier velocities snap by band. */
export function nextCycleVelocity(current: number | null): number | null {
  if (current === null) return VELOCITY.accent;
  if (current >= 109) return VELOCITY.normal;
  if (current >= 80) return VELOCITY.ghost;
  return null;
}

export function isAudible(track: Track, tracks: Track[]): boolean {
  const anySolo = tracks.some((t) => t.solo);
  return anySolo ? track.solo : !track.mute;
}

export function clampVelocity(v: number): number {
  return Math.max(1, Math.min(127, Math.round(v)));
}
