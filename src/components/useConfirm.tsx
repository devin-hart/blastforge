import type { ComponentChildren } from 'preact';
import { useCallback, useRef, useState } from 'preact/hooks';
import { Modal } from './Modal';

export interface ConfirmOptions {
  title: string;
  message: ComponentChildren;
  confirmLabel?: string;
  cancelLabel?: string;
}

interface Pending {
  opts: ConfirmOptions;
  resolve: (ok: boolean) => void;
}

/** Themed replacement for window.confirm: `if (await confirm({...})) ...`. Render `dialog` somewhere in the tree. */
export function useConfirm(): [(opts: ConfirmOptions) => Promise<boolean>, ComponentChildren] {
  const [pending, setPending] = useState<Pending | null>(null);
  const pendingRef = useRef<Pending | null>(null);

  const confirm = useCallback((opts: ConfirmOptions) => new Promise<boolean>((resolve) => {
    pendingRef.current?.resolve(false); // a newer request supersedes an open one
    const p = { opts, resolve };
    pendingRef.current = p;
    setPending(p);
  }), []);

  const close = (ok: boolean) => {
    pendingRef.current?.resolve(ok);
    pendingRef.current = null;
    setPending(null);
  };

  const dialog = pending && (
    <Modal
      title={pending.opts.title}
      onClose={() => close(false)}
      footer={
        <>
          <button type="button" class="link-btn" onClick={() => close(false)}>[{pending.opts.cancelLabel ?? 'cancel'}]</button>
          <button type="button" class="link-btn primary" data-autofocus onClick={() => close(true)}>
            [{pending.opts.confirmLabel ?? 'ok'}]
          </button>
        </>
      }
    >
      {pending.opts.message}
    </Modal>
  );

  return [confirm, dialog];
}
