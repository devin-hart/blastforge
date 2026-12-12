import { useEffect, useRef } from 'preact/hooks';
import { FILL_LABELS, type FillMode } from '../logic/arrangement';

interface Props {
  x: number;
  y: number;
  trackName: string;
  onPick: (mode: FillMode) => void;
  onClose: () => void;
}

const MODES: FillMode[] = ['all', 'even', 'odd', 'quarters', 'clear'];

/** Right-click menu on a track name: set the whole row to a fill. */
export function RowFillMenu({ x, y, trackName, onPick, onClose }: Props) {
  const el = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const outside = (e: PointerEvent) => {
      if (el.current && !el.current.contains(e.target as Node)) onClose();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('pointerdown', outside, true);
    window.addEventListener('keydown', key);
    window.addEventListener('scroll', onClose, true);
    el.current?.querySelector('button')?.focus();
    return () => {
      window.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('keydown', key);
      window.removeEventListener('scroll', onClose, true);
    };
  }, [onClose]);

  // Keep the menu on screen.
  const left = Math.min(x, window.innerWidth - 220);
  const top = Math.min(y, window.innerHeight - 200);

  return (
    <div ref={el} class="row-menu" style={{ left: `${left}px`, top: `${top}px` }} role="menu" aria-label={`Fill ${trackName}`}>
      <div class="row-menu-title">fill {trackName}</div>
      {MODES.map((m) => (
        <button key={m} type="button" role="menuitem" onClick={() => { onPick(m); onClose(); }}>
          {FILL_LABELS[m]}
        </button>
      ))}
    </div>
  );
}
