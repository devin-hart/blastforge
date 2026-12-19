import { useState } from 'preact/hooks';

const KEY = 'blastforge:guide:open';
const SCRIPT_URL = `${import.meta.env.BASE_URL}reaper/BlastForge_paste.lua`;
const COPY_SCRIPT_URL = `${import.meta.env.BASE_URL}reaper/BlastForge_copy.lua`;

function initialOpen(): boolean {
  return localStorage.getItem(KEY) !== 'false';
}

/** Plain-English "How it works" below the sequencer. Open on first visit; remembers if closed. */
export function Guide() {
  const [open, setOpen] = useState(initialOpen);
  return (
    <details
      class="guide band"
      id="how-it-works"
      open={open}
      onToggle={(e) => {
        const next = (e.currentTarget as HTMLDetailsElement).open;
        setOpen(next);
        localStorage.setItem(KEY, String(next));
      }}
    >
      <summary class="guide-summary">How it works <span class="guide-toggle">{open ? '[hide]' : '[show]'}</span></summary>

      <div class="guide-grid">
        <section>
          <h3>Quick start</h3>
          <ol>
            <li>Pick a beat from the presets (for example <strong>Traditional Blast</strong>), or click squares in the grid.</li>
            <li>Press <strong>[play]</strong> or the Space bar to hear it.</li>
            <li>When you like it, click <strong>[download .mid]</strong> and drag the file into your DAW.</li>
          </ol>
        </section>

        <section>
          <h3>The grid</h3>
          <p>Each row is a drum, each square is a step in time. Click a square to add a hit; you'll hear that drum so you know you picked the right row. Click again to make it softer: loud, normal, ghost, then off. Each click plays at the new level.</p>
          <p>Right-click a square to clear it. Hold the mouse and drag along a row to paint many hits at once.</p>
          <p><strong>M</strong> mutes a drum and <strong>S</strong> plays it on its own. That only affects what you hear here, not the file (unless you tick “skip muted tracks”).</p>
        </section>

        <section>
          <h3>How hard, and exactly when</h3>
          <p>Click a drum's name to show its row in the bar strip under the grid. Drag the bars up or down to make hits louder or softer; you'll hear the result when you let go.</p>
          <p>Switch the strip to <strong>[timing]</strong> to push hits slightly late (drag up) or early (drag down), up to half a step. Right-click a bar to put it back on the beat. With humanize on, dotted marks show where it moves each hit.</p>
          <p>Right-click a drum's name to fill the row quickly: every step, every other step, quarter notes, or clear it.</p>
        </section>

        <section>
          <h3>Bars and the song</h3>
          <p>The boxes in the <strong>Song</strong> panel are your bars, played left to right. Click one to edit it, <strong>+</strong> adds a new bar after it, and <strong>remove</strong> under a bar takes it out of the song (Ctrl+Z brings it back).</p>
          <p><strong>Repeat</strong> plays a bar several times in a row. <strong>Meter</strong> and <strong>Grid</strong> set the bar's time signature and how finely it is split into steps. <strong>Own tempo</strong> lets a bar run at a different speed.</p>
          <p><strong>Plays</strong> makes a bar use another bar's beat. Bars that share a beat show ⧉ and change together. <strong>[duplicate]</strong> makes a separate copy you can change on its own.</p>
          <p><strong>Show [1 bar] [2 bars] [4 bars]</strong>, above the grid, sets how many bars you see side by side: 16, 32 or 64 squares at the 16th grid. You can edit any of them; clicking in a bar selects it. Each bar's label above the grid has an <strong>×</strong> that removes the bar; double-click the name to rename it (Enter saves, Esc cancels). Bars that share a pattern (⧉) share its name too. Faded bars marked <strong>+ new</strong> aren't in the song yet: click a square in one and it's added.</p>
          <p><strong>[loop bar]</strong> makes Play repeat the bars you can see. <strong>[play song]</strong> plays everything.</p>
        </section>

        <section>
          <h3>Presets</h3>
          <p>Not sure which one fits? Click <strong>▶</strong> next to a preset to hear it loop at the selected bar's tempo. Nothing changes until you pick it; click <strong>■</strong> to stop. Hover a preset's name for a short description of how it sounds.</p>
          <p>Click a preset's name to load that beat into the selected bar. It replaces what's there (you'll be asked first).</p>
          <p><strong>[+ save bar]</strong> keeps the current bar as your own preset under <strong>Yours</strong>, saved in this browser.</p>
        </section>

        <section>
          <h3>Humanize</h3>
          <p>Real drummers aren't perfectly even. <strong>[humanize]</strong> adds small random changes to how hard and how exactly on time each hit lands. You hear it while you adjust it.</p>
          <p>Apply it to the whole song or just this bar. <strong>[re-roll]</strong> picks different random changes with the same settings. Your hits stay on the grid; the variations are added when playing and exporting.</p>
        </section>

        <section>
          <h3>Getting it into your DAW</h3>
          <p><strong>[download .mid]</strong> saves a MIDI file. Drop it on a drum track in any DAW. Drums use the standard General MIDI notes on channel 10.</p>
          <p><strong>REAPER users</strong> can copy and paste both ways. One-time setup: install the <a href="https://www.sws-extension.org" target="_blank" rel="noreferrer">[SWS extension]</a> and download <a href={SCRIPT_URL} download="BlastForge_paste.lua">[BlastForge_paste.lua]</a> and <a href={COPY_SCRIPT_URL} download="BlastForge_copy.lua">[BlastForge_copy.lua]</a>. In REAPER open Actions → Show action list → New action → Load ReaScript… and load each one. Give them shortcuts in the same list.</p>
          <p><strong>BlastForge → REAPER:</strong> click <strong>[copy for Reaper]</strong> here, select a track in REAPER, and run the paste script.</p>
          <p><strong>REAPER → BlastForge:</strong> select one or more MIDI items in the arrange view, run the copy script, then press Ctrl+V here. The notes come in as new bars after the selected bar, at the tempo and time signature where the first item starts.</p>
        </section>

        <section>
          <h3>Saving and sharing</h3>
          <p>Your work is saved in this browser automatically and comes back when you return.</p>
          <p><strong>[save project]</strong> downloads a file with everything in it; <strong>[open project]</strong> loads it again. <strong>[import .mid]</strong> (or dropping a MIDI file on the page) turns a MIDI file into bars you can edit.</p>
          <p><strong>[copy link]</strong> copies a link that opens your song for anyone. The song is inside the link itself; nothing is uploaded.</p>
        </section>

        <section>
          <h3>Keyboard shortcuts</h3>
          <dl class="keys">
            <dt>Space</dt><dd>play / stop</dd>
            <dt>Ctrl+Z</dt><dd>undo</dd>
            <dt>Ctrl+Shift+Z</dt><dd>redo</dd>
            <dt>Ctrl+C</dt><dd>copy the selected bar</dd>
            <dt>Ctrl+V</dt><dd>paste it as a new bar (or, if you last copied a MIDI item in REAPER, paste that)</dd>
          </dl>
          <p class="guide-small">On a Mac, use Cmd instead of Ctrl.</p>
        </section>
      </div>
    </details>
  );
}
