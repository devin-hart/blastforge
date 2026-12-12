/**
 * Web Audio sample player + lookahead scheduler (SPEC §6).
 * A 25 ms timer schedules every note falling in the next 100 ms against AudioContext.currentTime,
 * so playback timing never depends on JS timer accuracy. The project is re-rendered on every tick,
 * so edits made during playback are heard on the next pass.
 */
import { HARD_LAYER_MIN_VELOCITY, LAYERED_SAMPLES } from '../data/drumMaps';
import type { Project, RenderedNote } from '../types/sequencer';
import {
  locateTick, renderProject, secondsToTick, tickToSeconds, type RenderOptions, type SlotSpan,
} from '../logic/render';

const LOOKAHEAD_MS = 25;
const SCHEDULE_AHEAD_S = 0.1;
const START_DELAY_S = 0.06;
const MASTER_GAIN = 0.8;

export const SAMPLE_FILES = [
  'kick_hard', 'kick_soft', 'snare_hard', 'snare_soft',
  'tom_high', 'tom_mid', 'tom_floor',
  'hat_closed', 'hat_pedal', 'hat_open',
  'ride', 'ride_bell', 'china', 'crash', 'crash2', 'splash',
];

/** Per-sample level trims in dB, measured from the generated files (quiet ride/crash2/splash/pedal). */
const TRIM_DB: Record<string, number> = { ride: 9, crash2: 3, splash: 6, hat_pedal: 4 };

const CHOKERS = new Set(['hat_closed', 'hat_pedal']);
const CHOKED = 'hat_open';

interface Voice {
  src: AudioBufferSourceNode;
  gain: GainNode;
  start: number;
}

export function sampleFor(sampleKey: string, velocity: number): string {
  if (!LAYERED_SAMPLES.has(sampleKey)) return sampleKey;
  return `${sampleKey}_${velocity >= HARD_LAYER_MIN_VELOCITY ? 'hard' : 'soft'}`;
}

export function velocityGain(sampleKey: string, velocity: number): number {
  const v = velocity / 127;
  // Layered samples already carry dynamics; scale less.
  return LAYERED_SAMPLES.has(sampleKey) ? 0.55 + 0.45 * v : 0.15 + 0.85 * v ** 1.5;
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private loadPromise: Promise<void> | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private getProject: (() => Project) | null = null;
  private getOptions: () => RenderOptions = () => ({});
  private slots: SlotSpan[] = [];
  private modeKey = '';
  private loopStart = 0;
  private loopDur = 0;
  private cursor = 0;
  private tempos: { tick: number; bpm: number }[] = [];
  private openHats: Voice[] = [];
  /** Called when playback fails (playback is stopped first). */
  onError: (err: Error) => void = (err) => console.error(err);

  /** Create/resume the context and start loading samples. Call from a user gesture. */
  unlock(): Promise<void> {
    if (!this.ctx) {
      this.ctx = new AudioContext({ latencyHint: 'interactive' });
      this.master = this.ctx.createGain();
      this.master.gain.value = MASTER_GAIN;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    if (!this.loadPromise) this.loadPromise = this.loadSamples(this.ctx);
    return this.loadPromise;
  }

  private async loadSamples(ctx: AudioContext): Promise<void> {
    const base = `${import.meta.env.BASE_URL}samples/`;
    await Promise.all(
      SAMPLE_FILES.map(async (key) => {
        const res = await fetch(`${base}${key}.ogg`);
        if (!res.ok) throw new Error(`AudioEngine: failed to fetch sample ${key} (HTTP ${res.status})`);
        try {
          this.buffers.set(key, await ctx.decodeAudioData(await res.arrayBuffer()));
        } catch (err) {
          throw new Error(`AudioEngine: could not decode sample ${key}.ogg: ${String(err)}`);
        }
      }),
    );
  }

  get isPlaying(): boolean {
    return this.timer !== null;
  }

  /** `getOptions` is read every scheduler tick, so switching loop-bar/song mode applies live. */
  async play(getProject: () => Project, getOptions: () => RenderOptions = () => ({})): Promise<void> {
    await this.unlock();
    const ctx = this.ctx!;
    this.stop();
    this.getProject = getProject;
    this.getOptions = getOptions;
    this.modeKey = '';
    this.loopStart = ctx.currentTime + START_DELAY_S;
    this.cursor = this.loopStart;
    this.loopDur = 0;
    this.timer = setInterval(() => this.safeTick(), LOOKAHEAD_MS);
    this.safeTick();
  }

  stop(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    this.getProject = null;
    const now = this.ctx?.currentTime ?? 0;
    for (const v of this.openHats) v.gain.gain.setTargetAtTime(0, now, 0.02);
    this.openHats = [];
  }

  /** Current position (output-latency compensated): tick within the loop + the loop's slot layout. */
  position(): { tick: number; slots: SlotSpan[] } | null {
    if (!this.ctx || this.timer === null || this.loopDur <= 0) return null;
    const heard = this.ctx.currentTime - (this.ctx.outputLatency || 0);
    const into = heard - this.loopStart;
    if (into < 0) return null;
    return { tick: secondsToTick(into % this.loopDur, this.tempos), slots: this.slots };
  }

  private safeTick(): void {
    try {
      this.tick();
    } catch (err) {
      this.stop();
      this.onError(err instanceof Error ? err : new Error(String(err)));
    }
  }

  private tick(): void {
    const ctx = this.ctx;
    const getProject = this.getProject;
    if (!ctx || !getProject) return;
    const project = getProject();
    const options = this.getOptions();
    const rendered = renderProject(project, { ...options, audibleOnly: true });
    const dur = rendered.totalSeconds;
    if (dur <= 0) return;
    const modeKey = String(options.slotIndex ?? 'song');
    if (this.loopDur > 0 && modeKey !== this.modeKey) {
      // Loop bar ↔ song (or a different bar): continue from the same musical position if it exists
      // in the new loop, else from the new loop's start.
      this.loopStart = this.cursor - tickToSeconds(this.carryTick(rendered.slots), rendered.tempos);
    } else if (this.loopDur > 0 && dur !== this.loopDur) {
      // Tempo/length changed mid-play: keep the same relative loop position.
      // Anchor at the schedule cursor (not currentTime): notes up to the cursor are already queued
      // at the old tempo, so the new tempo must continue from exactly there.
      const frac = ((this.cursor - this.loopStart) / this.loopDur) % 1;
      this.loopStart = this.cursor - Math.max(0, frac) * dur;
    }
    this.loopDur = dur;
    this.tempos = rendered.tempos;
    this.slots = rendered.slots;
    this.modeKey = modeKey;

    const sampleKeys = new Map(project.tracks.map((t) => [t.id, t.sampleKey]));
    const horizon = ctx.currentTime + SCHEDULE_AHEAD_S;
    const firstLoop = Math.floor((this.cursor - this.loopStart) / dur) - 1;
    const lastLoop = Math.floor((horizon - this.loopStart) / dur) + 1;
    for (let k = Math.max(0, firstLoop); k <= lastLoop; k++) {
      const offset = this.loopStart + k * dur;
      for (const note of rendered.notes) {
        const t = offset + note.time;
        if (t >= this.cursor && t < horizon) this.trigger(note, sampleKeys.get(note.trackId) ?? '', t);
      }
    }
    this.cursor = horizon;
  }

  /** Tick in the new loop that matches the cursor's position in the old loop. */
  private carryTick(newSlots: SlotSpan[]): number {
    const oldTick = secondsToTick(((this.cursor - this.loopStart) % this.loopDur + this.loopDur) % this.loopDur, this.tempos);
    const at = locateTick(this.slots, oldTick);
    const target = at && newSlots.find((s) => s.slotIndex === at.slotIndex);
    if (!at || !target) return 0;
    return target.startTick + Math.min(at.repeatIndex, target.repeats - 1) * target.barTicks + at.tickInBar;
  }

  private trigger(note: RenderedNote, sampleKey: string, when: number): void {
    const ctx = this.ctx!;
    const key = sampleFor(sampleKey, note.velocity);
    const buffer = this.buffers.get(key);
    if (!buffer) throw new Error(`AudioEngine: no sample loaded for "${key}" (track ${note.trackId})`);

    if (CHOKERS.has(sampleKey)) {
      for (const v of this.openHats) {
        if (v.start < when) v.gain.gain.setTargetAtTime(0, when, 0.012);
      }
      this.openHats = this.openHats.filter((v) => v.start >= when);
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.value = velocityGain(sampleKey, note.velocity) * 10 ** ((TRIM_DB[key] ?? 0) / 20);
    src.connect(gain).connect(this.master!);
    src.start(when);

    if (sampleKey === CHOKED) {
      const voice = { src, gain, start: when };
      this.openHats.push(voice);
      src.onended = () => {
        this.openHats = this.openHats.filter((v) => v !== voice);
      };
    }
  }
}
