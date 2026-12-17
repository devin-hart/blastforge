import type { Pattern, Project } from '../types/sequencer';
import { effectiveTempo } from './render';

export const PREVIEW_ID = 'preview';

/**
 * A throwaway one-bar project that plays `content` the way it would sound in slot `slotIndex`:
 * that slot's tempo, the song's kit, mutes/solos and humanize. The real project is not touched.
 */
export function previewProject(project: Project, slotIndex: number, content: Pick<Pattern, 'timeSignature' | 'subdivision' | 'hits'>): Project {
  if (!project.arrangement[slotIndex]) throw new Error(`previewProject: bar ${slotIndex + 1} does not exist`);
  return {
    ...project,
    tempo: effectiveTempo(project, slotIndex),
    patterns: [{ id: PREVIEW_ID, name: PREVIEW_ID, humanize: null, ...content }],
    arrangement: [{ id: PREVIEW_ID, patternId: PREVIEW_ID, repeats: 1, tempo: null }],
  };
}
