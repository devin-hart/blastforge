import { useEffect, useRef } from 'preact/hooks';
import type { Track } from '../types/sequencer';
import { clampVelocity, hitsAt, primaryHit, stepCountOf } from '../logic/project';
import { stepsPerBeat } from '../logic/timing';
import { gridColumns, tierClass } from './StepGrid';
import type { Segment } from './useBarView';
import { LaneModeToggle, type LaneMode } from './LaneModeToggle';

interface Props {
  segments: Segment[];
  track: Track;
  selectedSlot: number;
  onSelectSlot: (slotIndex: number) => void;
  onSetCell: (slotIndex: number, trackId: string, step: number, velocity: number | null, group: string) => void;
  onGestureEnd: () => void;
  mode: LaneMode;
  onMode: (m: LaneMode) => void;
}

let laneGesture = 0;

/** Drag bars to set any velocity 1–127 on existing hits of the focused track, across the shown bars. */
export function VelocityLane({ segments, track, selectedSlot, onSelectSlot, onSetCell, onGestureEnd, mode, onMode }: Props) {
  const group = useRef<string | null>(null);
  const cb = useRef({ onSetCell, onGestureEnd, segments, track });
  cb.current = { onSetCell, onGestureEnd, segments, track };

  const last = useRef<{ seg: number; step: number; v: number } | null>(null);

  const apply = (x: number, y: number) => {
    const col = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-lane-step]');
    if (!col || !group.current) return;
    const seg = Number(col.dataset.laneSeg);
    const step = Number(col.dataset.laneStep);
    const rect = col.getBoundingClientRect();
    const v = clampVelocity(((rect.bottom - y) / rect.height) * 127);
    const { segments: segs, track: t } = cb.current;
    const segment = segs[seg];
    if (!segment || segment.placeholder) return;
    const pattern = segment.pattern;
    const set = (s: number, vel: number) => {
      if (primaryHit(hitsAt(pattern, t.id, s))) cb.current.onSetCell(segment.slotIndex, t.id, s, clampVelocity(vel), group.current!);
    };
    // Interpolate across columns skipped by a fast drag (within one bar).
    const prev = last.current;
    if (prev && prev.seg === seg && prev.step !== step) {
      const dir = step > prev.step ? 1 : -1;
      const span = Math.abs(step - prev.step);
      for (let i = 1; i < span; i++) set(prev.step + i * dir, prev.v + ((v - prev.v) * i) / span);
    }
    set(step, v);
    last.current = { seg, step, v };
  };

  useEffect(() => {
    const move = (e: PointerEvent) => {
      if (group.current) apply(e.clientX, e.clientY);
    };
    const up = () => {
      if (!group.current) return;
      group.current = null;
      last.current = null;
      cb.current.onGestureEnd();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  }, []);

  const multi = segments.length > 1;
  return (
    <div class="grid-scroll">
      <div class="lane" style={{ gridTemplateColumns: gridColumns(segments) }}>
        <div class="lane-label">
          <span class="lane-title">{track.name}</span>
          <span class="lane-hint">how hard</span>
          <LaneModeToggle mode={mode} onMode={onMode} />
        </div>
        {segments.map((segment, si) => {
          const steps = stepCountOf(segment.pattern);
          const spb = stepsPerBeat(segment.pattern.subdivision);
          const dim = multi && segment.slotIndex !== selectedSlot;
          return Array.from({ length: steps }, (_, s) => {
            const hit = primaryHit(hitsAt(segment.pattern, track.id, s));
            return (
              <div
                key={`${si}-${s}`}
                class={`lane-col ${s % spb === 0 ? 'beat' : ''} ${s === 0 && si > 0 ? 'bar-start' : ''} ${dim ? 'other-bar' : ''} ${segment.placeholder ? 'placeholder' : ''} ${hit ? '' : 'empty'}`}
                data-lane-seg={si}
                data-lane-step={s}
                onPointerDown={(e) => {
                  if (e.button !== 0 || segment.placeholder) return;
                  e.preventDefault();
                  if (segment.slotIndex !== selectedSlot) onSelectSlot(segment.slotIndex);
                  laneGesture += 1;
                  group.current = `lane-${laneGesture}`;
                  apply(e.clientX, e.clientY);
                }}
              >
                {hit && (
                  <div class={`lane-bar ${tierClass(hit.velocity)}`} style={{ height: `${(hit.velocity / 127) * 100}%` }}>
                    <span class="lane-val">{hit.velocity}</span>
                  </div>
                )}
              </div>
            );
          });
        })}
      </div>
    </div>
  );
}
