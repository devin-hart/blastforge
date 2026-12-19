import { useEffect, useRef, useState } from 'preact/hooks';
import type { Hit, Track } from '../types/sequencer';
import { hitsAt, nextCycleVelocity, primaryHit, stepCountOf } from '../logic/project';
import { stepsPerBeat, TICKS_PER_STEP } from '../logic/timing';
import type { Segment } from './useBarView';
import type { Playhead } from './usePlayback';

interface Props {
  segments: Segment[];
  tracks: Track[];
  selectedSlot: number;
  playhead: Playhead | null;
  focusTrack: string;
  onFocus: (trackId: string) => void;
  onSelectSlot: (slotIndex: number) => void;
  /** Remove song bar `slotIndex` (the × in its header). Hidden when false (the song's only bar). */
  canRemove: boolean;
  onRemoveSlot: (slotIndex: number) => void;
  /** Rename the pattern song bar `slotIndex` plays (double-click its header name). */
  onRenameSlot: (slotIndex: number, name: string) => void;
  /** Set a cell in song bar `slotIndex` (created if it's a placeholder); `group` = one undo step per drag. */
  onSetCell: (slotIndex: number, trackId: string, step: number, velocity: number | null, group: string) => void;
  onGestureEnd: () => void;
  onToggleMute: (trackId: string) => void;
  onToggleSolo: (trackId: string) => void;
  /** Right-click on a track name (row fill menu). */
  onRowMenu: (trackId: string, x: number, y: number) => void;
  onFirstInteraction: () => void;
}

interface Gesture {
  seg: number;
  slotIndex: number;
  trackId: string;
  velocity: number | null;
  group: string;
  visited: Set<number>;
  last: number;
}

let gestureCounter = 0;

export function tierClass(v: number): string {
  return v >= 109 ? 'accent' : v >= 80 ? 'normal' : 'ghost';
}

export function cellTitle(track: Track, step: number, hits: Hit[]): string {
  if (hits.length === 0) return `${track.name} · step ${step + 1}`;
  const parts = hits.map((h) => `vel ${h.velocity}${h.microTimingOffset ? ` (${h.microTimingOffset > 0 ? '+' : ''}${h.microTimingOffset} ticks)` : ''}`);
  return `${track.name} · step ${step + 1} · ${parts.join(', ')}`;
}

/**
 * Grid columns for the shown bars: the label column, then each bar's steps. Step widths are proportional
 * to their length in ticks, so bars of the same length line up even when their grids differ.
 */
export function gridColumns(segments: Segment[]): string {
  const parts = segments.map((s) => `repeat(${stepCountOf(s.pattern)}, minmax(var(--cell-min), ${TICKS_PER_STEP[s.pattern.subdivision]}fr))`);
  return `var(--label-w) ${parts.join(' ')}`;
}

export function StepGrid(props: Props) {
  const { segments, tracks, playhead, selectedSlot } = props;
  const gesture = useRef<Gesture | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;

  useEffect(() => {
    const cellAt = (x: number, y: number) => {
      const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-step]');
      if (!el) return null;
      return { seg: Number(el.dataset.seg), trackId: el.dataset.track!, step: Number(el.dataset.step) };
    };
    const move = (e: PointerEvent) => {
      const g = gesture.current;
      if (!g) return;
      const cell = cellAt(e.clientX, e.clientY);
      // Painting stays on the row and bar the gesture started in.
      if (!cell || cell.trackId !== g.trackId) return;
      // Past the bar's edge: paint up to that edge, so a fast drag doesn't stop short of it.
      const segSteps = stepCountOf(propsRef.current.segments[g.seg].pattern);
      const target = cell.seg === g.seg ? cell.step : cell.seg > g.seg ? segSteps - 1 : 0;
      if (target === g.last) return;
      // Fill every step between the last and current position so fast drags don't skip cells.
      const dir = target > g.last ? 1 : -1;
      for (let s = g.last + dir; s !== target + dir; s += dir) {
        if (g.visited.has(s)) continue;
        g.visited.add(s);
        propsRef.current.onSetCell(g.slotIndex, g.trackId, s, g.velocity, g.group);
      }
      g.last = target;
    };
    const up = () => {
      if (!gesture.current) return;
      gesture.current = null;
      propsRef.current.onGestureEnd();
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

  const startGesture = (e: PointerEvent, seg: number, trackId: string, step: number) => {
    if (e.button !== 0 && e.button !== 2) return;
    e.preventDefault();
    props.onFirstInteraction();
    const segment = segments[seg];
    const clear = e.button === 2 || e.altKey;
    if (segment.placeholder && clear) return; // nothing to clear, and don't create a bar for it
    if (segment.slotIndex !== selectedSlot && !segment.placeholder) props.onSelectSlot(segment.slotIndex);
    const current = primaryHit(hitsAt(segment.pattern, trackId, step));
    const velocity = clear ? null : nextCycleVelocity(current?.velocity ?? null);
    gestureCounter += 1;
    const g: Gesture = { seg, slotIndex: segment.slotIndex, trackId, velocity, group: `paint-${gestureCounter}`, visited: new Set([step]), last: step };
    gesture.current = g;
    props.onSetCell(segment.slotIndex, trackId, step, velocity, g.group);
  };

  const visible = tracks.filter((t) => !t.hidden);

  // inline rename of a bar header. Enter saves, Esc cancels, clicking away saves. The ref makes
  // finishing idempotent (a blur can follow Enter/Esc) and always sees the latest typed value.
  const [editing, setEditingState] = useState<{ slot: number; value: string } | null>(null);
  const editingRef = useRef<{ slot: number; value: string } | null>(null);
  const setEditing = (e: { slot: number; value: string } | null) => { editingRef.current = e; setEditingState(e); };
  const finishRename = (save: boolean) => {
    const e = editingRef.current;
    if (!e) return;
    setEditing(null);
    if (save) props.onRenameSlot(e.slot, e.value);
  };

  return (
    <div class="grid-scroll">
      <div class="grid" style={{ gridTemplateColumns: gridColumns(segments) }} onContextMenu={(e) => e.preventDefault()} role="grid">
        <div class="grid-corner bar-corner" />
        {segments.map((seg) => (
          <div
            key={`bar-${seg.slotIndex}`}
            class={`bar-head ${seg.slotIndex === selectedSlot && !seg.placeholder ? 'selected' : ''} ${seg.placeholder ? 'placeholder' : ''} ${playhead?.slotIndex === seg.slotIndex ? 'playing' : ''}`}
            style={{ gridColumn: `span ${stepCountOf(seg.pattern)}` }}
          >
            {editing?.slot === seg.slotIndex ? (
              <label class="bar-head-edit">
                <span class="bar-head-idx">Bar {seg.slotIndex + 1}</span>
                <input
                  type="text"
                  class="bar-head-input"
                  aria-label={`Name of bar ${seg.slotIndex + 1}`}
                  value={editing.value}
                  ref={(el) => { if (el && document.activeElement !== el) { el.focus(); el.select(); } }}
                  onInput={(e) => setEditing({ slot: seg.slotIndex, value: (e.target as HTMLInputElement).value })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') finishRename(true);
                    if (e.key === 'Escape') { e.stopPropagation(); finishRename(false); }
                  }}
                  onBlur={() => finishRename(true)}
                />
              </label>
            ) : (
              <button
                type="button"
                class="bar-head-select"
                onClick={() => props.onSelectSlot(seg.slotIndex)}
                onDblClick={() => { if (!seg.placeholder) setEditing({ slot: seg.slotIndex, value: seg.pattern.name }); }}
                title={seg.placeholder ? 'Not in the song yet: click a square (or here) to add this bar' : 'Select this bar · double-click to rename'}
              >
                <span class="bar-head-idx">Bar {seg.slotIndex + 1}</span> {seg.placeholder ? '+ new' : seg.pattern.name}
                {seg.repeats > 1 && <span class="bar-head-meta"> ×{seg.repeats}</span>}
              </button>
            )}
            {!seg.placeholder && props.canRemove && editing?.slot !== seg.slotIndex && (
              <button
                type="button"
                class="bar-head-x"
                aria-label={`Remove bar ${seg.slotIndex + 1}`}
                title="Remove this bar from the song (Ctrl+Z undoes)"
                onClick={() => props.onRemoveSlot(seg.slotIndex)}
              >×</button>
            )}
          </div>
        ))}
        <div class="grid-corner" />
        {segments.map((seg, si) => {
          const steps = stepCountOf(seg.pattern);
          const spb = stepsPerBeat(seg.pattern.subdivision);
          const playStep = playhead?.slotIndex === seg.slotIndex ? playhead.step : null;
          return Array.from({ length: steps }, (_, s) => (
            <div key={`n-${si}-${s}`} class={`step-num ${s % spb === 0 ? 'beat' : ''} ${s === 0 && si > 0 ? 'bar-start' : ''} ${playStep === s ? 'playing' : ''}`}>
              {Number.isInteger(spb) && s % spb === 0 ? s / spb + 1 : ''}
            </div>
          ));
        })}
        {visible.map((track) => (
          <Row key={track.id} track={track} segments={segments} playhead={playhead} selectedSlot={selectedSlot} startGesture={startGesture} props={props} />
        ))}
      </div>
    </div>
  );
}

interface RowProps {
  track: Track;
  segments: Segment[];
  playhead: Playhead | null;
  selectedSlot: number;
  startGesture: (e: PointerEvent, seg: number, trackId: string, step: number) => void;
  props: Props;
}

function Row({ track, segments, playhead, selectedSlot, startGesture, props }: RowProps) {
  const focused = props.focusTrack === track.id;
  const multi = segments.length > 1;
  return (
    <>
      <div
        class={`track-label ${focused ? 'focused' : ''} ${track.mute ? 'muted' : ''}`}
        role="rowheader"
        onContextMenu={(e) => {
          e.preventDefault();
          props.onRowMenu(track.id, e.clientX, e.clientY);
        }}
      >
        <button type="button" class="track-name" onClick={() => props.onFocus(track.id)}>
          {track.name}
        </button>
        <button
          type="button"
          class={`ms ${track.mute ? 'on' : ''}`}
          onClick={() => props.onToggleMute(track.id)}
          aria-pressed={track.mute}
          title="Mute (preview only)"
        >M</button>
        <button
          type="button"
          class={`ms solo ${track.solo ? 'on' : ''}`}
          onClick={() => props.onToggleSolo(track.id)}
          aria-pressed={track.solo}
          title="Solo (preview only)"
        >S</button>
      </div>
      {segments.map((seg, si) => {
        const steps = stepCountOf(seg.pattern);
        const spb = stepsPerBeat(seg.pattern.subdivision);
        const playStep = playhead?.slotIndex === seg.slotIndex ? playhead.step : null;
        const dim = multi && seg.slotIndex !== selectedSlot;
        return Array.from({ length: steps }, (_, s) => {
          const hits = hitsAt(seg.pattern, track.id, s);
          const primary = primaryHit(hits);
          const beatIdx = Math.floor(s / spb);
          const cls = [
            'cell',
            s % spb === 0 ? 'beat' : '',
            s === 0 && si > 0 ? 'bar-start' : '',
            beatIdx % 2 === 1 ? 'alt' : '',
            dim ? 'other-bar' : '',
            seg.placeholder ? 'placeholder' : '',
            playStep === s ? 'playing' : '',
            primary ? `on ${tierClass(primary.velocity)}` : '',
            hits.length > 1 ? 'stacked' : '',
            primary && primary.microTimingOffset !== 0 ? 'offgrid' : '',
          ].join(' ');
          return (
            <div
              key={`${si}-${s}`}
              class={cls}
              data-seg={si}
              data-track={track.id}
              data-step={s}
              title={cellTitle(track, s, hits)}
              style={primary ? { '--v': String(primary.velocity / 127) } : undefined}
              onPointerDown={(e) => startGesture(e, si, track.id, s)}
            />
          );
        });
      })}
    </>
  );
}
