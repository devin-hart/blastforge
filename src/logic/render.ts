/**
 * Resolves a project into absolute notes (tick + seconds). Shared by audio playback and MIDI export.
 * Humanize offsets (SPEC §5) are derived here, so playback and export both get them and hits are never modified.
 */
import type { Project, RenderedNote } from '../types/sequencer';
import { humanizeHit, paramsFor } from './humanizer';
import { clampVelocity, findPattern, isAudible, stepCountOf } from './project';
import { secondsPerTick, TICKS_PER_STEP } from './timing';

export interface TempoChange {
  tick: number;
  bpm: number;
}

export interface SlotSpan {
  slotIndex: number;
  startTick: number;
  barTicks: number;
  repeats: number;
}

export interface RenderResult {
  notes: RenderedNote[];
  tempos: TempoChange[];
  slots: SlotSpan[];
  totalTicks: number;
  totalSeconds: number;
}

export interface RenderOptions {
  /** Only include tracks that are audible under mute/solo (playback). Default false (export). */
  audibleOnly?: boolean;
  /** Exclude muted tracks (export option). */
  excludeMuted?: boolean;
  /** Render only this slot (loop-bar playback), starting at tick 0 with its effective tempo. */
  slotIndex?: number;
  /** Render only slots from..to inclusive (loop the bars on screen). Overrides slotIndex. */
  slotRange?: [from: number, to: number];
}

/** Tempo in force at a slot: its own override, else the last override before it, else the project tempo. */
export function effectiveTempo(project: Project, slotIndex: number): number {
  for (let i = slotIndex; i >= 0; i--) {
    const t = project.arrangement[i]?.tempo;
    if (t !== null && t !== undefined) return t;
  }
  return project.tempo;
}

export interface SlotLocation {
  slotIndex: number;
  repeatIndex: number;
  tickInBar: number;
}

/** Which slot/repeat a rendered tick falls in. */
export function locateTick(slots: SlotSpan[], tick: number): SlotLocation | null {
  for (const s of slots) {
    const end = s.startTick + s.barTicks * s.repeats;
    if (tick >= s.startTick && tick < end) {
      const into = tick - s.startTick;
      return { slotIndex: s.slotIndex, repeatIndex: Math.floor(into / s.barTicks), tickInBar: into % s.barTicks };
    }
  }
  return null;
}

/** Converts ticks to seconds over a piecewise-constant tempo map (tempos sorted by tick, first at 0). */
export function tickToSeconds(tick: number, tempos: TempoChange[]): number {
  let seconds = 0;
  for (let i = 0; i < tempos.length; i++) {
    const start = tempos[i].tick;
    if (tick <= start) break;
    const end = i + 1 < tempos.length ? Math.min(tick, tempos[i + 1].tick) : tick;
    seconds += (end - start) * secondsPerTick(tempos[i].bpm);
  }
  // Negative ticks (pre-roll from micro offsets) use the first tempo.
  if (tick < 0) seconds = tick * secondsPerTick(tempos[0].bpm);
  return seconds;
}

export function renderProject(project: Project, opts: RenderOptions = {}): RenderResult {
  const tracks = new Map(project.tracks.map((t) => [t.id, t]));
  const range = opts.slotRange ?? (opts.slotIndex !== undefined ? [opts.slotIndex, opts.slotIndex] : undefined);
  if (range && (!project.arrangement[range[0]] || !project.arrangement[range[1]] || range[0] > range[1])) {
    throw new Error(`renderProject: slot range ${range[0]}–${range[1]} does not exist`);
  }
  const tempos: TempoChange[] = [{ tick: 0, bpm: range ? effectiveTempo(project, range[0]) : project.tempo }];
  const slots: SlotSpan[] = [];
  const raw: Omit<RenderedNote, 'time'>[] = [];
  let cursor = 0;

  project.arrangement.forEach((slot, slotIndex) => {
    if (range && (slotIndex < range[0] || slotIndex > range[1])) return;
    const pattern = findPattern(project, slot.patternId);
    const tps = TICKS_PER_STEP[pattern.subdivision];
    const humanize = paramsFor(project, pattern);
    const bpm = effectiveTempo(project, slotIndex);
    const bar = stepCountOf(pattern) * tps;
    // In a range, the first slot's tempo is already in tempos[0] (effectiveTempo).
    if (slot.tempo !== null && (!range || slotIndex > range[0])) {
      if (cursor === 0) tempos[0] = { tick: 0, bpm: slot.tempo };
      else if (tempos[tempos.length - 1].bpm !== slot.tempo) tempos.push({ tick: cursor, bpm: slot.tempo });
    }
    slots.push({ slotIndex, startTick: cursor, barTicks: bar, repeats: slot.repeats });
    for (let r = 0; r < slot.repeats; r++) {
      const barStart = cursor + r * bar;
      for (const hit of pattern.hits) {
        const track = tracks.get(hit.trackId);
        if (!track) throw new Error(`renderProject: hit ${hit.id} references unknown track ${hit.trackId}`);
        if (opts.audibleOnly && !isAudible(track, project.tracks)) continue;
        if (opts.excludeMuted && track.mute) continue;
        const h = humanize ? humanizeHit(humanize, pattern, hit, { slotIndex, repeatIndex: r, bpm }) : { tick: 0, velocity: 0 };
        raw.push({
          tick: barStart + hit.stepIndex * tps + hit.microTimingOffset + h.tick,
          trackId: hit.trackId,
          midiNote: track.midiNote,
          velocity: clampVelocity(hit.velocity + h.velocity),
          slotIndex,
          repeatIndex: r,
          stepIndex: hit.stepIndex,
        });
      }
    }
    cursor += bar * slot.repeats;
  });

  raw.sort((a, b) => a.tick - b.tick);
  const notes = raw.map((n) => ({ ...n, time: tickToSeconds(n.tick, tempos) }));
  return { notes, tempos, slots, totalTicks: cursor, totalSeconds: tickToSeconds(cursor, tempos) };
}

/** Inverse of tickToSeconds. */
export function secondsToTick(seconds: number, tempos: TempoChange[]): number {
  let elapsed = 0;
  for (let i = 0; i < tempos.length; i++) {
    const spt = secondsPerTick(tempos[i].bpm);
    const next = tempos[i + 1];
    if (next) {
      const span = (next.tick - tempos[i].tick) * spt;
      if (seconds < elapsed + span) return tempos[i].tick + (seconds - elapsed) / spt;
      elapsed += span;
    } else {
      return tempos[i].tick + (seconds - elapsed) / spt;
    }
  }
  return 0;
}
