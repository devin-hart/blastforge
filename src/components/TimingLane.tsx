import { useEffect, useRef } from 'preact/hooks';
import type { Track } from '../types/sequencer';
import { hitsAt, primaryHit, stepCountOf } from '../logic/project';
import { maxNudge } from '../logic/edits';
import { humanizeHit } from '../logic/humanizer';
import { secondsPerTick, stepsPerBeat } from '../logic/timing';
import { gridColumns, tierClass } from './StepGrid';
import { LaneModeToggle, type LaneMode } from './LaneModeToggle';
import type { Segment } from './useBarView';

interface Props {
  segments: Segment[];
  track: Track;
  selectedSlot: number;
  onSelectSlot: (slotIndex: number) => void;
  /** Set a cell's early/late offset in ticks; `group` = one undo step per drag. */
  onSetNudge: (slotIndex: number, trackId: string, step: number, ticks: number, group: string) => void;
  onGestureEnd: () => void;
  mode: LaneMode;
  onMode: (m: LaneMode) => void;
}

let timingGesture = 0;

/** Snap to the grid line when this close (fraction of the max nudge). */
const SNAP = 0.06;

const msLabel = (ticks: number, bpm: number) => {
  const ms = Math.round(ticks * secondsPerTick(bpm) * 1000);
  return ms > 0 ? `+${ms}` : String(ms);
};

/**
 * Early/late offset of the focused track's hits: bars rise from the centre line when a hit is late and
 * drop below it when early. Faint marks show where humanize puts the hit (first time the bar plays).
 */
export function TimingLane({ segments, track, selectedSlot, onSelectSlot, onSetNudge, onGestureEnd, mode, onMode }: Props) {
  const group = useRef<string | null>(null);
  const cb = useRef({ onSetNudge, onGestureEnd, segments, track });
  cb.current = { onSetNudge, onGestureEnd, segments, track };
  const last = useRef<{ seg: number; step: number; t: number } | null>(null);

  const apply = (x: number, y: number) => {
    const col = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-tlane-step]');
    if (!col || !group.current) return;
    const seg = Number(col.dataset.tlaneSeg);
    const step = Number(col.dataset.tlaneStep);
    const { segments: segs, track: t } = cb.current;
    const segment = segs[seg];
    if (!segment || segment.placeholder) return;
    const limit = maxNudge(segment.pattern);
    const rect = col.getBoundingClientRect();
    const frac = Math.max(-1, Math.min(1, (rect.top + rect.height / 2 - y) / (rect.height / 2)));
    const ticks = Math.abs(frac) < SNAP ? 0 : Math.round(frac * limit);
    const set = (s: number, v: number) => {
      if (primaryHit(hitsAt(segment.pattern, t.id, s))) cb.current.onSetNudge(segment.slotIndex, t.id, s, Math.round(v), group.current!);
    };
    const prev = last.current;
    if (prev && prev.seg === seg && prev.step !== step) {
      const dir = step > prev.step ? 1 : -1;
      const span = Math.abs(step - prev.step);
      for (let i = 1; i < span; i++) set(prev.step + i * dir, prev.t + ((ticks - prev.t) * i) / span);
    }
    set(step, ticks);
    last.current = { seg, step, t: ticks };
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
      <div class="lane tlane" style={{ gridTemplateColumns: gridColumns(segments) }} onContextMenu={(e) => e.preventDefault()}>
        <div class="lane-label">
          <span class="lane-title">{track.name}</span>
          <span class="lane-hint">late ↑ early ↓</span>
          <LaneModeToggle mode={mode} onMode={onMode} />
        </div>
        {segments.map((segment, si) => {
          const steps = stepCountOf(segment.pattern);
          const spb = stepsPerBeat(segment.pattern.subdivision);
          const limit = maxNudge(segment.pattern);
          const dim = multi && segment.slotIndex !== selectedSlot;
          return Array.from({ length: steps }, (_, s) => {
            const hit = primaryHit(hitsAt(segment.pattern, track.id, s));
            const off = hit?.microTimingOffset ?? 0;
            const pct = (Math.min(Math.abs(off), limit) / limit) * 50;
            const human = hit && segment.humanize
              ? off + humanizeHit(segment.humanize, segment.pattern, hit, { slotIndex: segment.slotIndex, repeatIndex: 0, bpm: segment.bpm }).tick
              : null;
            return (
              <div
                key={`${si}-${s}`}
                class={`lane-col tlane-col ${s % spb === 0 ? 'beat' : ''} ${s === 0 && si > 0 ? 'bar-start' : ''} ${dim ? 'other-bar' : ''} ${segment.placeholder ? 'placeholder' : ''} ${hit ? '' : 'empty'}`}
                data-tlane-seg={si}
                data-tlane-step={s}
                title={hit ? `${track.name} · step ${s + 1} · ${off === 0 ? 'on the grid' : `${msLabel(off, segment.bpm)} ms`}${human !== null ? ` · with humanize ${msLabel(human, segment.bpm)} ms` : ''}` : undefined}
                onPointerDown={(e) => {
                  if (!hit || segment.placeholder) return;
                  e.preventDefault();
                  if (segment.slotIndex !== selectedSlot) onSelectSlot(segment.slotIndex);
                  timingGesture += 1;
                  group.current = `timing-${timingGesture}`;
                  if (e.button === 2) {
                    // Right-click puts the hit back on the grid line.
                    onSetNudge(segment.slotIndex, track.id, s, 0, group.current);
                    return;
                  }
                  if (e.button === 0) apply(e.clientX, e.clientY);
                  else group.current = null;
                }}
              >
                {hit && off !== 0 && (
                  <div class={`tlane-bar ${tierClass(hit.velocity)}`} style={off > 0 ? { bottom: '50%', height: `${pct}%` } : { top: '50%', height: `${pct}%` }}>
                    <span class={`lane-val ${off < 0 ? 'below' : ''}`}>{msLabel(off, segment.bpm)}</span>
                  </div>
                )}
                {hit && off === 0 && <div class={`tlane-dot ${tierClass(hit.velocity)}`} />}
                {human !== null && human !== off && (
                  <div class="tlane-human" style={{ bottom: `${50 + (Math.max(-limit, Math.min(limit, human)) / limit) * 50}%` }} />
                )}
              </div>
            );
          });
        })}
      </div>
    </div>
  );
}
