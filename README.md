# BlastForge

Black metal drum step sequencer in the browser: program a beat, hear it, export MIDI for your DAW.
Live at https://drums.dirthaven.net.

## Run it locally

Needs Node 22 and npm.

```bash
npm install
```

```bash
npm run dev
```

Then open the address it prints (http://localhost:5173 unless that port is taken).

## Other commands

| Command | What it does |
| :--- | :--- |
| `npm test` | Run the Vitest suite once. |
| `npm run build` | Type-check and build to `dist/`. |
| `npm run preview` | Serve the built `dist/` locally. |
| `npm run samples` | Rebuild `public/samples/` from the DrumGizmo Muldjord Kit (needs `curl` and `ffmpeg`). |

## REAPER scripts

`public/reaper/` holds two ReaScripts (need the [SWS extension](https://www.sws-extension.org)):
`BlastForge_paste.lua` pastes a song copied with **[copy for Reaper]**, and `BlastForge_copy.lua`
copies selected MIDI items so Ctrl+V in BlastForge adds them as bars. Setup steps are in the app's
"How it works" section.

Drum samples: [DrumGizmo Muldjord Kit](https://github.com/sfzinstruments/DrumGizmo.MuldjordKit), CC-BY-4.0.
