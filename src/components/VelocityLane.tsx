import { useEffect, useRef } from 'preact/hooks';
import type { Pattern, Track } from '../types/sequencer';
import { clampVelocity, hitsAt, primaryHit, stepCountOf } from '../logic/project';
import { stepsPerBeat } from '../logic/timing';
import { tierClass } from './StepGrid';

interface Props {
  pattern: Pattern;
  track: Track;
  onSetCell: (trackId: string, step: number, velocity: number | null, group: string) => void;
  onGestureEnd: () => void;
}

let laneGesture = 0;

/** Drag bars to set any velocity 1–127 on existing hits of the focused track. */
export function VelocityLane({ pattern, track, onSetCell, onGestureEnd }: Props) {
  const steps = stepCountOf(pattern);
  const spb = stepsPerBeat(pattern.subdivision);
  const group = useRef<string | null>(null);
  const cb = useRef({ onSetCell, onGestureEnd, pattern, track });
  cb.current = { onSetCell, onGestureEnd, pattern, track };

  const last = useRef<{ step: number; v: number } | null>(null);

  const apply = (x: number, y: number) => {
    const col = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-lane-step]');
    if (!col || !group.current) return;
    const step = Number(col.dataset.laneStep);
    const rect = col.getBoundingClientRect();
    const v = clampVelocity(((rect.bottom - y) / rect.height) * 127);
    const { pattern: p, track: t } = cb.current;
    const set = (s: number, vel: number) => {
      if (primaryHit(hitsAt(p, t.id, s))) cb.current.onSetCell(t.id, s, clampVelocity(vel), group.current!);
    };
    // Interpolate across columns skipped by a fast drag.
    const prev = last.current;
    if (prev && prev.step !== step) {
      const dir = step > prev.step ? 1 : -1;
      const span = Math.abs(step - prev.step);
      for (let i = 1; i < span; i++) set(prev.step + i * dir, prev.v + ((v - prev.v) * i) / span);
    }
    set(step, v);
    last.current = { step, v };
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

  const cols = `var(--label-w) repeat(${steps}, minmax(var(--cell-min), 1fr))`;
  return (
    <div class="grid-scroll">
      <div class="lane" style={{ gridTemplateColumns: cols }}>
        <div class="lane-label">
          <span class="lane-title">{track.name}</span>
          <span class="lane-hint">velocity</span>
        </div>
        {Array.from({ length: steps }, (_, s) => {
          const hit = primaryHit(hitsAt(pattern, track.id, s));
          return (
            <div
              key={s}
              class={`lane-col ${s % spb === 0 ? 'beat' : ''} ${hit ? '' : 'empty'}`}
              data-lane-step={s}
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                e.preventDefault();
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
        })}
      </div>
    </div>
  );
}
