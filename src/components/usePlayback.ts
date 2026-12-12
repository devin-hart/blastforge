import { useEffect, useRef, useState } from 'preact/hooks';
import { AudioEngine } from '../audio/engine';
import type { Store } from '../logic/history';
import { findPattern } from '../logic/project';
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
  const cb = useRef({ loopRange, onSlotChange, onError });
  cb.current = { loopRange, onSlotChange, onError };

  engine.onError = (err) => {
    setPlaying(false);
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
    if (engine.isPlaying) {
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

  /** Play one drum now so a grid click is audible. Errors are reported, not thrown. */
  const audition = (trackId: string, sampleKey: string, velocity: number) => {
    if (sampleKey === '') return;
    engine.audition(trackId, sampleKey, velocity).catch((err) => cb.current.onError(String(err instanceof Error ? err.message : err)));
  };

  return { playing, loading, playhead, togglePlay, unlock, audition };
}
