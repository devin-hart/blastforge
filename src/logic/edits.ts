/**
 * Pure project edits: (project, ...args) → new project. Never mutate inputs.
 * Dispatched through the store (history.ts) so undo works.
 */
import type { Hit, HumanizeParams, Pattern, Project, Subdivision, TimeSignature, Track } from '../types/sequencer';
import {
  clampVelocity,
  findPattern,
  hitsAt,
  newId,
  primaryHit,
  stepCountOf,
} from './project';
import { stepsCount, TICKS_PER_STEP, validSubdivisions } from './timing';

function updatePattern(project: Project, patternId: string, fn: (p: Pattern) => Pattern): Project {
  const current = findPattern(project, patternId);
  const next = fn(current);
  if (next === current) return project;
  return { ...project, patterns: project.patterns.map((p) => (p.id === patternId ? next : p)) };
}

function updateTrack(project: Project, trackId: string, fn: (t: Track) => Track): Project {
  if (!project.tracks.some((t) => t.id === trackId)) throw new Error(`Track ${trackId} not found`);
  return { ...project, tracks: project.tracks.map((t) => (t.id === trackId ? fn(t) : t)) };
}

/**
 * Set a cell to a velocity (or clear it with null).
 * Stacked cells: setting updates the primary hit only; clearing removes all.
 */
export function setCell(
  project: Project,
  patternId: string,
  trackId: string,
  step: number,
  velocity: number | null,
): Project {
  return updatePattern(project, patternId, (p) => {
    if (step < 0 || step >= stepCountOf(p)) throw new Error(`setCell: step ${step} out of range`);
    const existing = hitsAt(p, trackId, step);
    if (velocity === null) {
      if (existing.length === 0) return p;
      return { ...p, hits: p.hits.filter((h) => !existing.includes(h)) };
    }
    const v = clampVelocity(velocity);
    const primary = primaryHit(existing);
    if (primary) {
      if (primary.velocity === v) return p;
      return { ...p, hits: p.hits.map((h) => (h === primary ? { ...h, velocity: v } : h)) };
    }
    const hit: Hit = { id: newId('h'), trackId, stepIndex: step, velocity: v, microTimingOffset: 0 };
    return { ...p, hits: [...p.hits, hit] };
  });
}

/** Furthest a hit may sit from its grid line (ticks): half a step, so it never reaches the next step. */
export function maxNudge(pattern: Pattern): number {
  return Math.floor(TICKS_PER_STEP[pattern.subdivision] / 2);
}

/**
 * Set how early (negative) or late (positive) a cell's hit sits, in ticks. Other hits stacked on the cell
 * (flam grace notes) move by the same amount, so their spacing stays exact. No-op on an empty cell.
 */
export function setNudge(project: Project, patternId: string, trackId: string, step: number, ticks: number): Project {
  return updatePattern(project, patternId, (p) => {
    if (step < 0 || step >= stepCountOf(p)) throw new Error(`setNudge: step ${step} out of range`);
    if (!Number.isFinite(ticks)) throw new Error(`setNudge: bad offset ${ticks}`);
    const cell = hitsAt(p, trackId, step);
    const primary = primaryHit(cell);
    if (!primary) return p;
    const limit = maxNudge(p);
    const delta = Math.max(-limit, Math.min(limit, Math.round(ticks))) - primary.microTimingOffset;
    if (delta === 0) return p;
    return { ...p, hits: p.hits.map((h) => (cell.includes(h) ? { ...h, microTimingOffset: h.microTimingOffset + delta } : h)) };
  });
}

export interface RemapResult {
  project: Project;
  /** Hits that no longer sit exactly on a grid line (kept via microTimingOffset). */
  offGrid: number;
  /** Hits removed because they fell outside the new bar length. */
  dropped: number;
}

/** Re-grid a pattern to a new time signature and/or subdivision, preserving absolute tick positions. */
export function remapPattern(
  project: Project,
  patternId: string,
  timeSignature: TimeSignature,
  subdivision: Subdivision,
): RemapResult {
  const count = stepsCount(timeSignature, subdivision);
  if (count === null) {
    throw new Error(`remapPattern: ${subdivision} does not fit ${timeSignature.join('/')}`);
  }
  const p = findPattern(project, patternId);
  const oldTps = TICKS_PER_STEP[p.subdivision];
  const newTps = TICKS_PER_STEP[subdivision];
  const barLen = count * newTps;
  let offGrid = 0;
  let dropped = 0;
  const hits: Hit[] = [];
  for (const h of p.hits) {
    const tick = h.stepIndex * oldTps + h.microTimingOffset;
    if (tick < -newTps / 2 || tick >= barLen) {
      dropped += 1;
      continue;
    }
    const step = Math.min(count - 1, Math.max(0, Math.round(tick / newTps)));
    const micro = tick - step * newTps;
    if (micro !== 0 && h.microTimingOffset === 0) offGrid += 1;
    hits.push({ ...h, stepIndex: step, microTimingOffset: micro });
  }
  const next = updatePattern(project, patternId, (pat) => ({ ...pat, timeSignature, subdivision, hits }));
  return { project: next, offGrid, dropped };
}

/** Pick the subdivision to use after a time-signature change: keep current if valid, else nearest valid. */
export function subdivisionFor(ts: TimeSignature, current: Subdivision): Subdivision {
  const valid = validSubdivisions(ts);
  if (valid.includes(current)) return current;
  if (valid.length === 0) throw new Error(`No subdivision fits ${ts.join('/')}`);
  return valid.includes('16') ? '16' : valid[0];
}

export function setTempo(project: Project, bpm: number): Project {
  if (!Number.isFinite(bpm)) throw new Error(`setTempo: invalid bpm ${bpm}`);
  const tempo = Math.max(20, Math.min(400, Math.round(bpm)));
  return tempo === project.tempo ? project : { ...project, tempo };
}

export function toggleMute(project: Project, trackId: string): Project {
  return updateTrack(project, trackId, (t) => ({ ...t, mute: !t.mute }));
}

export function toggleSolo(project: Project, trackId: string): Project {
  return updateTrack(project, trackId, (t) => ({ ...t, solo: !t.solo }));
}

export type HumanizeScope = { kind: 'song' } | { kind: 'pattern'; patternId: string };

export function getHumanize(project: Project, scope: HumanizeScope): HumanizeParams | null {
  return scope.kind === 'song' ? project.humanize : findPattern(project, scope.patternId).humanize;
}

/** Store humanize params at a scope (null clears it: Reset). */
export function setHumanize(project: Project, scope: HumanizeScope, params: HumanizeParams | null): Project {
  if (scope.kind === 'song') return project.humanize === params ? project : { ...project, humanize: params };
  return updatePattern(project, scope.patternId, (p) => (p.humanize === params ? p : { ...p, humanize: params }));
}
