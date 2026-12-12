import { PRESETS, type Preset, type PresetCategory } from '../data/presets';
import type { UserPreset } from '../logic/persistence';
import { SUBDIVISION_LABELS } from '../logic/timing';

const CATEGORIES: PresetCategory[] = ['Blast Beat', 'Groove', 'Fill'];

interface Props {
  onApply: (preset: Preset) => void;
  userPresets: UserPreset[];
  onApplyUser: (preset: UserPreset) => void;
  onSaveUser: () => void;
  onDeleteUser: (preset: UserPreset) => void;
}

export function PresetPanel({ onApply, userPresets, onApplyUser, onSaveUser, onDeleteUser }: Props) {
  return (
    <div class="presets dh-card">
      {CATEGORIES.map((cat) => (
        <div key={cat} class="preset-group">
          <span class="section-title">{cat}</span>
          {PRESETS.filter((p) => p.category === cat).map((p) => (
            <button
              key={p.id}
              type="button"
              class="link-btn preset"
              title={`${p.timeSignature.join('/')} · ${p.subdivisions.join(' / ')} — replaces the selected bar's pattern`}
              onClick={() => onApply(p)}
            >
              [{p.name}]
            </button>
          ))}
        </div>
      ))}
      <div class="preset-group">
        <span class="section-title">Yours</span>
        {userPresets.map((p) => (
          <span key={p.id} class="user-preset">
            <button
              type="button"
              class="link-btn preset"
              title={`${p.timeSignature.join('/')} · ${SUBDIVISION_LABELS[p.subdivision]} · ${p.hits.length} hits — replaces the selected bar's pattern`}
              onClick={() => onApplyUser(p)}
            >
              [{p.name}]
            </button>
            <button type="button" class="link-btn preset-delete" aria-label={`Delete preset ${p.name}`} title="delete preset" onClick={() => onDeleteUser(p)}>
              ×
            </button>
          </span>
        ))}
        <button type="button" class="link-btn preset save-preset" title="Save the selected bar as a preset" onClick={onSaveUser}>
          [+ save bar]
        </button>
      </div>
    </div>
  );
}
