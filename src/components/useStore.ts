import { useEffect, useReducer } from 'preact/hooks';
import type { Store } from '../logic/history';
import type { Project } from '../types/sequencer';

/** Re-render whenever the store changes; returns the current project. */
export function useProject(store: Store): Project {
  const [, force] = useReducer((n: number, _: undefined) => n + 1, 0);
  useEffect(() => store.subscribe(() => force(undefined)), [store]);
  return store.get();
}
