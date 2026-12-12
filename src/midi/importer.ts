/**
 * .mid → Project (SPEC §8). Keeps feel: each note snaps to the nearest step of its bar's grid and the
 * remainder is stored as microTimingOffset, so export → import → export reproduces the same ticks.
 */
import { Midi } from '@tonejs/midi';
import type { Hit, Pattern, Project, Slot, Subdivision, TimeSignature, Track } from '../types/sequencer';
import { clampVelocity, newId } from '../logic/project';
import { barTicks, PPQ, stepsCount, TICKS_PER_STEP } from '../logic/timing';

export interface ImportResult {
  project: Project;
  noteCount: number;
  barCount: number;
  /** MIDI note numbers that got their own (silent-preview) rows. */
  unmapped: number[];
  warnings: string[];
}

interface RawNote { tick: number; midi: number; velocity: number }
interface Bar { start: number; ts: TimeSignature; length: number }

/** Grids tried coarse → fine; a bar takes the coarsest one whose residuals all stay within ¼ step (the humanizer's drift cap), so humanized exports re-import on their own grid. */
const GRID_ORDER: Subdivision[] = ['16', '16T', '32', '32T', '8'];

export function chooseSubdivision(ts: TimeSignature, offsets: number[]): Subdivision {
  const valid = GRID_ORDER.filter((s) => stepsCount(ts, s) !== null);
  if (valid.length === 0) throw new Error(`No grid fits ${ts.join('/')}`);
  const maxResidual = (s: Subdivision) => {
    const tps = TICKS_PER_STEP[s];
    return offsets.reduce((m, t) => Math.max(m, Math.abs(t - Math.round(t / tps) * tps)), 0);
  };
  const fit = valid.find((s) => maxResidual(s) <= TICKS_PER_STEP[s] / 4);
  if (fit) return fit;
  return valid.reduce((best, s) => (maxResidual(s) < maxResidual(best) ? s : best));
}

function buildBars(timeSigs: { tick: number; ts: TimeSignature }[], endTick: number, warnings: string[]): Bar[] {
  const bars: Bar[] = [];
  let ts: TimeSignature = timeSigs[0]?.tick === 0 ? timeSigs[0].ts : [4, 4];
  let start = 0;
  let next = timeSigs.findIndex((t) => t.tick > 0);
  do {
    while (next !== -1 && next < timeSigs.length && timeSigs[next].tick <= start) {
      if (timeSigs[next].tick < start) {
        warnings.push(`Meter change to ${timeSigs[next].ts.join('/')} falls mid-bar; applied at the next bar line.`);
      }
      ts = timeSigs[next].ts;
      next++;
    }
    const length = barTicks(ts);
    bars.push({ start, ts, length });
    start += length;
  } while (start <= endTick);
  return bars;
}

export function importMidi(bytes: ArrayBuffer | Uint8Array, base: Project, fileName = 'Imported'): ImportResult {
  let midi: Midi;
  try {
    midi = new Midi(bytes);
  } catch (err) {
    throw new Error(`Could not read MIDI file: ${err instanceof Error ? err.message : String(err)}`);
  }
  const scale = PPQ / midi.header.ppq;
  const warnings: string[] = [];

  const notes: RawNote[] = midi.tracks
    .flatMap((t) => t.notes)
    .map((n) => ({ tick: Math.round(n.ticks * scale), midi: n.midi, velocity: clampVelocity(Math.round(n.velocity * 127)) }))
    .sort((a, b) => a.tick - b.tick || a.midi - b.midi);
  if (notes.length === 0) throw new Error('This MIDI file has no notes.');

  const timeSigs = midi.header.timeSignatures
    .map((t) => ({ tick: Math.round(t.ticks * scale), ts: [t.timeSignature[0], t.timeSignature[1]] as TimeSignature }))
    .sort((a, b) => a.tick - b.tick);
  for (const t of timeSigs) {
    if (barTicks(t.ts) % 1 !== 0 || t.ts[0] < 1) throw new Error(`Unsupported time signature ${t.ts.join('/')}`);
  }
  const tempos = midi.header.tempos
    .map((t) => ({ tick: Math.round(t.ticks * scale), bpm: Math.round(t.bpm) }))
    .sort((a, b) => a.tick - b.tick);

  const bars = buildBars(timeSigs, notes[notes.length - 1].tick, warnings);

  // Tracks: map by note number; unknown notes get appended silent-preview rows.
  const tracks: Track[] = base.tracks.map((t) => ({ ...t }));
  const byNote = new Map<number, Track>();
  for (const t of tracks) if (!byNote.has(t.midiNote)) byNote.set(t.midiNote, t);
  const unmapped: number[] = [];
  for (const n of notes) {
    if (byNote.has(n.midi)) continue;
    const t: Track = { id: `note-${n.midi}`, name: `Note ${n.midi}`, midiNote: n.midi, mute: false, solo: false, hidden: false, sampleKey: '' };
    tracks.push(t);
    byNote.set(n.midi, t);
    unmapped.push(n.midi);
  }

  // Assign notes to the bar that contains them, pick each bar's grid, then snap.
  const perBar: RawNote[][] = bars.map(() => []);
  let b = 0;
  for (const n of notes) {
    while (b + 1 < bars.length && n.tick >= bars[b + 1].start) b++;
    perBar[b].push(n);
  }
  const subs = bars.map((bar, i) => chooseSubdivision(bar.ts, perBar[i].map((n) => n.tick - bar.start)));
  const hitsPerBar: Hit[][] = bars.map(() => []);
  perBar.forEach((list, i) => {
    for (const n of list) {
      const tps = TICKS_PER_STEP[subs[i]];
      const count = bars[i].length / tps;
      let bi = i;
      let step = Math.round((n.tick - bars[i].start) / tps);
      if (step >= count) {
        // Rounds past the bar end: step 0 of the next bar (adding one if needed).
        bi = i + 1;
        if (bi === bars.length) {
          bars.push({ start: bars[i].start + bars[i].length, ts: bars[i].ts, length: bars[i].length });
          subs.push(subs[i]);
          hitsPerBar.push([]);
        }
        step = 0;
      }
      hitsPerBar[bi].push({
        id: newId('h'),
        trackId: byNote.get(n.midi)!.id,
        stepIndex: step,
        velocity: n.velocity,
        microTimingOffset: n.tick - (bars[bi].start + step * TICKS_PER_STEP[subs[bi]]),
      });
    }
  });

  // Tempo per bar: last tempo event at or before the bar start; mid-bar changes apply from that bar.
  const tempoAt = (bar: Bar, nextStart: number) => {
    let bpm = tempos[0]?.tick === 0 ? tempos[0].bpm : 120;
    for (const t of tempos) {
      if (t.tick <= bar.start) bpm = t.bpm;
      else if (t.tick < nextStart) {
        bpm = t.bpm;
        warnings.push(`Tempo change to ${t.bpm} BPM falls mid-bar; applied from the start of that bar.`);
      }
    }
    return bpm;
  };

  const patterns: Pattern[] = [];
  const arrangement: Slot[] = [];
  let lastKey = '';
  let lastTempo = -1;
  const projectTempo = tempoAt(bars[0], bars[1]?.start ?? Infinity);
  bars.forEach((bar, i) => {
    const bpm = tempoAt(bar, bars[i + 1]?.start ?? Infinity);
    const hits = hitsPerBar[i];
    const key = JSON.stringify([bar.ts, subs[i], hits.map((h) => [h.trackId, h.stepIndex, h.velocity, h.microTimingOffset]).sort()]);
    const prev = arrangement[arrangement.length - 1];
    if (prev && key === lastKey && bpm === lastTempo) {
      prev.repeats += 1; // identical consecutive bar → repeat
      return;
    }
    const pattern: Pattern = { id: newId('pat'), name: `Bar ${i + 1}`, timeSignature: bar.ts, subdivision: subs[i], humanize: null, hits };
    patterns.push(pattern);
    arrangement.push({ id: newId('slot'), patternId: pattern.id, repeats: 1, tempo: bpm === (lastTempo === -1 ? projectTempo : lastTempo) ? null : bpm });
    lastKey = key;
    lastTempo = bpm;
  });

  const title = midi.header.name?.trim() || fileName.replace(/\.midi?$/i, '');
  const project: Project = { ...base, title, tempo: projectTempo, humanize: null, tracks, patterns, arrangement };
  return { project, noteCount: notes.length, barCount: bars.length, unmapped, warnings: [...new Set(warnings)] };
}
