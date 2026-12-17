import { useEffect, useRef, useState } from 'preact/hooks';
import { AudioEngine } from '../audio/engine';
import type { Store } from '../logic/history';
import { findPattern } from '../logic/project';
import type { Project } from '../types/sequencer';
import { locateTick } from '../logic/render';
import { TICKS_PER_STEP } from '../logic/timing';

export interface Playhead {
  slotIndex: number;
  step: number;
}

interface Options {
  store: Store;
  /** Read every scheduler tick: loop these slots (inclusive), or null for the whole song. */
  loopRange: () => [number, number] | null;
  /** Called when song playback moves into another slot (for follow). */
  onSlotChange: (slotIndex: number) => void;
  onError: (message: string) => void;
}

const engine = new AudioEngine();
let audioUnlocked = false;

export function usePlayback({ store, loopRange, onSlotChange, onError }: Options) {
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [playhead, setPlayhead] = useState<Playhead | null>(null);
  /** Key of the preset being previewed (engine is looping a throwaway project), or null. */
  const [previewing, setPreviewing] = useState<string | null>(null);
  const cb = useRef({ loopRange, onSlotChange, onError });
  cb.current = { loopRange, onSlotChange, onError };

  engine.onError = (err) => {
    setPlaying(false);
    setPreviewing(null);
    cb.current.onError(err.message);
  };

  useEffect(() => {
    if (!playing) {
      setPlayhead(null);
      return;
    }
    let raf = 0;
    let lastSlot = -1;
    const frame = () => {
      const pos = engine.position();
      const at = pos && locateTick(pos.slots, pos.tick);
      const project = store.get();
      const slot = at && project.arrangement[at.slotIndex];
      if (at && slot) {
        const tps = TICKS_PER_STEP[findPattern(project, slot.patternId).subdivision];
        setPlayhead((prev) => {
          const step = Math.floor(at.tickInBar / tps);
          return prev && prev.slotIndex === at.slotIndex && prev.step === step ? prev : { slotIndex: at.slotIndex, step };
        });
        if (at.slotIndex !== lastSlot) {
          lastSlot = at.slotIndex;
          if (cb.current.loopRange() === null) cb.current.onSlotChange(at.slotIndex);
        }
      } else {
        setPlayhead(null);
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [playing, store]);

  /** Create the AudioContext and start loading samples on the first user gesture. */
  const unlock = () => {
    if (audioUnlocked) return;
    audioUnlocked = true;
    setLoading(true);
    engine.unlock().then(
      () => setLoading(false),
      (err) => { setLoading(false); cb.current.onError(String(err instanceof Error ? err.message : err)); },
    );
  };

  const togglePlay = () => {
    if (previewing !== null) { // Play during a preview starts the song instead of stopping
      engine.stop();
      setPreviewing(null);
    } else if (engine.isPlaying) {
      engine.stop();
      setPlaying(false);
      return;
    }
    setLoading(true);
    engine
      .play(store.get, () => {
        const r = cb.current.loopRange();
        if (r === null) return {};
        const last = store.get().arrangement.length - 1; // undo/delete can shrink the song mid-play
        const to = Math.min(r[1], last);
        return { slotRange: [Math.min(r[0], to), to] as [number, number] };
      })
      .then(
        () => { setLoading(false); setPlaying(true); },
        (err) => { setLoading(false); cb.current.onError(String(err instanceof Error ? err.message : err)); },
      );
  };

  /**
   * Loop `getProject()` (a throwaway project from previewProject) instead of the song; same key
   * again stops it. The grid shows no playhead meanwhile, since it isn't the song playing.
   */
  const preview = (key: string, getProject: () => Project) => {
    unlock();
    if (engine.isPlaying) {
      engine.stop();
      setPlaying(false);
    }
    if (previewing === key) {
      setPreviewing(null);
      return;
    }
    setPreviewing(key);
    engine.play(getProject).catch((err) => {
      setPreviewing(null);
      cb.current.onError(String(err instanceof Error ? err.message : err));
    });
  };

  const stopPreview = () => {
    if (previewing === null) return;
    engine.stop();
    setPreviewing(null);
  };

  /** Play one drum now so a grid click is audible. Errors are reported, not thrown. */
  const audition = (trackId: string, sampleKey: string, velocity: number) => {
    if (sampleKey === '') return;
    engine.audition(trackId, sampleKey, velocity).catch((err) => cb.current.onError(String(err instanceof Error ? err.message : err)));
  };

  return { playing, loading, playhead, togglePlay, unlock, audition, previewing, preview, stopPreview };
}
