import { useState } from 'preact/hooks';
import { SUBDIVISION_LABELS } from '../logic/timing';
import type { Pattern } from '../types/sequencer';
import { Modal } from './Modal';

interface Props {
  pattern: Pattern;
  onSave: (name: string) => void;
  onClose: () => void;
}

export function SavePresetModal({ pattern, onSave, onClose }: Props) {
  const [name, setName] = useState(pattern.name);
  const submit = (e: Event) => {
    e.preventDefault();
    if (!name.trim()) return;
    onSave(name.trim());
    onClose();
  };
  return (
    <Modal
      title="Save bar as preset"
      onClose={onClose}
      footer={
        <>
          <button type="button" class="link-btn" onClick={onClose}>[cancel]</button>
          <button type="submit" form="save-preset-form" class="link-btn primary" disabled={!name.trim()}>[save]</button>
        </>
      }
    >
      <form id="save-preset-form" class="save-preset-form" onSubmit={submit}>
        <label class="field">
          <span>Name</span>
          <input
            type="text"
            value={name}
            maxLength={40}
            data-autofocus
            onInput={(e) => setName((e.target as HTMLInputElement).value)}
          />
        </label>
        <p class="hz-note">
          {pattern.timeSignature.join('/')} · {SUBDIVISION_LABELS[pattern.subdivision]} · {pattern.hits.length} hit(s).
          Saved in this browser only.
        </p>
      </form>
    </Modal>
  );
}
