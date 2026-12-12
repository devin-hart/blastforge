import type { Subdivision, TimeSignature } from '../types/sequencer';

export const PPQ = 480;

export const SUBDIVISIONS: Subdivision[] = ['8', '16', '32', '16T', '32T'];

export const TICKS_PER_STEP: Record<Subdivision, number> = {
  '8': 240,
  '16': 120,
  '32': 60,
  '16T': 80,
  '32T': 40,
};

export const SUBDIVISION_LABELS: Record<Subdivision, string> = {
  '8': '8th',
  '16': '16th',
  '32': '32nd',
  '16T': '16th triplet',
  '32T': '32nd triplet',
};

export function barTicks([num, den]: TimeSignature): number {
  return (num * 4 * PPQ) / den;
}

/** Returns null when the subdivision doesn't divide the bar evenly. */
export function stepsCount(ts: TimeSignature, sub: Subdivision): number | null {
  const steps = barTicks(ts) / TICKS_PER_STEP[sub];
  return Number.isInteger(steps) ? steps : null;
}

export function validSubdivisions(ts: TimeSignature): Subdivision[] {
  return SUBDIVISIONS.filter((s) => stepsCount(ts, s) !== null);
}

/** Steps per quarter-note beat (for drawing beat lines). Fractional for some meters. */
export function stepsPerBeat(sub: Subdivision): number {
  return PPQ / TICKS_PER_STEP[sub];
}

export function secondsPerTick(bpm: number): number {
  return 60 / bpm / PPQ;
}
