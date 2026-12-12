export type LaneMode = 'velocity' | 'timing';

interface Props {
  mode: LaneMode;
  onMode: (m: LaneMode) => void;
}

/** "[velocity] [timing]" switch in the lane's label column. */
export function LaneModeToggle({ mode, onMode }: Props) {
  return (
    <span class="lane-modes" role="group" aria-label="What the bar strip edits">
      {(['velocity', 'timing'] as const).map((m) => (
        <button key={m} type="button" class={`link-btn ${mode === m ? 'active' : ''}`} aria-pressed={mode === m} onClick={() => onMode(m)}>
          [{m}]
        </button>
      ))}
    </span>
  );
}
