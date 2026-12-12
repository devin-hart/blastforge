import { useState } from 'preact/hooks';
import { buildPreset, type Preset } from '../data/presets';
import { renamePattern, replacePatternContent } from '../logic/arrangement';
import type { Edit } from '../logic/history';
import type { UserPreset } from '../logic/persistence';
import { newId } from '../logic/project';
import type { Pattern, Project } from '../types/sequencer';
import { PresetPanel } from './PresetPanel';
import { SavePresetModal } from './SavePresetModal';
import type { ConfirmOptions } from './useConfirm';
import { useUserPresets } from './useUserPresets';

interface Props {
  project: Project;
  pattern: Pattern;
  run: (edit: Edit) => void;
  confirm: (opts: ConfirmOptions) => Promise<boolean>;
  flash: (msg: string) => void;
  fail: (err: unknown) => void;
}

/** Built-in + user presets for the selected bar's pattern, with confirm-before-replace. */
export function PresetSection({ project, pattern, run, confirm, flash, fail }: Props) {
  const user = useUserPresets(fail);
  const [saving, setSaving] = useState(false);

  const confirmReplace = async (name: string) => {
    if (pattern.hits.length === 0) return true;
    const shared = project.arrangement.filter((s) => s.patternId === pattern.id).length;
    return confirm({
      title: `Load ${name}?`,
      message: (
        <>
          <p>This replaces the {pattern.hits.length} hit(s) in “{pattern.name}”.</p>
          {shared > 1 && <p>That pattern is used by {shared} bars. All of them change.</p>}
          <p>Ctrl+Z undoes it.</p>
        </>
      ),
      confirmLabel: 'replace',
    });
  };

  const applyPreset = async (preset: Preset) => {
    if (!(await confirmReplace(preset.name))) return;
    const content = buildPreset(preset, pattern.subdivision);
    run((p) => {
      const next = replacePatternContent(p, pattern.id, content);
      // Untouched default names take the preset's name.
      return /^Pattern \d+$/.test(pattern.name) ? renamePattern(next, pattern.id, preset.name) : next;
    });
  };

  const applyUser = async (preset: UserPreset) => {
    if (!(await confirmReplace(preset.name))) return;
    const known = new Set(project.tracks.map((t) => t.id));
    const hits = preset.hits.filter((h) => known.has(h.trackId)).map((h) => ({ ...h, id: newId('h') }));
    run((p) => replacePatternContent(p, pattern.id, { timeSignature: preset.timeSignature, subdivision: preset.subdivision, hits }));
    const skipped = preset.hits.length - hits.length;
    if (skipped) flash(`${skipped} hit(s) skipped: their rows aren't in this song`);
  };

  const remove = async (preset: UserPreset) => {
    if (!(await confirm({ title: `Delete preset ${preset.name}?`, message: <p>This can't be undone.</p>, confirmLabel: 'delete' }))) return;
    try {
      user.remove(preset.id);
    } catch (err) {
      fail(err);
    }
  };

  return (
    <>
      <PresetPanel
        onApply={applyPreset}
        userPresets={user.presets}
        onApplyUser={applyUser}
        onSaveUser={() => setSaving(true)}
        onDeleteUser={remove}
      />
      {saving && (
        <SavePresetModal
          pattern={pattern}
          onSave={(name) => {
            try {
              user.save(pattern, name);
              flash(`saved preset “${name}”`);
            } catch (err) {
              fail(err);
            }
          }}
          onClose={() => setSaving(false)}
        />
      )}
    </>
  );
}
