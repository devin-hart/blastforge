import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { BarTimeline } from './components/BarTimeline';
import { Guide } from './components/Guide';
import { HumanizeModal } from './components/HumanizeModal';
import { PresetSection } from './components/PresetSection';
import { RowFillMenu } from './components/RowFillMenu';
import { StepGrid } from './components/StepGrid';
import { FileBar, PlaybackStrip } from './components/TransportBar';
import { usePlayback } from './components/usePlayback';
import { useShortcuts } from './components/useShortcuts';
import { useConfirm } from './components/useConfirm';
import { useProject } from './components/useStore';
import { useProjectFiles } from './components/useProjectFiles';
import { VelocityLane } from './components/VelocityLane';
import { TimingLane } from './components/TimingLane';
import type { LaneMode } from './components/LaneModeToggle';
import { useBarView } from './components/useBarView';
import { ViewBarsPicker } from './components/ViewBarsPicker';
import { isMidiClip } from './midi/clipboard';
import { useGridEdits } from './components/useGridEdits';
import {
  addSlot, clonePattern,
  copyName, deleteSlot, duplicateSlot, fillRow, insertPatternSlot, moveSlot,
  removeUnusedPatterns, renamePattern, renameSlotPattern, selectionAfterDelete, setSlotPattern, unusedPatterns, setSlotRepeats, setSlotTempo, type FillMode } from './logic/arrangement';
import { remapPattern, setTempo, subdivisionFor, toggleMute, toggleSolo } from './logic/edits';
import { createStore, type Edit } from './logic/history';
import { loadSession, saveSession } from './logic/persistence';
import { createProject, findPattern } from './logic/project';
import { SUBDIVISION_LABELS } from './logic/timing';
import type { Pattern, Subdivision, TimeSignature } from './types/sequencer';

const session = loadSession();
const store = createStore(session.kind === 'ok' ? session.project : createProject());
let clipboard: Pattern | null = null;
const AUTOSAVE_MS = 400;
const NOTE_MS = 2600;
let noteCounter = 0;

export function App() {
  const project = useProject(store);
  const [selectedRaw, setSelected] = useState(0);
  const selected = Math.min(selectedRaw, project.arrangement.length - 1); // undo can remove slots
  const pattern = findPattern(project, project.arrangement[selected].patternId);
  const [loopBar, setLoopBar] = useState(true);
  const [focusTrack, setFocusTrack] = useState('snare');
  const [excludeMuted, setExcludeMuted] = useState(false);
  const [error, setError] = useState<string | null>(session.kind === 'error' ? session.message : null);
  const [note, setNote] = useState<{ id: number; text: string } | null>(null);
  const [menu, setMenu] = useState<{ trackId: string; x: number; y: number } | null>(null);
  const [confirm, confirmDialog] = useConfirm();
  const [humanizeOpen, setHumanizeOpen] = useState(false);

  const view = useBarView(project, selected);
  const loopRef = useRef({ loopBar, selected, view });
  loopRef.current = { loopBar, selected, view };

  const fail = (err: unknown) => setError(err instanceof Error ? err.message : String(err));
  /** Short confirmation toast at the bottom of the screen (visible wherever you've scrolled). */
  const flash = (text: string) => {
    const id = ++noteCounter;
    setNote({ id, text });
    setTimeout(() => setNote((n) => (n?.id === id ? null : n)), NOTE_MS);
  };
  /** Dispatch an edit, surfacing thrown errors instead of crashing the UI. */
  const run = (edit: Edit, group?: string) => {
    try {
      store.dispatch(edit, group);
    } catch (err) {
      fail(err);
    }
  };

  // Autosave: debounced write after each change; failures are shown, not swallowed.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsub = store.subscribe(() => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        try {
          saveSession(store.get());
        } catch (err) {
          fail(err);
        }
      }, AUTOSAVE_MS);
    });
    return () => { clearTimeout(timer); unsub(); };
  }, []);

  const files = useProjectFiles({ store, confirm, fail, flash, onReplaced: () => setSelected(0) });

  const { playing, loading, playhead, togglePlay, unlock, audition, previewing, preview, stopPreview } = usePlayback({
    store,
    // [loop bar] loops every bar on screen, so you hear what you see.
    loopRange: () => {
      const { loopBar: on, view: v } = loopRef.current;
      return on ? [v.start, v.loopEnd] : null;
    },
    onSlotChange: setSelected,
    onError: setError,
  });

  useShortcuts({
    togglePlay,
    undo: () => store.undo(),
    redo: () => store.redo(),
    copy: () => {
      clipboard = findPattern(store.get(), store.get().arrangement[loopRef.current.selected].patternId);
      flash(`copied bar “${clipboard.name}”. Ctrl+V pastes it as a new bar`);
      return `BlastForge bar “${clipboard.name}”`;
    },
    clipboardFailed: fail,
    paste: (text) => {
      if (isMidiClip(text)) {
        const at = files.pasteClip(text, loopRef.current.selected);
        if (at !== null) setSelected(at);
        return;
      }
      if (!clipboard) return flash('nothing to paste: copy a bar (Ctrl+C), or a MIDI item in REAPER');
      const clip = clipboard;
      const at = loopRef.current.selected;
      run((p) => insertPatternSlot(p, at, clonePattern(clip, copyName(p, clip.name))));
      setSelected(at + 1);
    },
  });

  const regrid = async (ts: TimeSignature, sub: Subdivision) => {
    try {
      const r = remapPattern(store.get(), pattern.id, ts, sub);
      const warnings: string[] = [];
      if (r.dropped) warnings.push(`${r.dropped} hit(s) fall outside the new bar and will be removed.`);
      if (r.offGrid) warnings.push(`${r.offGrid} hit(s) don't land on the ${SUBDIVISION_LABELS[sub]} grid. They'll snap to the nearest step and keep their exact timing as a micro-offset.`);
      if (warnings.length) {
        const ok = await confirm({
          title: `Change to ${ts.join('/')} · ${SUBDIVISION_LABELS[sub]}?`,
          message: warnings.map((w) => <p key={w}>{w}</p>),
          confirmLabel: 'change grid',
        });
        if (!ok) return;
      }
      store.dispatch(() => r.project);
    } catch (err) {
      fail(err);
    }
  };

  // Click-to-hear: the first cell of a grid click/drag plays at its new velocity; the velocity lane plays on release.
  const [laneMode, setLaneMode] = useState<LaneMode>('velocity');
  const removeBar = (index: number) => {
    run((p) => deleteSlot(p, index));
    setSelected(selectionAfterDelete(selected, index));
  };
  const { selectSlot, onSetCell, onSetNudge, onLaneGestureEnd } = useGridEdits({ store, run, audition, setSelected });

  const closeMenu = useCallback(() => setMenu(null), []);
  const focused = project.tracks.find((t) => t.id === focusTrack) ?? project.tracks[0];

  return (
    <div class="app">
      <header class="app-header">
        <h1 class="logo">BlastForge</h1>
        <p class="tagline">black metal drum sequencer · program, preview, export MIDI</p>
      </header>

      {error && (
        <div class="error" role="alert">
          <span>{error}</span>
          <button type="button" class="link-btn" onClick={() => setError(null)}>[ dismiss ]</button>
        </div>
      )}

      <section class="band presets-band">
        <PresetSection {...{ project, pattern, run, confirm, flash, fail, store, selected, previewing, preview, stopPreview }} />
      </section>

      <section class="band editor">
        <PlaybackStrip
          playing={playing}
          loading={loading}
          tempo={project.tempo}
          onTogglePlay={togglePlay}
          onTempo={(bpm) => run((p) => setTempo(p, bpm), 'tempo')}
          onTempoEnd={() => store.endGroup()}
          loopBar={loopBar}
          onLoopBar={setLoopBar}
          humanizeScope={pattern.humanize ? 'bar' : project.humanize ? 'song' : null}
          onHumanize={() => setHumanizeOpen(true)}
        >
          <ViewBarsPicker viewBars={view.viewBars} onChange={view.setViewBars} />
        </PlaybackStrip>
        <StepGrid
          segments={view.segments}
          tracks={project.tracks}
          selectedSlot={selected}
          onSelectSlot={selectSlot}
          canRemove={project.arrangement.length > 1}
          onRemoveSlot={removeBar}
          onRenameSlot={(i, name) => run((p) => renameSlotPattern(p, i, name))}
          playhead={playhead}
          focusTrack={focused.id}
          onFocus={setFocusTrack}
          onSetCell={onSetCell}
          onGestureEnd={() => store.endGroup()}
          onToggleMute={(id) => run((p) => toggleMute(p, id))}
          onToggleSolo={(id) => run((p) => toggleSolo(p, id))}
          onRowMenu={(trackId, x, y) => setMenu({ trackId, x, y })}
          onFirstInteraction={unlock}
        />
        {laneMode === 'velocity' ? (
          <VelocityLane segments={view.segments} track={focused} selectedSlot={selected} onSelectSlot={selectSlot} onSetCell={onSetCell} onGestureEnd={onLaneGestureEnd} mode={laneMode} onMode={setLaneMode} />
        ) : (
          <TimingLane segments={view.segments} track={focused} selectedSlot={selected} onSelectSlot={selectSlot} onSetNudge={onSetNudge} onGestureEnd={() => store.endGroup()} mode={laneMode} onMode={setLaneMode} />
        )}
      </section>

      <BarTimeline
        project={project}
        selected={selected}
        playingSlot={playhead?.slotIndex ?? null}
        onSelect={setSelected}
        onTimeSignature={(ts) => regrid(ts, subdivisionFor(ts, pattern.subdivision))}
        onSubdivision={(sub) => regrid(pattern.timeSignature, sub)}
        onAdd={() => { run((p) => addSlot(p, selected)); setSelected(selected + 1); }}
        onDuplicate={() => { run((p) => duplicateSlot(p, selected)); setSelected(selected + 1); }}
        onDelete={() => removeBar(selected)}
        onRemoveAt={removeBar}
        onMove={(d) => {
          const to = selected + d;
          if (to < 0 || to >= project.arrangement.length) return;
          run((p) => moveSlot(p, selected, d));
          setSelected(to);
        }}
        onRepeats={(n) => run((p) => setSlotRepeats(p, selected, n))}
        onTempo={(bpm) => run((p) => setSlotTempo(p, selected, bpm))}
        onPattern={(id) => run((p) => setSlotPattern(p, selected, id))}
        onRename={(name) => run((p) => renamePattern(p, pattern.id, name))}
        onRemoveUnused={async () => {
          const unused = unusedPatterns(store.get());
          const names = unused.map((x) => `“${x.name}”`).join(', ');
          const one = unused.length === 1;
          if (await confirm({
            title: one ? 'Remove unused pattern?' : `Remove ${unused.length} unused patterns?`,
            message: <><p>No bar plays {names}. {one ? 'It' : 'They'} will be deleted.</p><p>Ctrl+Z undoes it.</p></>,
            confirmLabel: 'remove',
          })) {
            run(removeUnusedPatterns);
          }
        }}
      />

      <FileBar
        excludeMuted={excludeMuted}
        onExcludeMuted={setExcludeMuted}
        onImportMid={files.importMid}
        onSaveJson={files.saveJson}
        onLoadJson={files.loadJson}
        onCopyLink={files.copyLink}
        onCopyReaper={() => files.copyForReaper(excludeMuted)}
        onExport={() => files.exportMid(excludeMuted)}
      />

      <Guide />

      {note && (
        <div class="toast" role="status" aria-live="polite" key={note.id}>
          {note.text}
        </div>
      )}

      {confirmDialog}
      {files.elements}


      {humanizeOpen && (
        <HumanizeModal
          store={store}
          project={project}
          pattern={pattern}
          playing={playing}
          onTogglePlay={togglePlay}
          onClose={() => setHumanizeOpen(false)}
        />
      )}

      {menu && (
        <RowFillMenu
          x={menu.x}
          y={menu.y}
          trackName={project.tracks.find((t) => t.id === menu.trackId)?.name ?? menu.trackId}
          onPick={(mode: FillMode) => run((p) => fillRow(p, pattern.id, menu.trackId, mode))}
          onClose={closeMenu}
        />
      )}

      <dh-footer>
        <div class="footer-credit">
          samples: <a href="https://github.com/sfzinstruments/DrumGizmo.MuldjordKit">[DrumGizmo Muldjord Kit]</a>{' '}
          by the DrumGizmo team, <a href="https://creativecommons.org/licenses/by/4.0/">[CC-BY-4.0]</a>
        </div>
      </dh-footer>
    </div>
  );
}
