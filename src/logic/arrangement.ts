/**
 * Pure arrangement + pattern-library edits (SPEC §3). Dispatched through the store like edits.ts.
 * Patterns no longer referenced by any slot are removed (no orphan library entries).
 */
import type { Pattern, Project, Slot } from '../types/sequencer';
import { createPattern, findPattern, newId, stepCountOf, VELOCITY } from './project';
import { PPQ, TICKS_PER_STEP } from './timing';

export const MAX_REPEATS = 64;

function slotAt(project: Project, index: number): Slot {
  const s = project.arrangement[index];
  if (!s) throw new Error(`Slot ${index} does not exist (arrangement has ${project.arrangement.length})`);
  return s;
}

/** Arrangement edits never delete patterns: one no bar plays stays in the library as "unused". */
function withArrangement(project: Project, arrangement: Slot[]): Project {
  return { ...project, arrangement };
}

export function patternUses(project: Project, patternId: string): number {
  return project.arrangement.filter((s) => s.patternId === patternId).length;
}

export function unusedPatterns(project: Project): Pattern[] {
  const used = new Set(project.arrangement.map((s) => s.patternId));
  return project.patterns.filter((p) => !used.has(p.id));
}

/** Explicit cleanup ([remove unused]). */
export function removeUnusedPatterns(project: Project): Project {
  const unused = new Set(unusedPatterns(project).map((p) => p.id));
  if (unused.size === 0) return project;
  return { ...project, patterns: project.patterns.filter((p) => !unused.has(p.id)) };
}

/** Deep copy with fresh pattern + hit ids. */
export function clonePattern(p: Pattern, name = p.name): Pattern {
  return { ...p, id: newId('pat'), name, hits: p.hits.map((h) => ({ ...h, id: newId('h') })) };
}

/**
 * Name for a copy of `name`: "Riff" → "Riff copy" → "Riff copy 2", never "Riff copy copy".
 * Trailing " copy" / " copy N" parts (even several, from older saves) are stripped first, and the first name not already used wins.
 */
export function copyName(project: Project, name: string): string {
  const base = name.replace(/(?: copy(?: \d+)?)+$/, '');
  const taken = new Set(project.patterns.map((p) => p.name));
  if (!taken.has(`${base} copy`)) return `${base} copy`;
  for (let i = 2; ; i++) {
    if (!taken.has(`${base} copy ${i}`)) return `${base} copy ${i}`;
  }
}

function nextPatternName(project: Project): string {
  const taken = new Set(project.patterns.map((p) => p.name));
  for (let i = project.patterns.length + 1; ; i++) {
    if (!taken.has(`Pattern ${i}`)) return `Pattern ${i}`;
  }
}

/** Insert a slot holding `pattern` (added to the library) after `afterIndex`. */
export function insertPatternSlot(project: Project, afterIndex: number, pattern: Pattern): Project {
  const slot: Slot = { id: newId('slot'), patternId: pattern.id, repeats: 1, tempo: null };
  const arrangement = [...project.arrangement];
  arrangement.splice(afterIndex + 1, 0, slot);
  return { ...project, patterns: [...project.patterns, pattern], arrangement };
}

/** New empty pattern after `afterIndex`, inheriting meter/grid from that slot's pattern. */
export function addSlot(project: Project, afterIndex: number): Project {
  const template = findPattern(project, slotAt(project, afterIndex).patternId);
  const pattern: Pattern = {
    ...createPattern(nextPatternName(project)),
    timeSignature: template.timeSignature,
    subdivision: template.subdivision,
  };
  return insertPatternSlot(project, afterIndex, pattern);
}

/** Append empty bars (like [+] on the last bar) until slot `index` exists. */
export function ensureSlots(project: Project, index: number): Project {
  if (!Number.isInteger(index) || index < 0) throw new Error(`ensureSlots: bad index ${index}`);
  let p = project;
  while (p.arrangement.length <= index) p = addSlot(p, p.arrangement.length - 1);
  return p;
}

/** Independent copy of a slot's pattern, inserted after it with the same repeats/tempo. */
export function duplicateSlot(project: Project, index: number): Project {
  const slot = slotAt(project, index);
  const source = findPattern(project, slot.patternId);
  const copy = clonePattern(source, copyName(project, source.name));
  const next = insertPatternSlot(project, index, copy);
  return {
    ...next,
    arrangement: next.arrangement.map((s, i) => (i === index + 1 ? { ...s, repeats: slot.repeats, tempo: slot.tempo } : s)),
  };
}

export function deleteSlot(project: Project, index: number): Project {
  slotAt(project, index);
  if (project.arrangement.length === 1) throw new Error('Cannot delete the only bar in the song');
  return withArrangement(project, project.arrangement.filter((_, i) => i !== index));
}

/** Which bar to select after deleting bar `removed`: the same bar if it survives (shifted left
 *  when the removed one came before it), else the one before the removed bar. */
export function selectionAfterDelete(selected: number, removed: number): number {
  if (removed < selected) return selected - 1;
  if (removed === selected) return Math.max(0, selected - 1);
  return selected;
}

/** Rename the pattern song bar `index` plays (every bar sharing that pattern shows the new name). */
export function renameSlotPattern(project: Project, index: number, name: string): Project {
  return renamePattern(project, slotAt(project, index).patternId, name);
}

export function moveSlot(project: Project, index: number, delta: -1 | 1): Project {
  slotAt(project, index);
  const to = index + delta;
  if (to < 0 || to >= project.arrangement.length) return project;
  const arrangement = [...project.arrangement];
  [arrangement[index], arrangement[to]] = [arrangement[to], arrangement[index]];
  return { ...project, arrangement };
}

function updateSlot(project: Project, index: number, fn: (s: Slot) => Slot): Project {
  const slot = slotAt(project, index);
  const next = fn(slot);
  if (next === slot) return project;
  return { ...project, arrangement: project.arrangement.map((s, i) => (i === index ? next : s)) };
}

export function setSlotRepeats(project: Project, index: number, repeats: number): Project {
  if (!Number.isFinite(repeats)) throw new Error(`setSlotRepeats: invalid value ${repeats}`);
  const r = Math.max(1, Math.min(MAX_REPEATS, Math.round(repeats)));
  return updateSlot(project, index, (s) => (s.repeats === r ? s : { ...s, repeats: r }));
}

/** null = inherit the previous tempo. */
export function setSlotTempo(project: Project, index: number, bpm: number | null): Project {
  if (bpm !== null && !Number.isFinite(bpm)) throw new Error(`setSlotTempo: invalid bpm ${bpm}`);
  const t = bpm === null ? null : Math.max(20, Math.min(400, Math.round(bpm)));
  return updateSlot(project, index, (s) => (s.tempo === t ? s : { ...s, tempo: t }));
}

/** Point a slot at an existing library pattern (linking). Orphaned patterns are dropped. */
export function setSlotPattern(project: Project, index: number, patternId: string): Project {
  findPattern(project, patternId);
  const slot = slotAt(project, index);
  if (slot.patternId === patternId) return project;
  return withArrangement(project, project.arrangement.map((s, i) => (i === index ? { ...s, patternId } : s)));
}

export function renamePattern(project: Project, patternId: string, name: string): Project {
  const p = findPattern(project, patternId);
  const trimmed = name.trim() || p.name;
  if (trimmed === p.name) return project;
  return { ...project, patterns: project.patterns.map((x) => (x.id === patternId ? { ...x, name: trimmed } : x)) };
}

/** Replace a pattern's meter/grid/hits (presets). Keeps id and name. */
export function replacePatternContent(
  project: Project,
  patternId: string,
  content: Pick<Pattern, 'timeSignature' | 'subdivision' | 'hits'>,
): Project {
  findPattern(project, patternId);
  return {
    ...project,
    patterns: project.patterns.map((p) => (p.id === patternId ? { ...p, ...content } : p)),
  };
}

export type FillMode = 'all' | 'even' | 'odd' | 'quarters' | 'clear';

export const FILL_LABELS: Record<FillMode, string> = {
  all: 'every step',
  even: 'every 2nd (on the beat)',
  odd: 'every 2nd (off the beat)',
  quarters: 'quarter notes',
  clear: 'clear row',
};

export function fillSteps(pattern: Pattern, mode: FillMode): number[] {
  const n = stepCountOf(pattern);
  const tps = TICKS_PER_STEP[pattern.subdivision];
  const all = Array.from({ length: n }, (_, i) => i);
  switch (mode) {
    case 'all': return all;
    case 'even': return all.filter((s) => s % 2 === 0);
    case 'odd': return all.filter((s) => s % 2 === 1);
    case 'quarters': return all.filter((s) => (s * tps) % PPQ === 0);
    case 'clear': return [];
  }
}

/**
 * Set a row to exactly the fill's steps. Existing hits on those steps keep their velocity/timing
 * (so accent patterns survive); new hits use the Normal tier; other steps are cleared.
 */
export function fillRow(project: Project, patternId: string, trackId: string, mode: FillMode): Project {
  if (!project.tracks.some((t) => t.id === trackId)) throw new Error(`fillRow: unknown track ${trackId}`);
  const pattern = findPattern(project, patternId);
  const keep = new Set(fillSteps(pattern, mode));
  const others = pattern.hits.filter((h) => h.trackId !== trackId);
  const row = pattern.hits.filter((h) => h.trackId === trackId && keep.has(h.stepIndex));
  const have = new Set(row.map((h) => h.stepIndex));
  const added = [...keep].filter((s) => !have.has(s)).map((s) => ({
    id: newId('h'), trackId, stepIndex: s, velocity: VELOCITY.normal, microTimingOffset: 0,
  }));
  const rowBefore = pattern.hits.length - others.length;
  if (added.length === 0 && row.length === rowBefore) return project;
  return {
    ...project,
    patterns: project.patterns.map((p) => (p.id === patternId ? { ...p, hits: [...others, ...row, ...added] } : p)),
  };
}
