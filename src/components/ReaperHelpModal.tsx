import { Modal } from './Modal';

const SCRIPT_URL = `${import.meta.env.BASE_URL}reaper/BlastForge_paste.lua`;

/** One-time setup for pasting into REAPER with public/reaper/BlastForge_paste.lua. */
export function ReaperHelpModal({ onClose }: { onClose: () => void }) {
  return (
    <Modal
      title="Paste into REAPER"
      onClose={onClose}
      wide
      footer={<button type="button" class="link-btn primary" data-autofocus onClick={onClose}>[close]</button>}
    >
      <p>REAPER can't paste MIDI from a browser by itself, so a small script does it. One-time setup:</p>
      <ol class="help-steps">
        <li>Install the <a href="https://www.sws-extension.org" target="_blank" rel="noreferrer">[SWS extension]</a> (the script uses it to read the clipboard) and restart REAPER.</li>
        <li>Download <a href={SCRIPT_URL} download="BlastForge_paste.lua">[BlastForge_paste.lua]</a>.</li>
        <li>In REAPER: Actions → Show action list → New action → Load ReaScript… → pick the file.</li>
        <li>Optional: with “Script: BlastForge_paste.lua” selected in the action list, add a shortcut such as Ctrl+Shift+V.</li>
      </ol>
      <p>Then, each time:</p>
      <ol class="help-steps">
        <li>Here: click <strong>[copy for Reaper]</strong>. It follows the “exclude muted” setting, like export.</li>
        <li>In REAPER: select a track, place the edit cursor, run the script (or press your shortcut).</li>
      </ol>
      <p class="hz-note">
        The clip lands as one MIDI item with BlastForge's tempo and meter changes; REAPER may ask whether to import the tempo map.
        A copy of the .mid is saved in the project's media folder. Works under Wine as long as clipboard text passes between Linux and REAPER.
      </p>
    </Modal>
  );
}
