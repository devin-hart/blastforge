/**
 * Non-destructive humanizer (SPEC §5). Offsets are derived, never stored:
 * hash(seed, slotIndex, repeatIndex, hit content) → clipped Gaussian (σ = limit / 2). Keys use positions and
 * hit content (track, step, offset), never generated ids, so share links / backups reproduce the same feel.
 */
import type { Hit, HumanizeParams, Pattern, Project } from '../types/sequencer';
import { PPQ, TICKS_PER_STEP } from './timing';

export const ACCENT_THRESHOLD = 115;
export const ACCENT_VELOCITY_LIMIT = 3;
/** Flam Guard: hits on one step share a drift, plus up to ±4 ms each (≤ 8 ms apart: loose, never a flam). */
export const FLAM_GUARD_SPREAD_MS = 4;

/** velocityVariance in velocity units; timingDrift and bias in milliseconds (same feel at any tempo). */
export const HUMANIZE_LIMITS = { velocityVariance: 25, timingDrift: 15, bias: 10 } as const;

export function newSeed(): number {
  return Math.floor(Math.random() * 0x7fffffff);
}

export function defaultHumanize(seed = newSeed()): HumanizeParams {
  return { seed, velocityVariance: 10, protectAccents: true, timingDrift: 8, bias: 0, flamGuard: true, lockRepeats: false };
}

/** FNV-1a 32-bit. */
function hashString(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Deterministic uniform in (0, 1) for a key. */
function uniform(key: string): number {
  let t = (hashString(key) + 0x6d2b79f5) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return (((t ^ (t >>> 14)) >>> 0) + 0.5) / 4294967297;
}

/** Deterministic Gaussian with σ = limit / 2, clipped to ±limit, rounded to an integer. */
export function clippedGaussian(key: string, limit: number): number {
  if (limit <= 0) return 0;
  const z = Math.sqrt(-2 * Math.log(uniform(`${key}|a`))) * Math.cos(2 * Math.PI * uniform(`${key}|b`));
  const v = Math.round((z * limit) / 2);
  return Math.max(-limit, Math.min(limit, v)) || 0; // avoid -0
}

export function msToTicks(ms: number, bpm: number): number {
  return Math.round((ms * bpm * PPQ) / 60000);
}

/** Largest drift any grid allows: ¼ of a step, in ticks. */
export function driftCapTicks(pattern: Pattern): number {
  return Math.floor(TICKS_PER_STEP[pattern.subdivision] / 4);
}

/** Effective drift limit in ticks: the setting (ms) at this tempo, never more than ¼ of a step. */
export function driftLimit(params: HumanizeParams, pattern: Pattern, bpm: number): number {
  return Math.min(msToTicks(params.timingDrift, bpm), driftCapTicks(pattern));
}

/** Pattern settings win over song settings. */
export function paramsFor(project: Project, pattern: Pattern): HumanizeParams | null {
  return pattern.humanize ?? project.humanize;
}

export interface HumanizeOffset {
  tick: number;
  velocity: number;
}

export interface HitContext {
  slotIndex: number;
  repeatIndex: number;
  /** Tempo the hit plays at (converts the ms settings to ticks). */
  bpm: number;
}

export function humanizeHit(params: HumanizeParams, pattern: Pattern, hit: Hit, ctx: HitContext): HumanizeOffset {
  const rep = params.lockRepeats ? 0 : ctx.repeatIndex;
  const base = `${params.seed}|${ctx.slotIndex}|${rep}`;
  const key = `${hit.trackId}@${hit.stepIndex}${hit.microTimingOffset ? `~${hit.microTimingOffset}` : ''}`;

  const vLimit = params.protectAccents && hit.velocity >= ACCENT_THRESHOLD
    ? Math.min(params.velocityVariance, ACCENT_VELOCITY_LIMIT)
    : params.velocityVariance;
  const velocity = clippedGaussian(`${base}|${key}|v`, vLimit);

  const limit = driftLimit(params, pattern, ctx.bpm);
  let drift: number;
  if (params.flamGuard) {
    // Everything on this step moves together, and each drum drifts a little on its own (like limbs
    // that are never perfectly in sync). All hits of one drum on a step share that shift, so a
    // deliberate flam (grace note + main hit) keeps its exact spacing.
    const shared = clippedGaussian(`${base}|step${hit.stepIndex}|t`, limit);
    const jitter = clippedGaussian(`${base}|${hit.trackId}@${hit.stepIndex}|j`, Math.min(msToTicks(FLAM_GUARD_SPREAD_MS, ctx.bpm), limit));
    drift = Math.max(-limit, Math.min(limit, shared + jitter));
  } else {
    drift = clippedGaussian(`${base}|${key}|t`, limit);
  }
  return { tick: drift + msToTicks(params.bias, ctx.bpm), velocity };
}
