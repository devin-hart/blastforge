/** Project → Standard MIDI File (Type 1, one drum track on channel 10). SPEC §7. */
import { Midi } from '@tonejs/midi';
import type { Project } from '../types/sequencer';
import { findPattern } from '../logic/project';
import { renderProject } from '../logic/render';
import { PPQ } from '../logic/timing';

export const NOTE_LENGTH_TICKS = 60;
export const DRUM_CHANNEL = 9; // 0-based → MIDI channel 10

export interface ExportOptions {
  excludeMuted?: boolean;
}

export function exportMidi(project: Project, opts: ExportOptions = {}): Uint8Array {
  const midi = new Midi();
  if (midi.header.ppq !== PPQ) {
    throw new Error(`exportMidi: @tonejs/midi PPQ is ${midi.header.ppq}, expected ${PPQ}`);
  }
  midi.header.name = project.title;

  const rendered = renderProject(project, { excludeMuted: opts.excludeMuted });

  for (const t of rendered.tempos) midi.header.tempos.push({ ticks: t.tick, bpm: t.bpm });

  let lastTs = '';
  for (const span of rendered.slots) {
    const ts = findPattern(project, project.arrangement[span.slotIndex].patternId).timeSignature;
    const key = ts.join('/');
    if (key !== lastTs) {
      midi.header.timeSignatures.push({ ticks: span.startTick, timeSignature: [ts[0], ts[1]] });
      lastTs = key;
    }
  }
  midi.header.update();

  const track = midi.addTrack();
  track.name = 'Drums';
  track.channel = DRUM_CHANNEL;
  for (const n of rendered.notes) {
    track.addNote({
      midi: n.midiNote,
      ticks: Math.max(0, n.tick),
      durationTicks: NOTE_LENGTH_TICKS,
      velocity: n.velocity / 127,
    });
  }
  return midi.toArray();
}

export function midiFileName(project: Project): string {
  const base = project.title.trim().replace(/[^\w\- ]+/g, '').replace(/\s+/g, '_') || 'blastforge';
  return `${base}_${project.tempo}bpm.mid`;
}

export function downloadMidi(project: Project, opts: ExportOptions = {}): void {
  const bytes = exportMidi(project, opts);
  const blob = new Blob([bytes as BlobPart], { type: 'audio/midi' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = midiFileName(project);
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
