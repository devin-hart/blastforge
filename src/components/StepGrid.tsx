import { useEffect, useRef } from 'preact/hooks';
import type { Hit, Pattern, Track } from '../types/sequencer';
import { hitsAt, nextCycleVelocity, primaryHit, stepCountOf } from '../logic/project';
import { stepsPerBeat } from '../logic/timing';

interface Props {
  pattern: Pattern;
  tracks: Track[];
  playStep: number | null;
  focusTrack: string;
  onFocus: (trackId: string) => void;
  /** Set a cell; `group` collapses one drag gesture into a single undo step. */
  onSetCell: (trackId: string, step: number, velocity: number | null, group: string) => void;
  onGestureEnd: () => void;
  onToggleMute: (trackId: string) => void;
  onToggleSolo: (trackId: string) => void;
  /** Right-click on a track name (row fill menu). */
  onRowMenu: (trackId: string, x: number, y: number) => void;
  onFirstInteraction: () => void;
}

interface Gesture {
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

export function StepGrid(props: Props) {
  const { pattern, tracks, playStep } = props;
  const steps = stepCountOf(pattern);
  const spb = stepsPerBeat(pattern.subdivision);
  const gesture = useRef<Gesture | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;

  useEffect(() => {
    const cellAt = (x: number, y: number) => {
      const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-step]');
      if (!el) return null;
      return { trackId: el.dataset.track!, step: Number(el.dataset.step) };
    };
    const move = (e: PointerEvent) => {
      const g = gesture.current;
      if (!g) return;
      const cell = cellAt(e.clientX, e.clientY);
      // Painting stays on the row the gesture started in.
      if (!cell || cell.trackId !== g.trackId || cell.step === g.last) return;
      // Fill every step between the last and current position so fast drags don't skip cells.
      const dir = cell.step > g.last ? 1 : -1;
      for (let s = g.last + dir; s !== cell.step + dir; s += dir) {
        if (g.visited.has(s)) continue;
        g.visited.add(s);
        propsRef.current.onSetCell(g.trackId, s, g.velocity, g.group);
      }
      g.last = cell.step;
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

  const startGesture = (e: PointerEvent, trackId: string, step: number) => {
    if (e.button !== 0 && e.button !== 2) return;
    e.preventDefault();
    props.onFirstInteraction();
    const clear = e.button === 2 || e.altKey;
    const current = primaryHit(hitsAt(pattern, trackId, step));
    const velocity = clear ? null : nextCycleVelocity(current?.velocity ?? null);
    gestureCounter += 1;
    const g: Gesture = { trackId, velocity, group: `paint-${gestureCounter}`, visited: new Set([step]), last: step };
    gesture.current = g;
    props.onSetCell(trackId, step, velocity, g.group);
  };

  const cols = `var(--label-w) repeat(${steps}, minmax(var(--cell-min), 1fr))`;
  const visible = tracks.filter((t) => !t.hidden);

  return (
    <div class="grid-scroll">
      <div class="grid" style={{ gridTemplateColumns: cols }} onContextMenu={(e) => e.preventDefault()} role="grid">
        <div class="grid-corner" />
        {Array.from({ length: steps }, (_, s) => (
          <div key={s} class={`step-num ${s % spb === 0 ? 'beat' : ''} ${playStep === s ? 'playing' : ''}`}>
            {Number.isInteger(spb) && s % spb === 0 ? s / spb + 1 : ''}
          </div>
        ))}
        {visible.map((track) => (
          <Row key={track.id} track={track} {...{ pattern, steps, spb, playStep, startGesture }} props={props} />
        ))}
      </div>
    </div>
  );
}

interface RowProps {
  track: Track;
  pattern: Pattern;
  steps: number;
  spb: number;
  playStep: number | null;
  startGesture: (e: PointerEvent, trackId: string, step: number) => void;
  props: Props;
}

function Row({ track, pattern, steps, spb, playStep, startGesture, props }: RowProps) {
  const focused = props.focusTrack === track.id;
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
      {Array.from({ length: steps }, (_, s) => {
        const hits = hitsAt(pattern, track.id, s);
        const primary = primaryHit(hits);
        const beatIdx = Math.floor(s / spb);
        const cls = [
          'cell',
          s % spb === 0 ? 'beat' : '',
          beatIdx % 2 === 1 ? 'alt' : '',
          playStep === s ? 'playing' : '',
          primary ? `on ${tierClass(primary.velocity)}` : '',
          hits.length > 1 ? 'stacked' : '',
          primary && primary.microTimingOffset !== 0 ? 'offgrid' : '',
        ].join(' ');
        return (
          <div
            key={s}
            class={cls}
            data-track={track.id}
            data-step={s}
            title={cellTitle(track, s, hits)}
            style={primary ? { '--v': String(primary.velocity / 127) } : undefined}
            onPointerDown={(e) => startGesture(e, track.id, s)}
          />
        );
      })}
    </>
  );
}
