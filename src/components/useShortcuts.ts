import { useEffect, useRef } from 'preact/hooks';

export interface ShortcutHandlers {
  togglePlay: () => void;
  undo: () => void;
  redo: () => void;
  /** Copy the selected bar; returns the text to put on the system clipboard. */
  copy: () => string;
  /** Paste: `text` is what the system clipboard holds (a REAPER clip, anything else, or '' if unknown). */
  paste: (text: string) => void;
  /** The system clipboard couldn't be updated after a bar copy. */
  clipboardFailed: (message: string) => void;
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
 * Space: play/stop · Ctrl/Cmd+Z: undo · Ctrl/Cmd+Shift+Z or Ctrl+Y: redo · Ctrl/Cmd+C/V: copy/paste.
 *
 * Ctrl+V is read through the browser's paste event: the only way to see the system clipboard (a REAPER
 * clip) without a permission prompt. Copying a bar also overwrites the system clipboard, so whichever
 * copy is most recent (here or in REAPER) is what Ctrl+V pastes. Not every browser fires copy/paste
 * events when nothing on the page is selected, so the keydown starts a fallback that runs only if the
 * event never arrives (the events fire synchronously during the keydown's default action).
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
        if (window.getSelection()?.toString()) return; // native copy of selected text
        const label = h.copy();
        copyPending = label;
        // No preventDefault: let the browser fire `copy` (below). If it doesn't, use the async API.
        setTimeout(() => {
          if (copyPending !== label) return;
          copyPending = null;
          navigator.clipboard.writeText(label).catch((err: unknown) =>
            ref.current.clipboardFailed(`Couldn't update the system clipboard (${err instanceof Error ? err.message : String(err)}), so Ctrl+V may paste your last REAPER copy instead of this bar.`),
          );
        }, 0);
      } else if (key === 'v' && !e.shiftKey) {
        // No preventDefault: the browser fires `paste` (below) with the clipboard text.
        clearTimeout(pasteFallback);
        pasteFallback = setTimeout(() => ref.current.paste(''), 0);
      }
    };
    let copyPending: string | null = null;
    let pasteFallback: ReturnType<typeof setTimeout> | undefined;
    const clipEventBlocked = (e: ClipboardEvent) => dialogOf(e.target) !== null || isTextEntry(e.target);
    const copy = (e: ClipboardEvent) => {
      if (clipEventBlocked(e) || copyPending === null) return; // not our Ctrl+C (e.g. copying selected text)
      e.preventDefault();
      e.clipboardData?.setData('text/plain', copyPending);
      copyPending = null;
    };
    const paste = (e: ClipboardEvent) => {
      if (clipEventBlocked(e)) return;
      e.preventDefault();
      clearTimeout(pasteFallback);
      pasteFallback = undefined;
      ref.current.paste(e.clipboardData?.getData('text/plain') ?? '');
    };
    // Swallow Space keyup so a focused button isn't also clicked.
    const up = (e: KeyboardEvent) => {
      if (isSpace(e) && !spaceBelongsTo(e.target) && !blocked(e)) e.preventDefault();
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    document.addEventListener('copy', copy);
    document.addEventListener('paste', paste);
    return () => {
      clearTimeout(pasteFallback);
      document.removeEventListener('copy', copy);
      document.removeEventListener('paste', paste);
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);
}
