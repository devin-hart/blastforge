import { useEffect, useRef, useState } from 'preact/hooks';
import { AudioEngine } from './audio/engine';
import { StepGrid } from './components/StepGrid';
import { TransportBar } from './components/TransportBar';
import { useProject } from './components/useStore';
import { VelocityLane } from './components/VelocityLane';
import { remapPattern, setCell, setTempo, subdivisionFor, toggleMute, toggleSolo } from './logic/edits';
import { createStore } from './logic/history';
import { createProject, stepCountOf } from './logic/project';
import { SUBDIVISION_LABELS, TICKS_PER_STEP } from './logic/timing';
import { downloadMidi } from './midi/exporter';
import type { Subdivision, TimeSignature } from './types/sequencer';

const store = createStore(createProject());
const engine = new AudioEngine();
let audioUnlocked = false;

/** Elements where Space must keep its normal meaning (typing, opening a select, toggling a checkbox). */
function spaceBelongsTo(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return true;
  return target instanceof HTMLInputElement && target.type !== 'range';
}

export function App() {
  const project = useProject(store);
  // Phase 1: a single pattern in a single slot. Multi-pattern arrangement is Phase 2.
  const pattern = project.patterns[0];
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [playStep, setPlayStep] = useState<number | null>(null);
  const [focusTrack, setFocusTrack] = useState('snare');
  const [excludeMuted, setExcludeMuted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  engine.onError = (err) => {
    setPlaying(false);
    setError(err.message);
  };

  useEffect(() => {
    if (!playing) {
      setPlayStep(null);
      return;
    }
    let raf = 0;
    const frame = () => {
      const t = engine.positionTicks();
      const p = store.get().patterns[0];
      const tps = TICKS_PER_STEP[p.subdivision];
      const bar = stepCountOf(p) * tps;
      setPlayStep(t === null ? null : Math.floor((((t % bar) + bar) % bar) / tps));
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const fail = (err: unknown) => setError(err instanceof Error ? err.message : String(err));

  const unlockAudio = () => {
    if (audioUnlocked) return;
    audioUnlocked = true;
    setLoading(true);
    engine.unlock().then(() => setLoading(false), (err) => { setLoading(false); fail(err); });
  };

  const togglePlay = () => {
    if (engine.isPlaying) {
      engine.stop();
      setPlaying(false);
      return;
    }
    setError(null);
    setLoading(true);
    engine.play(store.get).then(
      () => { setLoading(false); setPlaying(true); },
      (err) => { setLoading(false); fail(err); },
    );
  };

  const togglePlayRef = useRef(togglePlay);
  togglePlayRef.current = togglePlay;

  // Space: play/stop. Handled on keydown; keyup is also swallowed so a focused button isn't clicked too.
  useEffect(() => {
    const isSpace = (e: KeyboardEvent) => e.code === 'Space' && !e.ctrlKey && !e.metaKey && !e.altKey;
    const down = (e: KeyboardEvent) => {
      if (!isSpace(e) || spaceBelongsTo(e.target)) return;
      e.preventDefault();
      if (!e.repeat) togglePlayRef.current();
    };
    const up = (e: KeyboardEvent) => {
      if (isSpace(e) && !spaceBelongsTo(e.target)) e.preventDefault();
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

  const regrid = (ts: TimeSignature, sub: Subdivision) => {
    try {
      const r = remapPattern(store.get(), pattern.id, ts, sub);
      const warnings: string[] = [];
      if (r.dropped) warnings.push(`${r.dropped} hit(s) fall outside the new bar and will be removed.`);
      if (r.offGrid) warnings.push(`${r.offGrid} hit(s) don't land on the ${SUBDIVISION_LABELS[sub]} grid; they'll snap to the nearest step and keep their exact timing as a micro-offset.`);
      if (warnings.length && !window.confirm(`${warnings.join('\n')}\n\nContinue?`)) return;
      store.dispatch(() => r.project);
    } catch (err) {
      fail(err);
    }
  };

  const onSetCell = (trackId: string, step: number, velocity: number | null, group: string) => {
    try {
      store.dispatch((p) => setCell(p, pattern.id, trackId, step, velocity), group);
    } catch (err) {
      fail(err);
    }
  };

  const focused = project.tracks.find((t) => t.id === focusTrack) ?? project.tracks[0];

  return (
    <div class="app">
      <header class="app-header">
        <h1 class="logo">BlastForge</h1>
        <p class="tagline">black metal drum sequencer · program, preview, export MIDI</p>
      </header>

      <TransportBar
        playing={playing}
        loading={loading}
        tempo={project.tempo}
        timeSignature={pattern.timeSignature}
        subdivision={pattern.subdivision}
        excludeMuted={excludeMuted}
        onTogglePlay={togglePlay}
        onTempo={(bpm) => store.dispatch((p) => setTempo(p, bpm), 'tempo')}
        onTempoEnd={() => store.endGroup()}
        onTimeSignature={(ts) => regrid(ts, subdivisionFor(ts, pattern.subdivision))}
        onSubdivision={(sub) => regrid(pattern.timeSignature, sub)}
        onExcludeMuted={setExcludeMuted}
        onExport={() => {
          try {
            downloadMidi(store.get(), { excludeMuted });
          } catch (err) {
            fail(err);
          }
        }}
      />

      {error && (
        <div class="error" role="alert">
          <span>{error}</span>
          <button type="button" class="link-btn" onClick={() => setError(null)}>[ dismiss ]</button>
        </div>
      )}

      <section class="dh-card editor">
        <StepGrid
          pattern={pattern}
          tracks={project.tracks}
          playStep={playStep}
          focusTrack={focused.id}
          onFocus={setFocusTrack}
          onSetCell={onSetCell}
          onGestureEnd={() => store.endGroup()}
          onToggleMute={(id) => store.dispatch((p) => toggleMute(p, id))}
          onToggleSolo={(id) => store.dispatch((p) => toggleSolo(p, id))}
          onFirstInteraction={unlockAudio}
        />
        <VelocityLane pattern={pattern} track={focused} onSetCell={onSetCell} onGestureEnd={() => store.endGroup()} />
        <p class="hint">
          click: accent → normal → ghost → off · right-click / alt+click: clear · drag: paint row ·
          click a track name to edit its velocities below · space: play/stop
        </p>
      </section>

      <footer class="app-footer">
        <a href="https://dirthaven.net">[dirthaven.net]</a>
        <span class="pipe">|</span>
        <span>
          samples: <a href="https://github.com/sfzinstruments/DrumGizmo.MuldjordKit">[DrumGizmo Muldjord Kit]</a>{' '}
          by the DrumGizmo team, <a href="https://creativecommons.org/licenses/by/4.0/">[CC-BY-4.0]</a>
        </span>
      </footer>
    </div>
  );
}
