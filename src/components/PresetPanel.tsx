import { PRESET_CATEGORIES, PRESETS, type Preset } from '../data/presets';
import type { UserPreset } from '../logic/persistence';
import { SUBDIVISION_LABELS } from '../logic/timing';

interface Props {
  onApply: (preset: Preset) => void;
  userPresets: UserPreset[];
  onApplyUser: (preset: UserPreset) => void;
  onSaveUser: () => void;
  onDeleteUser: (preset: UserPreset) => void;
  previewing: string | null;
  onPreview: (preset: Preset) => void;
  onPreviewUser: (preset: UserPreset) => void;
}

function Listen({ name, on, onClick }: { name: string; on: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      class={`link-btn preset-listen ${on ? 'on' : ''}`}
      aria-pressed={on}
      aria-label={on ? `Stop preview of ${name}` : `Preview ${name}`}
      title={on ? 'stop preview' : "hear it loop at this bar's tempo (doesn't change the bar)"}
      onClick={onClick}
    >
      {on ? '■' : '▶'}
    </button>
  );
}

export function PresetPanel({ onApply, userPresets, onApplyUser, onSaveUser, onDeleteUser, previewing, onPreview, onPreviewUser }: Props) {
  return (
    <div class="presets">
      {PRESET_CATEGORIES.map((cat) => (
        <div key={cat} class="preset-group">
          <span class="section-title">{cat}</span>
          {PRESETS.filter((p) => p.category === cat).map((p) => (
            <span key={p.id} class="preset-item">
              <Listen name={p.name} on={previewing === `p:${p.id}`} onClick={() => onPreview(p)} />
              <button
                type="button"
                class="link-btn preset"
                title={`${p.feel}\n${p.timeSignature.join('/')} · ${p.subdivisions.join(' / ')}. Click to put it in the selected bar.`}
                onClick={() => onApply(p)}
              >
                [{p.name}]
              </button>
            </span>
          ))}
        </div>
      ))}
      <div class="preset-group">
        <span class="section-title">Yours</span>
        {userPresets.map((p) => (
          <span key={p.id} class="user-preset preset-item">
            <Listen name={p.name} on={previewing === `u:${p.id}`} onClick={() => onPreviewUser(p)} />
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
