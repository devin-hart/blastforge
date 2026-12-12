import { useRef } from 'preact/hooks';
import type { Edit, Store } from '../logic/history';
import { ensureSlots } from '../logic/arrangement';
import { setCell, setNudge } from '../logic/edits';

interface Options {
  store: Store;
  run: (edit: Edit, group?: string) => void;
  audition: (trackId: string, sampleKey: string, velocity: number) => void;
  setSelected: (slotIndex: number) => void;
}

/**
 * Grid/lane edit handlers: cell writes by song bar (creating placeholder bars on first use) and
 * click-to-hear (first square of a paint drag; the velocity lane on release).
 */
export function useGridEdits({ store, run, audition, setSelected }: Options) {
  const heard = useRef<{ paintGroup: string | null; lane: { trackId: string; velocity: number } | null }>({ paintGroup: null, lane: null });
  const hear = (trackId: string, velocity: number) => {
    const track = store.get().tracks.find((t) => t.id === trackId);
    if (track) audition(track.id, track.sampleKey, velocity);
  };
  /** Select a song bar; a placeholder bar past the end is created first (with any bars before it). */
  const selectSlot = (slotIndex: number) => {
    if (slotIndex >= store.get().arrangement.length) run((p) => ensureSlots(p, slotIndex));
    setSelected(slotIndex);
  };
  const onSetCell = (slotIndex: number, trackId: string, step: number, velocity: number | null, group: string) => {
    const creating = slotIndex >= store.get().arrangement.length;
    run((p) => {
      const q = ensureSlots(p, slotIndex);
      return setCell(q, q.arrangement[slotIndex].patternId, trackId, step, velocity);
    }, group);
    if (creating) setSelected(slotIndex);
    if (velocity === null) return;
    if (group.startsWith('lane-')) heard.current.lane = { trackId, velocity };
    else if (group !== heard.current.paintGroup) {
      heard.current.paintGroup = group;
      hear(trackId, velocity);
    }
  };
  const onLaneGestureEnd = () => {
    store.endGroup();
    const last = heard.current.lane;
    heard.current.lane = null;
    if (last) hear(last.trackId, last.velocity);
  };

  /** Early/late offset of a cell's hit (timing lane). Placeholder bars have no hits, so nothing is created. */
  const onSetNudge = (slotIndex: number, trackId: string, step: number, ticks: number, group: string) => {
    run((p) => setNudge(p, p.arrangement[slotIndex].patternId, trackId, step, ticks), group);
  };

  return { selectSlot, onSetCell, onSetNudge, onLaneGestureEnd };
}
