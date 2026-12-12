import { PRESETS, type Preset, type PresetCategory } from '../data/presets';

const CATEGORIES: PresetCategory[] = ['Blast Beat', 'Groove', 'Fill'];

interface Props {
  onApply: (preset: Preset) => void;
}

export function PresetPanel({ onApply }: Props) {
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
    </div>
  );
}
