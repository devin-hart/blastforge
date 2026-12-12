import { useEffect, useRef } from 'preact/hooks';

export interface ShortcutHandlers {
  togglePlay: () => void;
  undo: () => void;
  redo: () => void;
  copy: () => void;
  paste: () => void;
}

/** Elements where Space keeps its normal meaning (typing, opening a select, toggling a checkbox). */
function spaceBelongsTo(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return true;
  return target instanceof HTMLInputElement && target.type !== 'range';
}

/** Text-entry elements keep their native undo/copy/paste. */
function isTextEntry(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target instanceof HTMLTextAreaElement) return true;
  return target instanceof HTMLInputElement && !['checkbox', 'radio', 'range', 'button'].includes(target.type);
}

/**
 * Space: play/stop · Ctrl/Cmd+Z: undo · Ctrl/Cmd+Shift+Z or Ctrl+Y: redo · Ctrl/Cmd+C/V: copy/paste bar.
 */
export function useShortcuts(handlers: ShortcutHandlers): void {
  const ref = useRef(handlers);
  ref.current = handlers;

  useEffect(() => {
    const isSpace = (e: KeyboardEvent) => e.code === 'Space' && !e.ctrlKey && !e.metaKey && !e.altKey;
    const dialogOf = (t: EventTarget | null) => (t instanceof Element ? t.closest('[aria-modal="true"]') : null);
    // Dialogs own the keyboard, except Space in dialogs that opt in (e.g. Humanize live preview).
    const blocked = (e: KeyboardEvent) => {
      const d = dialogOf(e.target);
      return d !== null && !(isSpace(e) && d.hasAttribute('data-space-play'));
    };
    const down = (e: KeyboardEvent) => {
      if (blocked(e)) return;
      const h = ref.current;
      if (isSpace(e)) {
        if (spaceBelongsTo(e.target)) return;
        e.preventDefault();
        if (!e.repeat) h.togglePlay();
        return;
      }
      if (!(e.ctrlKey || e.metaKey) || e.altKey || isTextEntry(e.target)) return;
      const key = e.key.toLowerCase();
      if (key === 'z') {
        e.preventDefault();
        if (e.shiftKey) h.redo();
        else h.undo();
      } else if (key === 'y' && !e.shiftKey) {
        e.preventDefault();
        h.redo();
      } else if (key === 'c' && !e.shiftKey) {
        if (window.getSelection()?.toString()) return; // let the user copy selected text
        e.preventDefault();
        h.copy();
      } else if (key === 'v' && !e.shiftKey) {
        e.preventDefault();
        h.paste();
      }
    };
    // Swallow Space keyup so a focused button isn't also clicked.
    const up = (e: KeyboardEvent) => {
      if (isSpace(e) && !spaceBelongsTo(e.target) && !blocked(e)) e.preventDefault();
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);
}
