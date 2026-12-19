# Project Instructions — BlastForge

Standing rules: https://dirthaven.net/ai. This file adds project-specific context.

Project size: **Ongoing** → AGENTS.md + SPEC.md + git. State, roadmap and decisions live in `SPEC.md`.
Remote: `origin` = github.com/devin-hart/blastforge. **Push at the end of each roadmap phase** (user instruction), not per commit.

## Stack
- Vite + TypeScript + Preact, native Web Audio, `@tonejs/midi`. Plain CSS. Vitest for pure logic only.
- Node 22 (nvm, Linux). Deployed as its own Vercel project at `drums.dirthaven.net`.

## Commands
```bash
npm run dev        # Vite dev server
npm test           # Vitest (logic only)
npm run build      # tsc --noEmit + vite build → dist/ (the check before committing)
npm run samples    # rebuild public/samples/ from the Muldjord Kit (needs curl + ffmpeg)
```

## Code Map
| Path | Purpose |
| :--- | :--- |
| `SPEC.md` | Data model, behavior rules, roadmap, decisions log. Source of truth. |
| `src/types/sequencer.ts` | Project / Pattern / Slot / Hit / Track types. |
| `src/data/drumMaps.ts` | Default track list + GM note map. |
| `src/logic/timing.ts` | PPQ, ticks per step, derived step counts. |
| `src/logic/project.ts` | Project factory, `migrate()` + `validateProject()`, cell helpers, velocity tiers. |
| `src/logic/edits.ts` | Pure edit functions (setCell, remapPattern, tempo, mute/solo). |
| `src/logic/arrangement.ts` | Slot/pattern-library edits (add, duplicate, link, reorder, repeats, slot tempo) + row fills. |
| `src/data/presets.ts` | Preset type, categories, the 8 original presets, `buildPreset`. `PRESETS` = these + `morePresets.ts` (20 more). |
| `src/logic/preview.ts` | `previewProject`: throwaway one-bar project for the preset ▶ preview (song untouched). |
| `src/logic/pasteClip.ts` | `insertClip`: a clip pasted from REAPER goes in after the selected bar, tempos kept. |
| `src/logic/render.ts` | Project → absolute notes + tempo map. Shared by audio and export; humanize hooks in here. |
| `src/logic/history.ts` | Store with grouped undo/redo snapshots; `cancelGroup` discards a live-preview group. |
| `src/logic/humanizer.ts` | Seeded clipped-Gaussian humanize offsets (called from render.ts only). |
| `src/audio/engine.ts` | Sample loading, lookahead scheduler, hi-hat choke. |
| `src/audio/samples.ts` | Sample manifest validation, layer pick, round-robin, gain curve, level trims. |
| `src/logic/share.ts` | Share-link codec: compact format ↔ Project, deflate-raw, `#s=` fragment. |
| `src/logic/persistence.ts` | localStorage session + user presets, JSON backup, download helper. |
| `src/midi/exporter.ts` | Type 1 SMF export via `@tonejs/midi`. |
| `src/midi/clipboard.ts` | "Copy for Reaper" clipboard text (magic line, title, base64 .mid). |
| `public/reaper/BlastForge_paste.lua` | REAPER ReaScript (Lua 5.4, needs SWS) that pastes that text as a MIDI item. Can't be tested in CI: check it with `lua5.4` and a stubbed `reaper` table. |
| `src/midi/importer.ts` | `.mid` → Project (per-bar grid, micro offsets, repeat merging, unmapped rows). |
| `src/components/` | StepGrid (bar headers: click selects, double-click renames inline, × removes; both removes go through `removeBar` in App + `selectionAfterDelete`), VelocityLane, TimingLane (early/late per hit; `LaneModeToggle` switches the two), TransportBar (`PlaybackStrip` play/BPM row directly above the grid; `FileBar` get-it-out/project band below the song), BarTimeline (this bar on the left, a quarter wide, fields as label | control rows | song squares on the right, each with a `remove` link; phones stack song first), PresetPanel, RowFillMenu, Modal (dialog frame), HumanizeModal, PresetSection (+ SavePresetModal), ShareLinkModal (clipboard fallback for links and Reaper clips), Guide ("How it works"; keep it in sync when UI labels change); hooks `useBarView` (which song bars the grid shows side by side, 1/2/4, placeholders past the end), `useGridEdits` (cell writes by bar + click-to-hear), `useProject`, `useProjectFiles` (import/save/load/drop/share links), `useUserPresets`, `usePlayback` (engine + playhead/follow + preset preview), `useShortcuts`, `useConfirm` (themed confirm, never use `window.confirm`). |
| `src/styles.css`, `src/song.css`, `src/modal.css` | App-specific only: transport/grid/lanes; timeline/presets/menu; dialogs, humanize, drop overlay. Shared look: see *Shared styles*. |
| `vite.config.ts` | Preact + `dirthaven` plugin (injects the shared `dh.css` and `dh.js`). |
| `scripts/fetch-samples.sh` | Sample download/convert pipeline; writes `public/samples/manifest.json`. Cache in `scripts/.cache/` (gitignored). |
| `CREDITS.md` | Sample attribution (required by CC-BY). |

## Shared styles and templates (dh.css, dh.js)
The look and shared markup come from the dirthaven.net site: `https://www.dirthaven.net/dh.css` (styles) and `/dh.js` (custom elements such as `<dh-footer>`). **Single source: the dirthaven.net repo** (`public/dh.css`, `src/pages/dh.js.ts`, `src/data/footer.ts`). Don't copy their rules or markup here; change them there.
- `vite.config.ts` (`dirthaven` plugin) injects `dh.css` as the first stylesheet and `dh.js` as a deferred script. Build → production. Dev → `http://localhost:4321` if the dirthaven.net dev server is running, else production (the dev log says which). Override: `DH_ORIGIN=<origin> npm run dev`.
- A change to either goes live here when the *site* deploys, with no deploy of this app. If this app needs a new shared rule or element, deploy the site first.
- `src/styles.css` holds app-specific rules only, and beats `dh.css` on equal specificity (loads after it). The app-shell rules in `dh.css` use `:where(.app)` (zero specificity), so a plain class here always wins.
- `--strip-width: 2650px` on `:root` keeps the max-1800px content inside the strip's solid core (~68% of the width). Change both together.
- Footer: `<dh-footer>` renders the site's links and © line. This app's own line goes inside it as `<div class="footer-credit">…</div>`; edit the links in the site repo, not here.
- `src/types/dh-footer.d.ts` declares `<dh-footer>` for Preact's JSX types.
- Keep the CC-BY sample credit in the footer line.

## Gotchas
- `stepsCount` is derived from time signature × subdivision — never store it.
- Humanize offsets are computed at playback/export, never written to hits.
- All project edits go through the store as pure functions (undo depends on it). Never mutate project state in components.
- `@tonejs/midi` velocities are 0–1 floats: write `v / 127`, read `Math.round(v * 127)` (round-trip tested).
- **Preact 11 does not append `px` to numeric inline styles** — write `` `${n}px` `` or the declaration is dropped silently.
- Sample files are named `<key>_v<minVelocity>_<take>`; never hand-edit `manifest.json`, rerun `npm run samples` (a test checks every track key and file).
- Humanize hashes slot *index* and hit *content* (track, step, offset), never ids — keep it that way or share links stop reproducing the feel.
- Changing the share-link format means bumping `SHARE_VERSION` and keeping a decoder for old links (they live in people's chats).
- Samples in `public/samples/` are generated by `scripts/fetch-samples.sh` from the Muldjord Kit (CC-BY-4.0). Keep the attribution in the footer and `CREDITS.md`.
- **Font sizes:** use `dh.css` role tokens (`var(--fs-body)`, `--fs-control`, `--fs-meta`, …), never raw px/rem. See the site's AGENTS.md.
- **No boxes:** sections are `.band` (space + one hairline), not `.dh-card`. Page order: presets (one column per category) → play strip + grid → this bar | song → get it out | project → guide. Groups inside a band sit side by side in CSS grid columns with their label on top; don't stretch a single row across the full width. Column counts come from the width, not a fixed number (`repeat(auto-fit, minmax(190px, 1fr))` for presets), so tablets get 3–4 preset columns; don't hard-code a count above the phone breakpoint. Bone buttons; red only for active/selected/hits. The step grid and modals are the only framed things. App stays wide (`--strip-width` 2650px). Under 760px columns collapse (presets 2-up, the rest stacked; overrides are `.app`-prefixed because `song.css` loads after `styles.css`) and `--label-w` narrows to 95px so a 16-step bar fits a 375px phone; with no saved choice, phones open on `[1 bar]` (`initialViewBars` in `useBarView.ts`, same 760px breakpoint).

- **SEO / link previews:** `index.html` has the canonical URL, Open Graph/Twitter tags and `WebApplication` JSON-LD. The preview image is hosted by the site (`dirthaven.net` repo, `public/images/og/blastforge.jpg`); retake it there if the UI changes a lot. `public/robots.txt` allows everything.
