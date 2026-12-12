import { useEffect, useRef, useState } from 'preact/hooks';
import { LONG_LINK } from '../logic/share';
import { Modal } from './Modal';

interface Props {
  url: string;
  /** Why the dialog opened (e.g. the clipboard was blocked). */
  reason: string;
  onClose: () => void;
}

/** Fallback when the clipboard is unavailable: show the link selected so it can be copied by hand. */
export function ShareLinkModal({ url, reason, onClose }: Props) {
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
      setStatus('Still blocked. Press Ctrl+C (Cmd+C on Mac) to copy the selected link.');
    }
  };

  return (
    <Modal
      title="Share link"
      onClose={onClose}
      wide
      footer={
        <>
          <button type="button" class="link-btn" onClick={onClose}>[close]</button>
          <button type="button" class="link-btn primary" onClick={retry}>[copy]</button>
        </>
      }
    >
      <p>{reason} The link is selected below: press Ctrl+C (Cmd+C on Mac) to copy it.</p>
      <textarea
        ref={field}
        class="share-url"
        readOnly
        rows={4}
        value={url}
        aria-label="Share link"
        data-autofocus
        onFocus={(e) => (e.target as HTMLTextAreaElement).select()}
      />
      <p class="hz-note">
        {url.length.toLocaleString()} characters.
        {url.length > LONG_LINK && ` Some chat apps and forums cut links over ${LONG_LINK.toLocaleString()} characters; if it arrives broken, send a .json backup instead.`}
        {status && <strong> {status}</strong>}
      </p>
    </Modal>
  );
}
