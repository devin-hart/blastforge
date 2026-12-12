import type { DrumMap, Track } from '../types/sequencer';

/** Top-to-bottom row order, GM note numbers (SPEC §3.1). */
const TRACK_DEFS: Array<[id: string, name: string, note: number, sampleKey: string]> = [
  ['china', 'China', 52, 'china'],
  ['crash', 'Crash', 49, 'crash'],
  ['crash2', 'Crash 2', 57, 'crash2'],
  ['splash', 'Splash', 55, 'splash'],
  ['ride', 'Ride', 51, 'ride'],
  ['ride_bell', 'Ride Bell', 53, 'ride_bell'],
  ['hat_open', 'Hi-Hat Open', 46, 'hat_open'],
  ['hat_closed', 'Hi-Hat Closed', 42, 'hat_closed'],
  ['hat_pedal', 'Hi-Hat Pedal', 44, 'hat_pedal'],
  ['tom_high', 'High Tom', 48, 'tom_high'],
  ['tom_mid', 'Mid Tom', 45, 'tom_mid'],
  ['tom_floor', 'Floor Tom', 41, 'tom_floor'],
  ['snare', 'Snare', 38, 'snare'],
  ['kick', 'Kick', 36, 'kick'],
];

export const GM_MAP: DrumMap = {
  id: 'gm',
  name: 'General MIDI',
  notes: Object.fromEntries(TRACK_DEFS.map(([id, , note]) => [id, note])),
};

export const DRUM_MAPS: Record<string, DrumMap> = { gm: GM_MAP };

export function defaultTracks(map: DrumMap = GM_MAP): Track[] {
  return TRACK_DEFS.map(([id, name, note, sampleKey]) => ({
    id,
    name,
    midiNote: map.notes[id] ?? note,
    mute: false,
    solo: false,
    hidden: false,
    sampleKey,
  }));
}

/** Tracks whose sampleKey resolves to `${key}_hard` / `${key}_soft` by velocity. */
export const LAYERED_SAMPLES = new Set(['kick', 'snare']);
export const HARD_LAYER_MIN_VELOCITY = 100;
