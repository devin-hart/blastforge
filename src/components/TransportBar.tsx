import type { Subdivision, TimeSignature } from '../types/sequencer';
import { SUBDIVISION_LABELS, validSubdivisions } from '../logic/timing';

export const TIME_SIGNATURES: TimeSignature[] = [
  [4, 4], [3, 4], [5, 4], [6, 8], [7, 8], [9, 8], [12, 8], [5, 8], [7, 4],
];

interface Props {
  playing: boolean;
  loading: boolean;
  tempo: number;
  timeSignature: TimeSignature;
  subdivision: Subdivision;
  excludeMuted: boolean;
  onTogglePlay: () => void;
  onTempo: (bpm: number) => void;
  onTempoEnd: () => void;
  onTimeSignature: (ts: TimeSignature) => void;
  onSubdivision: (sub: Subdivision) => void;
  onExcludeMuted: (v: boolean) => void;
  onExport: () => void;
  /** 'song' | 'bar' | null — where humanize is active for the selected bar. */
  humanizeScope: 'song' | 'bar' | null;
  onHumanize: () => void;
  onImportMid: () => void;
  onSaveJson: () => void;
  onLoadJson: () => void;
  onCopyLink: () => void;
  onCopyReaper: () => void;
  onReaperHelp: () => void;
}

export function TransportBar(props: Props) {
  const tsKey = props.timeSignature.join('/');
  const subs = validSubdivisions(props.timeSignature);
  return (
    <div class="transport dh-card">
      <button
        type="button"
        class={`play ${props.playing ? 'is-playing' : ''}`}
        onClick={props.onTogglePlay}
        disabled={props.loading}
        aria-pressed={props.playing}
      >
        {props.loading ? '[ loading ]' : props.playing ? '[ stop ]' : '[ play ]'}
      </button>

      <label class="field">
        <span>BPM</span>
        <input
          type="number"
          min={20}
          max={400}
          value={props.tempo}
          onChange={(e) => {
            props.onTempo(Number((e.target as HTMLInputElement).value));
            props.onTempoEnd();
          }}
        />
      </label>
      <input
        class="bpm-slider"
        type="range"
        min={60}
        max={320}
        value={props.tempo}
        aria-label="Tempo"
        onInput={(e) => props.onTempo(Number((e.target as HTMLInputElement).value))}
        onChange={props.onTempoEnd}
      />

      <label class="field">
        <span>Meter</span>
        <select
          value={tsKey}
          onChange={(e) => {
            const [n, d] = (e.target as HTMLSelectElement).value.split('/').map(Number);
            props.onTimeSignature([n, d]);
          }}
        >
          {TIME_SIGNATURES.map((ts) => (
            <option key={ts.join('/')} value={ts.join('/')}>{ts.join('/')}</option>
          ))}
        </select>
      </label>

      <label class="field">
        <span>Grid</span>
        <select
          value={props.subdivision}
          onChange={(e) => props.onSubdivision((e.target as HTMLSelectElement).value as Subdivision)}
        >
          {subs.map((s) => (
            <option key={s} value={s}>{SUBDIVISION_LABELS[s]}</option>
          ))}
        </select>
      </label>

      <button type="button" class={`link-btn humanize-btn ${props.humanizeScope ? 'on' : ''}`} onClick={props.onHumanize}>
        [humanize{props.humanizeScope ? ` · ${props.humanizeScope}` : ''}]
      </button>

      <div class="spacer" />

      <label class="check">
        <input
          type="checkbox"
          checked={props.excludeMuted}
          onChange={(e) => props.onExcludeMuted((e.target as HTMLInputElement).checked)}
        />
        <span>exclude muted</span>
      </label>
      <button type="button" class="link-btn" onClick={props.onExport}>[ export .mid ]</button>
      <span class="reaper-actions">
        <button type="button" class="link-btn" onClick={props.onCopyReaper} title="Copy the song for the BlastForge paste script in REAPER">[copy for Reaper]</button>
        <button type="button" class="link-btn help-btn" onClick={props.onReaperHelp} aria-label="How to paste into REAPER" title="How to paste into REAPER">[?]</button>
      </span>
      <span class="file-actions">
        <button type="button" class="link-btn" onClick={props.onImportMid} title="Load a .mid file (or drop one on the page)">[import .mid]</button>
        <button type="button" class="link-btn" onClick={props.onSaveJson} title="Download the whole project as a backup file">[save .json]</button>
        <button type="button" class="link-btn" onClick={props.onLoadJson} title="Load a project backup">[load .json]</button>
        <button type="button" class="link-btn" onClick={props.onCopyLink} title="Copy a link that opens this song (nothing is uploaded)">[copy link]</button>
      </span>
    </div>
  );
}
