/**
 * Project store with snapshot undo/redo. All edits go through dispatch().
 * Edits sharing a `group` key (e.g. one drag-paint gesture) collapse into one undo step.
 */
import type { Project } from '../types/sequencer';

export const HISTORY_LIMIT = 200;

export type Edit = (p: Project) => Project;
type Listener = () => void;

export interface Store {
  get(): Project;
  dispatch(edit: Edit, group?: string): void;
  /** End the current group so the next grouped edit starts a new undo step. */
  endGroup(): void;
  /** Discard the open group's changes (e.g. a cancelled live preview). No-op if `group` isn't open. */
  cancelGroup(group: string): void;
  undo(): void;
  redo(): void;
  canUndo(): boolean;
  canRedo(): boolean;
  subscribe(fn: Listener): () => void;
}

export function createStore(initial: Project): Store {
  let present = initial;
  let past: Project[] = [];
  let future: Project[] = [];
  let activeGroup: string | null = null;
  const listeners = new Set<Listener>();
  const emit = () => listeners.forEach((fn) => fn());

  return {
    get: () => present,
    dispatch(edit, group) {
      const next = edit(present);
      if (next === present) return;
      const merge = group !== undefined && group === activeGroup;
      if (!merge) {
        past = [...past, present].slice(-HISTORY_LIMIT);
      }
      activeGroup = group ?? null;
      future = [];
      present = next;
      emit();
    },
    endGroup() {
      activeGroup = null;
    },
    cancelGroup(group) {
      if (activeGroup !== group) return;
      const prev = past[past.length - 1];
      activeGroup = null;
      if (!prev) return;
      past = past.slice(0, -1);
      present = prev;
      emit();
    },
    undo() {
      const prev = past[past.length - 1];
      if (!prev) return;
      past = past.slice(0, -1);
      future = [present, ...future];
      present = prev;
      activeGroup = null;
      emit();
    },
    redo() {
      const next = future[0];
      if (!next) return;
      future = future.slice(1);
      past = [...past, present];
      present = next;
      activeGroup = null;
      emit();
    },
    canUndo: () => past.length > 0,
    canRedo: () => future.length > 0,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}
