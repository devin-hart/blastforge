import { useEffect, useRef, useState } from 'preact/hooks';
import type { HumanizeParams, Pattern, Project } from '../types/sequencer';
import { getHumanize, setHumanize, type HumanizeScope } from '../logic/edits';
import type { Store } from '../logic/history';
import { defaultHumanize, driftLimit, HUMANIZE_LIMITS, newSeed } from '../logic/humanizer';
import { SUBDIVISION_LABELS, secondsPerTick } from '../logic/timing';
import { Modal } from './Modal';

interface Props {
  store: Store;
  project: Project;
  pattern: Pattern;
  playing: boolean;
  onTogglePlay: () => void;
  onClose: () => void;
}

let sessionCounter = 0;

/**
 * Edits humanize params with live preview: every change is dispatched into one undo group,
 * so playback hears it immediately. Apply keeps the group; Cancel discards it.
 */
export function HumanizeModal({ store, project, pattern, playing, onTogglePlay, onClose }: Props) {
  const group = useRef(`humanize-${++sessionCounter}`).current;
  const [scopeKind, setScopeKind] = useState<'song' | 'pattern'>(pattern.humanize ? 'pattern' : 'song');
  const scope: HumanizeScope = scopeKind === 'song' ? { kind: 'song' } : { kind: 'pattern', patternId: pattern.id };
  const params = getHumanize(project, scope);

  const write = (next: HumanizeParams | null, at: HumanizeScope = scope) =>
    store.dispatch((p) => setHumanize(p, at, next), group);
  /** Scopes holding preview defaults the user hasn't touched; dropped when switching away. */
  const untouched = useRef(new Set<'song' | 'pattern'>());

  // Preview defaults as soon as a scope with no settings is shown.
  useEffect(() => {
    if (!getHumanize(store.get(), scope)) {
      write(defaultHumanize());
      untouched.current.add(scopeKind);
    }
  }, [scopeKind]);

  const switchScope = (next: 'song' | 'pattern') => {
    if (next === scopeKind) return;
    if (untouched.current.delete(scopeKind)) write(null);
    setScopeKind(next);
  };

  const cancel = () => {
    store.cancelGroup(group);
    onClose();
  };
  const apply = () => {
    store.endGroup();
    onClose();
  };
  const reset = () => {
    write(null);
    store.endGroup();
    onClose();
  };

  if (!params) return null; // first render before defaults are written
  const set = <K extends keyof HumanizeParams>(key: K, value: HumanizeParams[K]) => {
    untouched.current.delete(scopeKind);
    write({ ...params, [key]: value });
  };
  const cap = driftLimit({ ...params, timingDrift: HUMANIZE_LIMITS.timingDrift }, pattern);
  const ms = (ticks: number) => (ticks * secondsPerTick(project.tempo) * 1000).toFixed(1);
  const num = (e: Event) => Number((e.target as HTMLInputElement).value);
  const shared = project.arrangement.filter((s) => s.patternId === pattern.id).length;

  return (
    <Modal
      title="Humanize"
      wide
      allowSpacePlay
      onClose={cancel}
      footer={
        <>
          <div class="footer-left">
            <button type="button" class="link-btn" onClick={onTogglePlay}>[{playing ? 'stop' : 'play'}]</button>
            <button type="button" class="link-btn" onClick={() => set('seed', newSeed())} title="Same settings, new random values">[re-roll]</button>
            <button type="button" class="link-btn" onClick={reset} title="Remove humanize at this scope">[reset]</button>
          </div>
          <button type="button" class="link-btn" onClick={cancel}>[cancel]</button>
          <button type="button" class="link-btn primary" data-autofocus onClick={apply}>[apply]</button>
        </>
      }
    >
      <div class="hz-scope" role="radiogroup" aria-label="Scope">
        <label class="check">
          <input type="radio" name="hz-scope" checked={scopeKind === 'song'} onChange={() => switchScope('song')} />
          <span>whole song</span>
        </label>
        <label class="check">
          <input type="radio" name="hz-scope" checked={scopeKind === 'pattern'} onChange={() => switchScope('pattern')} />
          <span>this bar: “{pattern.name}”{shared > 1 ? ` (${shared} bars)` : ''}</span>
        </label>
      </div>
      {scopeKind === 'song' && pattern.humanize && (
        <p class="hz-note">This bar has its own settings, which override the song's.</p>
      )}
      {scopeKind === 'pattern' && <p class="hz-note">Overrides the song settings for this pattern.</p>}

      <div class="hz-grid">
        <label for="hz-vel">Velocity</label>
        <input id="hz-vel" type="range" min={0} max={HUMANIZE_LIMITS.velocityVariance} value={params.velocityVariance}
          onInput={(e) => set('velocityVariance', num(e))} />
        <span class="hz-val">±{params.velocityVariance}</span>

        <label for="hz-drift">Timing drift</label>
        <input id="hz-drift" type="range" min={0} max={HUMANIZE_LIMITS.timingDrift} value={params.timingDrift}
          onInput={(e) => set('timingDrift', num(e))} />
        <span class="hz-val">±{Math.min(params.timingDrift, cap)} ticks · {ms(Math.min(params.timingDrift, cap))} ms</span>

        <label for="hz-bias">Push / pull</label>
        <input id="hz-bias" type="range" min={-HUMANIZE_LIMITS.bias} max={HUMANIZE_LIMITS.bias} value={params.bias}
          onInput={(e) => set('bias', num(e))} />
        <span class="hz-val">
          {params.bias === 0 ? 'on the grid' : `${params.bias < 0 ? 'ahead' : 'behind'} ${Math.abs(params.bias)} ticks · ${ms(Math.abs(params.bias))} ms`}
        </span>
      </div>
      {params.timingDrift > cap && (
        <p class="hz-note">Drift is capped at {cap} ticks on the {SUBDIVISION_LABELS[pattern.subdivision]} grid (⅛ of a step).</p>
      )}

      <div class="hz-checks">
        <label class="check">
          <input type="checkbox" checked={params.protectAccents} onChange={(e) => set('protectAccents', (e.target as HTMLInputElement).checked)} />
          <span>protect accents (vel ≥ 115 stays within ±3)</span>
        </label>
        <label class="check">
          <input type="checkbox" checked={params.flamGuard} onChange={(e) => set('flamGuard', (e.target as HTMLInputElement).checked)} />
          <span>flam guard (hits on the same step stay together)</span>
        </label>
        <label class="check">
          <input type="checkbox" checked={params.lockRepeats} onChange={(e) => set('lockRepeats', (e.target as HTMLInputElement).checked)} />
          <span>same feel every repeat</span>
        </label>
      </div>
    </Modal>
  );
}
