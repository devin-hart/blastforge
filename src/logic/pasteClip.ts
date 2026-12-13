/**
 * Insert an imported MIDI clip (e.g. pasted from REAPER) after a bar of the current song, keeping the
 * rest of the song as it was: its tempos, its other bars, and every pattern.
 */
import type { Project } from '../types/sequencer';
import { effectiveTempo } from './render';

export interface InsertedClip {
  project: Project;
  /** Slot index of the first inserted bar. */
  first: number;
  /** Number of bars (slots) inserted. */
  count: number;
}

/**
 * `imported` must come from `importMidi(bytes, project, …)`, so its tracks are `project`'s tracks plus any
 * rows added for unmapped notes. The clip's bars go in after slot `afterIndex`; the clip plays at its own
 * tempo, and the bar after it keeps the tempo it had before.
 */
export function insertClip(project: Project, imported: Project, afterIndex: number, name: string): InsertedClip {
  if (!project.arrangement[afterIndex]) throw new Error(`insertClip: bar ${afterIndex + 1} does not exist`);
  if (imported.arrangement.length === 0) throw new Error('insertClip: the clip has no bars');
  const known = new Set(project.tracks.map((t) => t.id));
  for (const t of project.tracks) {
    if (!imported.tracks.some((u) => u.id === t.id)) throw new Error(`insertClip: clip is missing track ${t.id}`);
  }

  const label = name.trim() || 'Pasted clip';
  const patterns = imported.patterns.map((p, i) => ({ ...p, name: imported.patterns.length === 1 ? label : `${label} ${i + 1}` }));
  const before = effectiveTempo(project, afterIndex);
  const slots = imported.arrangement.map((s, i) => (i === 0 ? { ...s, tempo: imported.tempo === before ? null : imported.tempo } : { ...s }));

  const arrangement = [...project.arrangement];
  arrangement.splice(afterIndex + 1, 0, ...slots);
  let next: Project = {
    ...project,
    // Keep the current rows (mute/solo state included) and add any rows the clip needed.
    tracks: [...project.tracks, ...imported.tracks.filter((t) => !known.has(t.id))],
    patterns: [...project.patterns, ...patterns],
    arrangement,
  };

  // The bar after the clip used to inherit `before`; pin it if the clip left a different tempo in force.
  const after = afterIndex + 1 + slots.length;
  const following = next.arrangement[after];
  if (following && following.tempo === null && effectiveTempo(next, after) !== before) {
    next = { ...next, arrangement: next.arrangement.map((s, i) => (i === after ? { ...s, tempo: before } : s)) };
  }
  return { project: next, first: afterIndex + 1, count: slots.length };
}
