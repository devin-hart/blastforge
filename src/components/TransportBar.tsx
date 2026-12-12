interface Props {
  playing: boolean;
  loading: boolean;
  tempo: number;
  loopBar: boolean;
  excludeMuted: boolean;
  /** 'song' | 'bar' | null — where humanize is active for the selected bar. */
  humanizeScope: 'song' | 'bar' | null;
  onTogglePlay: () => void;
  onTempo: (bpm: number) => void;
  onTempoEnd: () => void;
  onLoopBar: (loop: boolean) => void;
  onHumanize: () => void;
  onExcludeMuted: (v: boolean) => void;
  onExport: () => void;
  onCopyReaper: () => void;
  onCopyLink: () => void;
  onSaveJson: () => void;
  onLoadJson: () => void;
  onImportMid: () => void;
}

/** Top card: playback row, then "get it out" (export/share) and "project" (save/open/import) groups. */
export function TransportBar(props: Props) {
  return (
    <div class="transport dh-card">
      <div class="transport-row">
        <button
          type="button"
          class={`play ${props.playing ? 'is-playing' : ''}`}
          onClick={props.onTogglePlay}
          disabled={props.loading}
          aria-pressed={props.playing}
        >
          {props.loading ? '[ loading ]' : props.playing ? '[ stop ]' : '[ play ]'}
        </button>

        <div class="tempo-group">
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
        </div>

        <div class="mode-toggle" role="group" aria-label="What Play plays">
          <button type="button" class={`link-btn ${props.loopBar ? 'active' : ''}`} onClick={() => props.onLoopBar(true)} aria-pressed={props.loopBar} title="Play repeats the selected bar">
            [loop bar]
          </button>
          <button type="button" class={`link-btn ${!props.loopBar ? 'active' : ''}`} onClick={() => props.onLoopBar(false)} aria-pressed={!props.loopBar} title="Play runs through the whole song">
            [play song]
          </button>
        </div>

        <button type="button" class={`link-btn humanize-btn ${props.humanizeScope ? 'on' : ''}`} onClick={props.onHumanize} title="Add small, natural timing and velocity variations">
          [humanize{props.humanizeScope ? ` · ${props.humanizeScope}` : ''}]
        </button>
      </div>

      <div class="transport-files">
        <div class="file-group">
          <span class="section-title">Get it out</span>
          <button type="button" class="link-btn" onClick={props.onExport} title="Download a MIDI file for your DAW">[download .mid]</button>
          <button type="button" class="link-btn" onClick={props.onCopyReaper} title="Copy the song for the BlastForge paste script in REAPER (see How it works)">[copy for Reaper]</button>
          <button type="button" class="link-btn" onClick={props.onCopyLink} title="Copy a link that opens this song (nothing is uploaded)">[copy link]</button>
          <label class="check" title="Leave muted tracks out of the .mid and the Reaper copy">
            <input
              type="checkbox"
              checked={props.excludeMuted}
              onChange={(e) => props.onExcludeMuted((e.target as HTMLInputElement).checked)}
            />
            <span>skip muted tracks</span>
          </label>
        </div>
        <div class="file-group">
          <span class="section-title">Project</span>
          <button type="button" class="link-btn" onClick={props.onSaveJson} title="Download the whole project as a file you can open later">[save project]</button>
          <button type="button" class="link-btn" onClick={props.onLoadJson} title="Open a project file saved with [save project]">[open project]</button>
          <button type="button" class="link-btn" onClick={props.onImportMid} title="Load a .mid file (you can also drop one on the page)">[import .mid]</button>
        </div>
      </div>
    </div>
  );
}
