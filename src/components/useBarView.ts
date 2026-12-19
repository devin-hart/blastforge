import { useRef, useState } from 'preact/hooks';
import type { HumanizeParams, Pattern, Project } from '../types/sequencer';
import { findPattern } from '../logic/project';
import { effectiveTempo } from '../logic/render';
import { paramsFor } from '../logic/humanizer';

export type ViewBars = 1 | 2 | 4;
export const VIEW_BAR_OPTIONS: ViewBars[] = [1, 2, 4];
const KEY = 'blastforge:viewBars';

/** One bar shown in the grid. A placeholder is a bar past the end of the song: empty until you click in it. */
export interface Segment {
  slotIndex: number;
  pattern: Pattern;
  repeats: number;
  placeholder: boolean;
  /** Tempo the bar plays at (ms labels in the timing lane). */
  bpm: number;
  /** Humanize settings in force for this bar, or null. */
  humanize: HumanizeParams | null;
}

/** Same breakpoint as the phone layout in styles.css: one 16-step bar exactly fits a 375px screen. */
const NARROW = '(max-width: 760px)';

/**
 * Starting bar count: the user's saved choice if there is one, else 1 on a phone (two bars
 * would scroll sideways) and 2 everywhere else.
 */
export function initialViewBars(saved: string | null, narrow: boolean): ViewBars {
  const v = Number(saved);
  if (saved !== null && (v === 1 || v === 2 || v === 4)) return v;
  return narrow ? 1 : 2;
}

function stored(): ViewBars {
  return initialViewBars(localStorage.getItem(KEY), window.matchMedia(NARROW).matches);
}

/**
 * Which song bars the grid shows: `count` consecutive slots starting at `start`, always containing the
 * selected one. The window only moves when the selection leaves it, so clicking a visible bar never jumps.
 */
export function useBarView(project: Project, selected: number) {
  const [viewBars, setViewBarsState] = useState<ViewBars>(stored);
  const startRef = useRef(0);
  const len = project.arrangement.length;
  // Always show `viewBars` bars; the window starts on a real bar and always contains the selected one.
  let start = Math.max(0, Math.min(startRef.current, len - 1));
  if (selected < start) start = selected;
  if (selected >= start + viewBars) start = selected - viewBars + 1;
  startRef.current = start;

  const last = findPattern(project, project.arrangement[len - 1].patternId);
  const segments: Segment[] = Array.from({ length: viewBars }, (_, i) => {
    const slotIndex = start + i;
    const slot = project.arrangement[slotIndex];
    if (slot) {
      const pattern = findPattern(project, slot.patternId);
      return { slotIndex, pattern, repeats: slot.repeats, placeholder: false, bpm: effectiveTempo(project, slotIndex), humanize: paramsFor(project, pattern) };
    }
    return { slotIndex, pattern: placeholderPattern(last, slotIndex), repeats: 1, placeholder: true, bpm: effectiveTempo(project, len - 1), humanize: null };
  });

  return {
    viewBars,
    setViewBars: (v: ViewBars) => {
      localStorage.setItem(KEY, String(v));
      setViewBarsState(v);
    },
    start,
    /** Last real (non-placeholder) bar on screen: [loop bar] plays start..loopEnd. */
    loopEnd: Math.min(start + viewBars, len) - 1,
    segments,
  };
}

/** Empty stand-in with the last bar's meter and grid (what [+] would create). */
function placeholderPattern(last: Pattern, slotIndex: number): Pattern {
  return { id: `placeholder-${slotIndex}`, name: 'new bar', timeSignature: last.timeSignature, subdivision: last.subdivision, humanize: null, hits: [] };
}
