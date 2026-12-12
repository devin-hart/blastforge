import { useState } from 'preact/hooks';
import { loadUserPresets, presetFromPattern, saveUserPresets, type UserPreset } from '../logic/persistence';
import { newId } from '../logic/project';
import type { Pattern } from '../types/sequencer';

/** User presets live in localStorage; every change is written straight back (errors thrown to the caller). */
export function useUserPresets(onError: (err: unknown) => void) {
  const [presets, setPresets] = useState<UserPreset[]>(() => {
    try {
      return loadUserPresets();
    } catch (err) {
      onError(err);
      return [];
    }
  });

  const commit = (next: UserPreset[]) => {
    saveUserPresets(next);
    setPresets(next);
  };

  return {
    presets,
    save: (pattern: Pattern, name: string) => commit([...presets, presetFromPattern(pattern, name, newId('up'))]),
    remove: (id: string) => commit(presets.filter((p) => p.id !== id)),
  };
}
