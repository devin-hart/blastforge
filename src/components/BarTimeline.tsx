import type { Project } from '../types/sequencer';
import { MAX_REPEATS, patternUses, unusedPatterns } from '../logic/arrangement';
import { findPattern } from '../logic/project';
import { effectiveTempo, renderProject } from '../logic/render';

interface Props {
  project: Project;
  selected: number;
  playingSlot: number | null;
  loopBar: boolean;
  onSelect: (index: number) => void;
  onLoopBar: (loop: boolean) => void;
  onAdd: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onMove: (delta: -1 | 1) => void;
  onRepeats: (n: number) => void;
  onTempo: (bpm: number | null) => void;
  onPattern: (patternId: string) => void;
  onRename: (name: string) => void;
  onRemoveUnused: () => void;
}

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function BarTimeline(props: Props) {
  const { project, selected } = props;
  const slot = project.arrangement[selected];
  const pattern = findPattern(project, slot.patternId);
  const uses = (patternId: string) => patternUses(project, patternId);
  const unused = unusedPatterns(project);
  const inSong = project.patterns.filter((p) => uses(p.id) > 0);
  const totalBars = project.arrangement.reduce((n, s) => n + s.repeats, 0);
  const totalSeconds = renderProject(project).totalSeconds;
  const val = (e: Event) => Number((e.target as HTMLInputElement).value);

  return (
    <div class="timeline dh-card">
      <div class="timeline-head">
        <span class="section-title">Song</span>
        <div class="mode-toggle" role="group" aria-label="Playback mode">
          <button type="button" class={`link-btn ${props.loopBar ? 'active' : ''}`} onClick={() => props.onLoopBar(true)} aria-pressed={props.loopBar}>
            [loop bar]
          </button>
          <button type="button" class={`link-btn ${!props.loopBar ? 'active' : ''}`} onClick={() => props.onLoopBar(false)} aria-pressed={!props.loopBar}>
            [play song]
          </button>
        </div>
        <span class="song-stats">{totalBars} bar{totalBars === 1 ? '' : 's'} · {formatTime(totalSeconds)}</span>
      </div>

      <div class="slots" role="tablist" aria-label="Bars">
        {project.arrangement.map((s, i) => {
          const p = findPattern(project, s.patternId);
          return (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={i === selected}
              class={`slot ${i === selected ? 'selected' : ''} ${props.playingSlot === i ? 'playing' : ''}`}
              onClick={() => props.onSelect(i)}
            >
              <span class="slot-idx">{i + 1}</span>
              <span class="slot-name">{p.name}</span>
              <span class="slot-meta">
                {s.repeats > 1 ? `×${s.repeats} ` : ''}
                {s.tempo !== null ? `♩${s.tempo} ` : ''}
                {uses(s.patternId) > 1 ? '⧉' : ''}
              </span>
            </button>
          );
        })}
        <button type="button" class="slot add" onClick={props.onAdd} title="Add an empty bar after the selected one">+</button>
      </div>

      <div class="slot-detail">
        <label class="field" title={uses(pattern.id) > 1 ? `Renames the pattern on all ${uses(pattern.id)} bars that play it` : 'Name of the pattern this bar plays'}>
          <span>Pattern name</span>
          <input
            type="text"
            class="name-input"
            value={pattern.name}
            onChange={(e) => props.onRename((e.target as HTMLInputElement).value)}
          />
        </label>
        {project.patterns.length > 1 && (
          <label class="field" title="Make this bar play another pattern. Bars playing the same pattern change together (⧉). Nothing is deleted: a pattern no bar plays stays in this list as unused.">
            <span>Plays</span>
            <select value={pattern.id} onChange={(e) => props.onPattern((e.target as HTMLSelectElement).value)}>
              <optgroup label="In the song">
                {inSong.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}{uses(p.id) > 1 ? ` (${uses(p.id)} bars)` : ''}</option>
                ))}
              </optgroup>
              {unused.length > 0 && (
                <optgroup label="Unused">
                  {unused.map((p) => (
                    <option key={p.id} value={p.id}>{p.name} (unused)</option>
                  ))}
                </optgroup>
              )}
            </select>
          </label>
        )}
        {unused.length > 0 && (
          <button
            type="button"
            class="link-btn"
            onClick={props.onRemoveUnused}
            title={`Delete patterns no bar plays: ${unused.map((p) => p.name).join(', ')}`}
          >
            [remove {unused.length} unused]
          </button>
        )}
        <label class="field">
          <span>Repeat</span>
          <input type="number" min={1} max={MAX_REPEATS} value={slot.repeats} onChange={(e) => props.onRepeats(val(e))} />
        </label>
        <label class="check">
          <input
            type="checkbox"
            checked={slot.tempo !== null}
            onChange={(e) => props.onTempo((e.target as HTMLInputElement).checked ? effectiveTempo(project, selected) : null)}
          />
          <span>own tempo</span>
        </label>
        {slot.tempo !== null && (
          <label class="field">
            <span>BPM</span>
            <input type="number" min={20} max={400} value={slot.tempo} onChange={(e) => props.onTempo(val(e))} />
          </label>
        )}
        <div class="spacer" />
        <div class="slot-actions">
          <button type="button" class="link-btn" onClick={() => props.onMove(-1)} disabled={selected === 0} title="Move bar left">[&lt; move]</button>
          <button type="button" class="link-btn" onClick={() => props.onMove(1)} disabled={selected === project.arrangement.length - 1} title="Move bar right">[move &gt;]</button>
          <button type="button" class="link-btn" onClick={props.onDuplicate}>[duplicate]</button>
          <button type="button" class="link-btn" onClick={props.onDelete} disabled={project.arrangement.length === 1}>[delete]</button>
        </div>
      </div>
    </div>
  );
}
