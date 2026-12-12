import { useEffect, useRef, useState } from 'preact/hooks';
import { LONG_LINK } from '../logic/share';
import { Modal } from './Modal';

interface Props {
  url: string;
  /** Dialog title; defaults to the share-link wording. */
  title?: string;
  /** What the text is, for the instructions ("link", "clip"). */
  what?: string;
  /** Show the share-link length warning. */
  linkWarning?: boolean;
  /** Why the dialog opened (e.g. the clipboard was blocked). */
  reason: string;
  onClose: () => void;
}

/** Fallback when the clipboard is unavailable: show the link selected so it can be copied by hand. */
export function ShareLinkModal({ url, reason, onClose, title = 'Share link', what = 'link', linkWarning = true }: Props) {
  const field = useRef<HTMLTextAreaElement>(null);
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    field.current?.select();
  }, []);

  const retry = async () => {
    field.current?.select();
    try {
      await navigator.clipboard.writeText(url);
      setStatus('Copied.');
    } catch {
      setStatus(`Still blocked. Press Ctrl+C (Cmd+C on Mac) to copy the selected ${what}.`);
    }
  };

  return (
    <Modal
      title={title}
      onClose={onClose}
      wide
      footer={
        <>
          <button type="button" class="link-btn" onClick={onClose}>[close]</button>
          <button type="button" class="link-btn primary" onClick={retry}>[copy]</button>
        </>
      }
    >
      <p>{reason} The {what} is selected below: press Ctrl+C (Cmd+C on Mac) to copy it.</p>
      <textarea
        ref={field}
        class="share-url"
        readOnly
        rows={4}
        value={url}
        aria-label={title}
        data-autofocus
        onFocus={(e) => (e.target as HTMLTextAreaElement).select()}
      />
      <p class="hz-note">
        {url.length.toLocaleString()} characters.
        {linkWarning && url.length > LONG_LINK && ` Some chat apps and forums cut links over ${LONG_LINK.toLocaleString()} characters; if it arrives broken, send a .json backup instead.`}
        {status && <strong> {status}</strong>}
      </p>
    </Modal>
  );
}
