# BlastForge — SPEC

Browser-based black metal drum step sequencer. Programs, humanizes and round-trips `.mid` drum tracks. Hosted at `drums.dirthaven.net`. Free, non-commercial public resource.

## Goal
Zero-backend web app that lets anyone program extreme metal drum parts (blasts, skank beats, triplet grooves, fills) on a step grid, preview them with real acoustic samples, humanize them non-destructively, and export DAW-ready `.mid` (or re-import existing `.mid` without losing feel).

## Current Status
- **Presets + layout** (2026-12-16). 28 presets in 5 groups, each with a ▶ preview that loops it at the selected bar's tempo without touching the song; play/BPM row moved from the top card to just above the presets and grid. 129 Vitest tests pass; build passes; preview and layout checked in the browser (sound not listened to).
- **Live at https://drums.dirthaven.net** (2026-12-12, Vercel, auto-deploys `main`). Checked live: current build served over HTTPS, manifest + 52 samples load (audio/ogg), playback runs, share link generated on the live origin opens the same song in a fresh tab, no console errors.
- **Phase 5 done — roadmap complete** (2026-12-12). Working: `[copy link]` puts the song in the URL fragment (`#s=`, compact format + deflate-raw + base64url; dirt_haven 431 chars, KVLT ~1.7k); opening a link (page load or hash change) confirms before replacing a non-empty song, is undoable, and clears the fragment; damaged/cut-off/newer links show clear errors. Humanizer re-keyed so shared songs keep their exact feel. 85 Vitest tests pass; build passes; browser click-through done.
- **Phase 4 done** (2026-12-12). Working: velocity-layered preview (52 samples, 4 layers × 2 takes for kick/snare, round-robin, (v/top)² gain); `.mid` import via button or drag-and-drop (replaces song after confirm, undoable), verified identical round-trip on both `drum-maker` files; debounced localStorage autosave with restore on open and loud fallback for unreadable sessions; user presets ("Yours" group, save/apply/delete); `.json` project save/load. 80 Vitest tests pass; build passes; browser click-through done.
- **Phase 3 done** (2026-12-12). Working: humanizer (derived clipped-Gaussian offsets, ⅛-step drift cap, accent protection, flam guard, lockRepeats, song/bar scopes) applied in render for playback + export; Humanize dialog with live preview (cancel discards via `store.cancelGroup`), re-roll, reset, in-dialog play + Space; transport badge `[humanize · song|bar]`. Themed confirm dialog replaced all `window.confirm`. 60 Vitest tests pass; build passes; browser click-through done.
- **Phase 2 done** (2026-12-12). Working: song timeline (add/duplicate/delete/reorder bars, repeats, per-bar tempo, pattern linking with ⧉ marker, rename), loop-bar vs play-song with follow and seamless mode switching, 8 presets, row fill menu, undo/redo + bar copy/paste shortcuts, multi-bar export with tempo/meter changes. 50 Vitest tests pass; build passes; browser click-through done.
- **Phase 1 done** (2026-12-12). Working: 14-track grid (click cycle, right/alt-clear, drag paint with gap fill), velocity lane (drag with interpolation), play/stop with lookahead scheduler (verified sample-exact intervals, smooth mid-play tempo changes), BPM, meter, subdivision remap with confirm, mute/solo, `.mid` export (Type 1, ch 10), Space play/stop, undo store.
- Not yet verified: Safari `.ogg` decoding; touch devices; how humanized playback *sounds* (schedule verified, not listened to).

## Next Step
- Roadmap done. Open items: listen-test velocity layers + humanize, Safari `.ogg`, touch devices. Then pick from the Backlog.

---

## 1. Stack
| Area | Choice |
| :--- | :--- |
| Build | Vite + TypeScript |
| UI | Preact (modules < ~300 lines) |
| Styling | Plain CSS Grid; dirthaven.net demo-tape look (black strip, muted red `#5e1a22`, bone text `#d9d2c5`, link red `#c4434f`, Courier New mono headers via `--type`) |
| Audio | Native Web Audio API (`AudioBufferSourceNode` + lookahead scheduler). No Tone.js. |
| MIDI | `@tonejs/midi` (read + write) |
| Persistence | `localStorage` + JSON project export/import |
| Tests | Vitest, pure logic only (timing, humanizer, MIDI round-trip). No UI tests. |
| Hosting | Separate Vercel project, custom domain `drums.dirthaven.net` (user attaches domain/DNS) |

## 2. Timing
- `480 PPQ` internally.
- Ticks per step: `8`=240 · `16`=120 · `32`=60 · `16T`=80 · `32T`=40.
- `barTicks = numerator × (4 / denominator) × 480`.
- **`stepsCount` is derived**, never stored: `barTicks / ticksPerStep`. A subdivision is only offered for a time signature if this divides evenly (e.g. 4/4 @ 16T = 24 steps; 6/8 @ 16 = 12 steps; 5/16 @ 16T = invalid).

## 3. Data Model (schema v1)
```json
{
  "version": 1,
  "title": "Untitled Black Metal Track",
  "tempo": 210,
  "ppq": 480,
  "drumMapId": "gm",
  "humanize": null,
  "tracks": [
    { "id": "china", "name": "China", "midiNote": 52, "mute": false, "solo": false, "hidden": false, "sampleKey": "china" }
  ],
  "patterns": [
    {
      "id": "pat-1",
      "name": "Intro Blast",
      "timeSignature": [4, 4],
      "subdivision": "16",
      "humanize": null,
      "hits": [
        {
          "id": "h-1",
          "trackId": "kick",
          "stepIndex": 0,
          "velocity": 120,
          "microTimingOffset": 0
        }
      ]
    }
  ],
  "arrangement": [
    { "id": "slot-1", "patternId": "pat-1", "repeats": 4, "tempo": null }
  ]
}
```
- **Patterns vs. arrangement:** patterns are a library; the song is an ordered list of slots `{patternId, repeats, tempo?}`. Editing a pattern updates every slot using it. "Duplicate" creates a new independent pattern.
- **Tempo:** `project.tempo` is the default; a slot's `tempo` (if set) applies from that slot until the next slot that sets one. Exported as tempo meta-events.
- **Multiple hits per cell:** `hits` is a flat list; several hits may share `trackId` + `stepIndex` (flams, imported doubles), each with its own `microTimingOffset`. Grid shows a stacked marker.
- **State & undo:** every edit is a pure function `(project) → new project` dispatched through one store; the store keeps past/future snapshots (cap 200) for undo/redo. Components never mutate the project.
- **Hit ids** are stable; humanize randomness is keyed on them (§5).
- **Versioning:** `version` is an integer. Loading runs `migrate(project)` stepping through `v(n) → v(n+1)` functions; unknown future versions are rejected with an error, not silently loaded.

### 3.1 Default track list (top → bottom, GM notes)
| id | Name | Note | Sample |
| :--- | :--- | :--- | :--- |
| `china` | China | 52 | china |
| `crash` | Crash | 49 | crash |
| `crash2` | Crash 2 | 57 | crash2 |
| `splash` | Splash | 55 | splash *(CrashR pitched ×1.5)* |
| `ride` | Ride | 51 | ride |
| `ride_bell` | Ride Bell | 53 | ride_bell |
| `hat_open` | Hi-Hat Open | 46 | hat_open |
| `hat_closed` | Hi-Hat Closed | 42 | hat_closed |
| `hat_pedal` | Hi-Hat Pedal | 44 | hat_pedal |
| `tom_high` | High Tom | 48 | tom_high |
| `tom_mid` | Mid Tom | 45 | tom_mid |
| `tom_floor` | Floor Tom | 41 | tom_floor |
| `snare` | Snare | 38 | snare (4 layers × 2 takes) |
| `kick` | Kick | 36 | kick (4 layers × 2 takes) |

Tracks can be hidden per project. Only a GM map ships initially, labelled "General MIDI".

## 4. Grid Interaction
- **Left-click** cycles Off → Accent `122` → Normal `95` → Ghost `65` → Off. On a stacked cell it acts on the primary hit (offset closest to 0).
- **Right-click / Alt+click** clears the cell (all stacked hits).
- **Click+drag** paints the state of the first cell across steps.
- **Row fill menu** (right-click track name): every step · every 2nd (even) · every 2nd (odd) · quarter notes · clear row. Fills use the Normal tier (95) unless the row already has an accent pattern to keep.
- **Velocity lane** under the grid for the focused track: drag bars to set any velocity 1–127. Cells shade by velocity, so non-tier values (e.g. imported 87) display correctly; left-click cycling snaps to the 3 tiers.
- **Subdivision change** per pattern: hits whose tick position lands exactly on the new grid are remapped; others prompt "N hits will be dropped / moved to nearest step (kept as microTiming)" before applying.

## 5. Humanizer (non-destructive, derived)
Offsets are **not stored per hit**. They are computed at playback/export from humanize params + a hash of `(seed, slotIndex, repeatIndex, trackId@stepIndex~microTimingOffset)`, so repeated slots get different feel and edits never reshuffle other hits. Keys use positions and hit content, never generated ids, so share links, backups and undo reproduce the same feel; moving a bar to another position re-rolls its feel. The seed only picks *which* values; params bound *how far*.

- **Params** (`HumanizeParams`): `seed`, `velocityVariance` (0–25), `protectAccents` (bool; base velocity ≥ 115 limited to ±3), `timingDrift` (0–15 **ms**), `bias` (−10…+10 **ms**); ms are converted to ticks at the bar's effective tempo, so the feel is the same at any BPM, `flamGuard` (bool), `lockRepeats` (bool).
- **Defaults** when the modal opens with no params: velocity ±10, drift ±8 ms (σ ≈ 4 ms), bias 0, protectAccents on, flamGuard on, lockRepeats off.
- **Distribution:** Gaussian, σ = limit / 2, clipped to ±limit. Most hits land near zero; extremes are rare.
- **Step-relative timing cap:** effective drift limit (ticks) = `min(msToTicks(timingDrift, bpm), floor(ticksPerStep / 4))` → at most 30 ticks @ 16ths, 15 @ 32nds, 20 @ 16T, 10 @ 32T. Bias is not capped.
- **`lockRepeats`:** when on, `repeatIndex` is dropped from the hash, so every repeat of a slot gets identical offsets.
- **Scopes map to where params are stored:** Entire Song → `project.humanize`; Current Pattern → `pattern.humanize`. Pattern wins over song. (No Selection scope.)
- **Flam Guard:** hits sharing (slot, repeat, stepIndex) get one shared drift value; each drum adds its own jitter of up to ±4 ms (≤ 8 ms between drums: loose limbs, never an accidental flam), clamped to the drift limit. All hits of one drum on a step share that jitter, so deliberate flams (grace note + main hit) keep their exact spacing.
- **Actions:** Apply (write params at scope), Re-Roll (new `seed` at scope), Reset (null params at scope, closes the dialog).
- **Live preview:** dialog edits are dispatched into one undo group so playback hears them; Cancel/Esc discards the group (`store.cancelGroup`), Apply keeps it as one undo step. Opening a scope with no settings previews the defaults; untouched defaults are dropped when switching scope.
- Final values:
  - `finalTick = slotStartTick + repeatIndex × barTicks + stepIndex × ticksPerStep + microTimingOffset + humanizeTick`
  - `finalVelocity = clamp(velocity + humanizeVelocity, 1, 127)`

## 6. Audio Preview
- Samples: DrumGizmo **Muldjord Kit** (CC-BY-4.0), close mic + overheads summed to mono, trimmed ≤ 2.5 s, Ogg q2, total ≤ ~1 MB (currently 52 files, 652 KB). Generated by `scripts/fetch-samples.sh`; source FLACs never committed. Attribution in footer + `CREDITS.md`.
- Format: `.ogg`; verify Safari decoding — if it fails, switch to `.mp3` (log under Decisions).
- **Velocity layers + round-robin:** `public/samples/manifest.json` (written by the script) lists, per sample key, layers ascending by `minVelocity`, each with 1+ takes. Kick/snare: 4 layers (1/51/77/102) × 2 takes; hats, ride, ride bell, toms: 3 layers; cymbals: 2. The engine picks the highest layer ≤ velocity and rotates takes per layer.
- **Gain curve:** `(velocity / layerTop)²` (≈ 40·log10, the usual sampler curve), times a per-key trim (`TRIM_DB` in `src/audio/samples.ts`).
- Tracks with an empty `sampleKey` (unmapped imported notes) are silent in preview and export normally.
- **Click-to-hear:** clicking a grid square plays that drum at the hit's new velocity (each step of the loud → normal → ghost cycle; clearing is silent). A drag-paint plays only its first square; the velocity lane plays once on release at the last velocity set. Muted/soloed state is ignored (you clicked it); works while the song plays; rows with no sample stay silent. `AudioEngine.audition()`.
- **Choke group:** hat_closed and hat_pedal cut a ringing hat_open.
- Lookahead scheduler: 25 ms timer, 100 ms schedule-ahead, driven by `AudioContext.currentTime`. Playhead UI reads the audio clock via `requestAnimationFrame` (no timer drift).
- `AudioContext` created/resumed on first user gesture (Play or grid click).
- Mute/solo affect preview only.

## 7. MIDI Export
- SMF **Type 1**, one drum track, **channel 10** (index 9), 480 PPQ.
- Every note **60 ticks** long.
- Tempo + time signature meta-events at each change point.
- **Muted tracks are exported** by default; checkbox "Exclude muted tracks".
- Negative ticks clamped to 0 (only possible at song start).

### 7.1 Paste into REAPER
- **Verified by the user (2026-12-12)** in REAPER under Wine 9 on Linux with SWS 2.14.0.7: copy → run script → item inserted.
- `[copy for Reaper]` (setup steps in the How it works guide) copies `src/midi/clipboard.ts` text; honours "exclude muted". Blocked clipboard → copy dialog with the text selected.
- Script `public/reaper/BlastForge_paste.lua` (served at `/reaper/BlastForge_paste.lua`): requires SWS; message boxes for no SWS, no selected track, not a BlastForge clip, newer clip version, damaged clip, insert failure (file path given).

### 7.2 Paste from REAPER
- `public/reaper/BlastForge_copy.lua` (user-supplied, fixed 2026-12-13) writes a `BLASTFORGE-MIDI 1` clip via SWS `CF_SetClipboard`. Run from the arrange view (Main section, the normal case): every selected MIDI item as one clip from the earliest item's start; open MIDI editors are ignored (user: copying must not need the editor). Run from the MIDI Editor section (optional): that editor's selected notes, or its whole item. Only notes inside the item's edges are copied; looped items copy the source once. The .mid carries the tempo and time signature at the clip start (`TimeMap_GetTimeSigAtTime`).
- Ctrl+V in BlastForge reads the system clipboard through the browser `paste` event (no permission prompt). A clip is imported with `importMidi` and inserted after the selected bar by `insertClip` (`src/logic/pasteClip.ts`) as one undo step: the clip's first bar gets the clip tempo if it differs, and the bar after the clip is pinned to its old tempo. Anything else on the clipboard → the copied bar is pasted as before.
- Ctrl+C on a bar also writes `BlastForge bar "…"` to the system clipboard (`copy` event, or `navigator.clipboard.writeText` if the event doesn't fire), so the most recent copy, here or in REAPER, is what Ctrl+V pastes. Keydown only starts a fallback; copy/paste events fire synchronously during the keydown's default action.

## 8. MIDI Import
- File picker or drag-and-drop. Accept all notes from all tracks/channels.
- Scale ticks to 480 PPQ. Honour mid-file tempo and time-signature changes: bars split at time-signature changes; tempo changes become slot tempos.
- Subdivision per bar: the **coarsest** valid grid (tried 16, 16T, 32, 32T, 8) whose residuals all stay within ¼ step (the humanizer's drift cap), so humanized 16ths stay 16ths (push/pull adds on top and can still exceed it); if none fits, the grid with the smallest max residual.
- Each bar becomes its own pattern; **identical consecutive bars (same meter, grid, hits, tempo) merge into one slot with `repeats`** (lossless).
- Each note → nearest `stepIndex`; residual → `microTimingOffset`. A note rounding past the bar end goes to step 0 of the next bar.
- Velocity `Math.round(note.velocity × 127)`.
- Unmapped note numbers append rows `note-N` ("Note N", empty `sampleKey`).
- Meter/tempo changes that fall mid-bar apply at that bar and produce a visible warning.
- Import replaces the whole song (themed confirm if the current song has hits; Ctrl+Z restores it). Title from the MIDI track name, else the file name.

## 9. Directory Layout (planned)
```text
public/samples/        # generated, committed (≤ ~1 MB) + manifest.json
scripts/fetch-samples.sh
src/types/sequencer.ts
src/data/drumMaps.ts, presets.ts
src/audio/engine.ts
src/midi/exporter.ts, importer.ts
src/logic/humanizer.ts, project.ts (migrate, derived values), history.ts (undo/redo)
src/**/*.test.ts       # Vitest, colocated with logic
src/components/TransportBar, RowFillMenu, BarTimeline, StepGrid, VelocityLane, PresetPanel, HumanizeModal
src/App.tsx
```

## 10. Presets (indices are 0-based)
| Preset | Subdiv | Pattern |
| :--- | :--- | :--- |
| Traditional Blast | 16/32 | Kick + Ride/Hat on even steps (0,2,4…); Snare on odd (1,3,5…). Step 0 China 127. Snare alternates 118/102. |
| Hammer Blast | 16/32 | Kick + Snare + Ride/China every step. Downbeats 127, others 105. |
| Bomb Blast | 16/32 | Kick every step; Snare + Ride/China on even steps. |
| Euro / Skank Blast | 16/32 | Kick even, Snare odd; Ride every 4th step (half the speed of the kick). |
| Classic Skank Beat | 16 | Kick 0,4,8,12; Snare 2,6,10,14; Open Hat/Ride on even steps. |
| 6/8 Atmospheric Tremolo | 6/8 @ 16 (12 steps) | Kick 0; Ride/Crash 0,6; Snare 6; ghost Snare 60 on 11. |
| Mid-Tempo Stomp | 16 | Kick 0–15; Snare 4,12; China 0,4,8,12. |
| Descending Tom Roll | 16 | High Tom 0–3, Mid 4–7, Floor 8–11; Snare 12–15 with flam grace note (−20 tick microTiming, vel 60) on 12; Crash on 15. |

Groups (2026-12-16): Blast Beat · Double Bass (Mid-Tempo Stomp moved here) · Groove · Slow / Atmospheric (6/8 Atmospheric Tremolo moved here) · Fill. Every preset has a one-line `feel` shown on hover, written for non-drummers.

Added 2026-12-16 (`src/data/morePresets.ts`; 4/4 @ 16 unless noted):
| Preset | Group | Pattern |
| :--- | :--- | :--- |
| Gravity Blast | Blast | 32 only. Snare every step (116/92), kick every 4th step, China 0. |
| Double-Bass Blast | Blast | 16/32. Kick every step, Snare odd, Ride even, China 0. |
| Snare-Led Blast | Blast | 16/32. Snare even, Kick odd, Crash on every beat. |
| Gallop | Double Bass | Kick 0,2,3 per beat; Snare 4,12; China on beats. |
| Reverse Gallop | Double Bass | Kick 0,1,2 per beat; Snare 4,12; Ride on beats. |
| Triplet Double Bass | Double Bass | 16T (24 steps). Kick every step; Snare 6,18; Ride on beats; Crash 0. |
| Kick Bursts | Double Bass | Kick 0–3, 8–11; Snare 4,12; Ride 8ths; Crash 0. |
| D-Beat | Groove | Kick 0,6,8; Snare 4,12; Crash 8ths. |
| Rock Drive | Groove | Kick 0,8,10; Snare 4,12; closed Hat 8ths, open Hat 14. |
| Tom Groove | Groove | Floor Tom 8ths; Kick 0,8; Snare 4,12; High Tom 14,15. |
| Doom Half-Time | Slow | Kick 0,6; Crash 0; Snare 8; Ride 4,8,12. |
| Funeral Crawl | Slow | 8/16. Kick + Crash on 1, Snare on 3, Floor Tom on 4. |
| 3/4 Waltz | Slow | 3/4, 16/8. Kick + Crash on 1, Snare on 2 and 3, Ride on beats. |
| 12/8 Tribal Toms | Slow | 12/8 (24 steps). Floor 0,6,12,18; Mid 3,9,15,21; Kick 0,12; High 22,23. |
| Snare Roll Build | Fill | Snare all 16 steps, vel 60→127; Kick on beats. |
| 32nd Snare Roll | Fill | 32 only. Snare 16ths for beats 1–2, 32nds for 3–4, vel 70→127; Kick on beats. |
| Unison Stops | Fill | Kick+Snare+Crash on 0,6,12; Snare 14,15. |
| Ending Hit | Fill | 16/8/32. Kick, Snare, Crash, China on step 0 only. |
| Tom Triplet Run | Fill | 16T. High 0–5, Mid 6–11, Floor 12–17, Snare 18–23 rising; Kick on beats. |
| Half-Bar Tom Fill | Fill | Kick 0, Snare 4, Ride 8ths for beats 1–2; High 8,9, Mid 10,11, Floor 12–15; Kick 8,12. |

## Roadmap
1. **Core:** types, GM map, store with undo history, sample pipeline, audio engine, StepGrid + VelocityLane, TransportBar (play/stop, BPM, subdivision, velocity cycling), **basic `.mid` export** (§7), Vitest set up with timing + export tests.
2. **Arrangement & presets:** pattern library, BarTimeline (slots, repeats, slot tempo, reorder, loop slot), 8 presets, row fill menu, shortcuts (Ctrl/Cmd+Z/Shift+Z, Ctrl/Cmd+C/V). *(Space play/stop shipped early in Phase 1.)* Export covers the full arrangement + tempo changes.
3. **Humanizer:** derived offsets, song + pattern scopes, flam guard, modal with live preview. Tests for bounds, distribution, cap, lockRepeats.
4. **Import & persistence:** importer, export→import round-trip test, localStorage autosave, user presets, JSON backup.
5. **Share links:** project encoded in the URL fragment (compressed JSON), "Copy link" button, load on open. No backend.

### Share link format (v1)
`#s=` + base64url(deflate-raw(JSON)) of `{v, t: title, b: tempo, m: drumMapId, h: humanize|0, k: tracks|0, f?: flags, p: patterns, a: slots}`:
- `k`: 0 = default track list; else per track an index into the default list or `[id, name, note, sampleKey]`. `f`: per-track bits 1 mute / 2 solo / 4 hidden, omitted when all clear.
- `p`: `[name, num, den, subdivision, humanize|0, [track, step, velocity, micro, …]]`; humanize = `[seed, vel, protect, drift, bias, flam, lock]` with 0/1 booleans.
- `a`: `[patternIndex, repeats, tempo|0]`.
- Ids are regenerated on load. Links > 2,000 characters copy with a warning. User presets are not included.

**Backlog (unconfirmed):** horizontal zoom/scroll for 32T grids, touch painting, extra drum maps (MT Power Drum, SSD Free — note numbers to verify), Kvlt Drums map (needs user-supplied notes; may be unnecessary if Kvlt accepts GM), metronome/count-in.

## Decisions Log
- 2026-12-12 — Separate repo + Vercel project on `drums.dirthaven.net` rather than inside the Astro site.
- 2026-12-12 — Vite + Preact + TS, native Web Audio, plain CSS. No Tone.js, no Tailwind.
- 2026-12-12 — Muldjord Kit (CC-BY-4.0) chosen: only free-redistributable kit found with a China. 99Sounds rejected (redistribution terms).
- 2026-12-12 — `stepsCount` derived from time signature × subdivision. 6/8 preset is 6/8 @ 16ths (original spec's "16T, 12 steps" was inconsistent).
- 2026-12-12 — Pattern library + arrangement slots with repeats and optional per-slot tempo (replaces flat `bars`).
- 2026-12-12 — Multiple hits per cell allowed (lossless import, flams).
- 2026-12-12 — Humanize offsets derived from params + hash, not stored per hit (repeats must not sound identical). Replaces stored `humanizeVelocityOffset` / `humanizeTickOffset`.
- 2026-12-12 — Humanizer kept subtle: Gaussian (σ = limit/2, clipped), conservative defaults (±6 vel, ±3 ticks), drift capped at ⅛ step, optional `lockRepeats`. Reason: uniform jitter at spec maxima sounds sloppy at 32nd blasts.
- 2026-12-12 — Basic MIDI export moved to Phase 1 (core deliverable; earlier phases were otherwise unusable). Import stays Phase 4.
- 2026-12-12 — Vitest added for pure logic only. Round-trip and timing guarantees can't be verified by build or manual clicking.
- 2026-12-12 — Row fill menu added (Phase 2) for fast blast programming.
- 2026-12-12 — Single store with pure edit functions + snapshot history from Phase 1, so undo isn't retrofitted.
- 2026-12-12 — Humanizer Selection scope and Shift+drag box-select dropped: complexity outweighs value. Song + pattern scopes only.
- 2026-12-12 — Share links promoted from backlog to Phase 5 (URL fragment, no backend).
- 2026-12-12 — Samples: close mic + overheads (0.6 each) summed to mono, Ogg q2, 216 KB total. Kick/snare soft layer = kit layer covering vel 65. No splash or hi-hat pedal in the kit: splash = soft CrashR pitched up 1.5×, pedal = soft closed hat. Level trims for ride/crash2/splash/pedal live in `engine.ts`.
- 2026-12-12 — Subdivision/meter change confirm offers move (keep timing as micro-offset) or cancel; no separate "drop" choice. Hits past a shorter bar are dropped (stated in the confirm).
- 2026-12-12 — `8th` subdivision offered alongside 16/32/16T/32T (spec listed its tick value).
- 2026-12-12 — Drag painting and lane drags fill skipped steps (fast pointer moves skip cells).
- 2026-12-12 — Mid-play tempo change re-anchors the loop at the scheduler cursor, not currentTime (currentTime caused a short gap).
- 2026-12-12 — Space play/stop pulled into Phase 1 (user request). Ignored while typing in text/number fields, selects, checkboxes; keyup is swallowed so a focused button isn't also clicked.
- 2026-12-12 — Phase 2 UI defaults: loop-bar mode on by default; play-song mode makes the grid follow the playing bar. Switching mode mid-play keeps the musical position when the bar exists in both loops.
- 2026-12-12 — Paste inserts a new bar after the selected one with an independent copy. Duplicate = independent copy; linking is done via the per-bar pattern picker. ~~Deleting or relinking drops patterns no bar uses.~~ (superseded below)
- 2026-12-12 — Applying a preset to a pattern still named "Pattern N" renames it to the preset; confirms before replacing existing hits (and says how many bars share the pattern).
- 2026-12-12 — Presets panel is a horizontal strip (`PresetPanel.tsx`), not a sidebar: the grid needs the width.
- 2026-12-12 — Row fill sets the row to exactly the fill (other steps cleared); existing hits on fill steps keep their velocity.
- 2026-12-12 — Multi-bar grid always shows the chosen number of bars (user: 1/2/4 bars should mean 16/32/64 squares even in a 1-bar song). Bars past the end of the song are placeholders (faded, "+ new", last bar's meter/grid); painting in one, or clicking its header, appends empty bars up to it (`ensureSlots`) in the same undo step. Right-click on a placeholder does nothing; [loop bar] plays only the real bars on screen. Every bar gets a "Bar N" header.
- 2026-12-12 — Multi-bar grid (user request: 4 beats felt short, page had room): the grid and velocity lane show 1, 2 or 4 consecutive song bars side by side (`useBarView`, default 2, remembered in `blastforge:viewBars`). The window always contains the selected bar and only moves when the selection leaves it. Each bar is edited in place (writes go to that bar's pattern; clicking selects it); a drag paints within one bar and fills to its edge. Step widths are proportional to ticks, so mixed grids/meters line up. [loop bar] loops every bar on screen (`renderProject` `slotRange`). Page max width 1280 → 1800px. Display only: no change to the saved/shared format.
- 2026-12-12 — Timing lane (user request): the strip under the grid switches [velocity] / [timing]. Timing shows each hit's `microTimingOffset` of the focused track as a bar above (late) or below (early) a centre line, labelled in ms at the bar's tempo; drag to set it (`setNudge`, ±½ step = `maxNudge`, snaps to 0 near the line), right-click resets to 0. Stacked hits on a cell (flam grace notes) move with the main hit, keeping their spacing. Dotted marks show where humanize puts each hit on the bar's first play (repeat 0). `primaryHit` is now the loudest hit (then closest to the grid) so a nudged flam's main hit stays primary.
- 2026-12-12 — Humanize made audible (user: couldn't hear it). Measured at 210 BPM: defaults moved hits σ 1 ms (max 1.8) and ±0.5 dB, and flam guard locked drums on a step to within 0.6 ms of each other. Now: drift and bias in ms (were ticks: 1 tick = 0.6 ms at 210), defaults ±10 vel / ±8 ms, cap ⅛ → ¼ step, flam guard lets each drum drift ±4 ms. New defaults measure σ 4.2 ms timing, drums up to 7.7 ms apart. Stored values in old projects/links are reinterpreted as ms (somewhat looser). Importer grid tolerance ⅛ → ¼ step to match.
- 2026-12-12 — Confirmations (bar copied, link / Reaper copied, preset saved, imported) show as a toast fixed at the bottom of the screen for ~2.6 s (user: copy had no visible confirmation; the old note sat under the grid, often off-screen).
- 2026-12-12 — Layout (user request): top card = playback row (play, BPM, loop bar / play song, humanize) + "Get it out" (download .mid, copy for Reaper, copy link, skip muted tracks) and "Project" (save/open project, import .mid). Meter and Grid moved into the Song card's "This bar" row (they only ever changed the selected bar). Labels in plain English (export→download, save/load .json→save/open project, exclude muted→skip muted tracks). Plain-English "How it works" guide (`Guide.tsx`) below the sequencer replaces the hint line and the Reaper [?] dialog; open on first visit, remembers if hidden (`blastforge:guide:open`).
- 2026-12-12 — Patterns are never deleted by deleting or relinking a bar (user found the old auto-delete confusing: notes vanished and you couldn't switch back). Patterns no bar plays stay in the "Plays" picker under "Unused"; `[remove N unused]` deletes them (confirm, undoable). Unused patterns are left out of share links; export ignores them anyway. Picker relabelled "Plays" ("Name" → "Pattern name") and hidden when the song has only one pattern.
- 2026-12-12 — Paste into REAPER (user request; Reaper under Wine on Linux): `[copy for Reaper]` writes clipboard text `BLASTFORGE-MIDI 1` / title / base64 of the exported .mid; `public/reaper/BlastForge_paste.lua` (needs SWS for `CF_GetClipboard`) decodes it, saves the .mid in the project media folder and `InsertMedia`s it at the edit cursor on the selected track. Browsers can only write text to the clipboard and DAWs have no shared MIDI clipboard format, so a DAW-side script is required. Bump `CLIP_VERSION` and the script's `VERSION` together if the format changes.
- 2026-12-12 — If the clipboard is blocked (permission, embedded browsers), `[copy link]` opens a dialog with the link pre-selected and a `[copy]` retry, instead of only an error.
- 2026-12-12 — Share links use a compact format (positions instead of ids, default tracks as 0): ~3× shorter than raw project JSON. Native `CompressionStream`, no dependency. Fragment is cleared after opening so a reload doesn't re-apply it.
- 2026-12-12 — Humanizer hash keyed on slot index + hit content instead of slot/hit ids (ids are regenerated by share links; keying on them changed the feel). Changes the feel of songs humanized before this; moving a bar re-rolls its feel.
- 2026-12-12 — Preview velocity: layers + round-robin + squared gain curve (user: velocity slider barely audible — only 2 kick/snare samples and a near-flat gain). Sample budget raised 500 KB → ~1 MB (user approved).
- 2026-12-12 — Import picks the coarsest fitting grid per bar (spec said finest; finest turns plain 16ths into 32T-sized grids) and merges identical consecutive bars into repeats.
- 2026-12-12 — Import and JSON load replace the whole song (confirm + undo) rather than appending.
- 2026-12-12 — Autosave: debounced 400 ms to `blastforge:session:v1`; an unreadable session is copied to `blastforge:session:unreadable` and an error is shown. User presets: `blastforge:userPresets:v1`; applying one drops hits on rows the song lacks (flash says how many).
- 2026-12-12 — Flam Guard refinement: deliberate offsets follow the step's shared drift instead of drifting independently (independent drift could reorder a grace note and its main hit at high drift).
- 2026-12-12 — Humanize dialog previews live by writing to the store in a cancellable group (no separate preview state in the render path).
- 2026-12-12 — Themed `Modal` + `useConfirm` replace `window.confirm` (user request). Global shortcuts are ignored inside dialogs; dialogs can opt in to Space play/stop (`allowSpacePlay`).
- 2026-12-12 — Added ride bell, hat pedal, crash 2, splash rows. Dropped "China choke" from Tom Roll preset (not expressible on a grid).
- 2026-12-12 — Export: Type 1, channel 10, 60-tick notes, muted tracks included by default.
- 2026-12-12 — Only GM map ships; Kvlt map deferred until note numbers are known.
- 2026-12-16 — Preset ▶ preview plays a throwaway one-bar project (`previewProject`) through the same engine, at the selected bar's effective tempo with the song's mutes and humanize; the song isn't touched and the grid shows no playhead. Play during a preview starts the song; applying a preset stops the preview. (User: can't judge a drum part until hearing it.)
- 2026-12-16 — Layout: play/BPM/loop/humanize + bars-shown moved into the editor card above presets and grid; export/project buttons stay in a top card (user: transport should sit by the grid).
- 2026-12-19 — De-boxed (site-wide brutalist pass, owner preference): cards → `.band` hairline sections; section labels tiny uppercase in the `--label-w` gutter aligned with track names; bars are a ruler (rule over each, red over selected) instead of tiles; presets one category per line; inputs underline-only (shared `dh.css`); buttons bone, red for active/selected/hits; `[ play ]` 24px bone, red while playing. Grid and modals keep their frames. Stays wide — the narrow column is the site's only.
- 2026-12-19 — Layout reworked into columns (owner request; supersedes the gutter labels and the 2026-12-16 order): presets on top as 6 category columns; play strip right above the grid; song (44px squares, number inside, name under) | this bar (4-col field grid, labels above controls) below the grid; get it out | project below that; "New here?" line dropped (guide follows directly).
- 2026-12-19 — Base look comes from `https://www.dirthaven.net/dh.css` (single source in the dirthaven.net repo); `src/*.css` keep app-specific rules only. The hand-copied tokens had drifted from the site.
- 2026-12-19 — Footer comes from the site (`<dh-footer>` via `https://www.dirthaven.net/dh.js`): site links + © line, sample credit as this app's line.

## Dead Ends
- (none yet)
