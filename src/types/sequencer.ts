export type Subdivision = '8' | '16' | '32' | '16T' | '32T';

export type TimeSignature = [numerator: number, denominator: number];

export interface HumanizeParams {
  seed: number;
  velocityVariance: number;
  protectAccents: boolean;
  timingDrift: number;
  bias: number;
  flamGuard: boolean;
  lockRepeats: boolean;
}

export interface Track {
  id: string;
  name: string;
  midiNote: number;
  mute: boolean;
  solo: boolean;
  hidden: boolean;
  sampleKey: string;
}

export interface Hit {
  id: string;
  trackId: string;
  stepIndex: number;
  velocity: number;
  microTimingOffset: number;
}

export interface Pattern {
  id: string;
  name: string;
  timeSignature: TimeSignature;
  subdivision: Subdivision;
  humanize: HumanizeParams | null;
  hits: Hit[];
}

export interface Slot {
  id: string;
  patternId: string;
  repeats: number;
  tempo: number | null;
}

export interface Project {
  version: 1;
  title: string;
  tempo: number;
  ppq: 480;
  drumMapId: string;
  humanize: HumanizeParams | null;
  tracks: Track[];
  patterns: Pattern[];
  arrangement: Slot[];
}

export interface DrumMap {
  id: string;
  name: string;
  /** trackId -> MIDI note number */
  notes: Record<string, number>;
}

/** One playable note, fully resolved (used by audio engine and MIDI export). */
export interface RenderedNote {
  tick: number;
  time: number;
  trackId: string;
  midiNote: number;
  velocity: number;
  slotIndex: number;
  repeatIndex: number;
  stepIndex: number;
}
