import { VIEW_BAR_OPTIONS, type ViewBars } from './useBarView';

interface Props {
  viewBars: ViewBars;
  onChange: (n: ViewBars) => void;
}

/** "Show [1 bar] [2 bars] [4 bars]" above the grid. */
export function ViewBarsPicker({ viewBars, onChange }: Props) {
  return (
    <div class="view-bars" role="group" aria-label="How many bars the grid shows">
      <span class="section-title">Show</span>
      {VIEW_BAR_OPTIONS.map((n) => (
        <button key={n} type="button" class={`link-btn ${viewBars === n ? 'active' : ''}`} aria-pressed={viewBars === n} onClick={() => onChange(n)}>
          [{n} {n === 1 ? 'bar' : 'bars'}]
        </button>
      ))}
    </div>
  );
}
