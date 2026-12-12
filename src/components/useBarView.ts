import { useRef, useState } from 'preact/hooks';
import type { Pattern, Project } from '../types/sequencer';
import { findPattern } from '../logic/project';

export type ViewBars = 1 | 2 | 4;
export const VIEW_BAR_OPTIONS: ViewBars[] = [1, 2, 4];
const KEY = 'blastforge:viewBars';

/** One bar shown in the grid. */
export interface Segment {
  slotIndex: number;
  pattern: Pattern;
  repeats: number;
}

function stored(): ViewBars {
  const v = Number(localStorage.getItem(KEY));
  return v === 1 || v === 2 || v === 4 ? v : 2;
}

/**
 * Which song bars the grid shows: `count` consecutive slots starting at `start`, always containing the
 * selected one. The window only moves when the selection leaves it, so clicking a visible bar never jumps.
 */
export function useBarView(project: Project, selected: number) {
  const [viewBars, setViewBarsState] = useState<ViewBars>(stored);
  const startRef = useRef(0);
  const len = project.arrangement.length;
  const count = Math.min(viewBars, len);
  let start = Math.max(0, Math.min(startRef.current, len - count));
  if (selected < start) start = selected;
  if (selected >= start + count) start = selected - count + 1;
  startRef.current = start;

  const segments: Segment[] = project.arrangement.slice(start, start + count).map((slot, i) => ({
    slotIndex: start + i,
    pattern: findPattern(project, slot.patternId),
    repeats: slot.repeats,
  }));

  return {
    viewBars,
    setViewBars: (v: ViewBars) => {
      localStorage.setItem(KEY, String(v));
      setViewBarsState(v);
    },
    start,
    count,
    segments,
  };
}
