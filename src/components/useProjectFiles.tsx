import { useEffect, useRef, useState } from 'preact/hooks';
import type { Store } from '../logic/history';
import { downloadBlob, projectFromJson, projectToJson, safeFileName } from '../logic/persistence';
import { decodeShare, encodeShare, isShareHash, LONG_LINK } from '../logic/share';
import { decodeMidiClip, encodeMidiClip } from '../midi/clipboard';
import { insertClip } from '../logic/pasteClip';
import { downloadMidi, exportMidi } from '../midi/exporter';
import { importMidi } from '../midi/importer';
import type { Project } from '../types/sequencer';
import { ShareLinkModal } from './ShareLinkModal';
import type { ConfirmOptions } from './useConfirm';

interface Options {
  store: Store;
  confirm: (opts: ConfirmOptions) => Promise<boolean>;
  fail: (err: unknown) => void;
  flash: (msg: string) => void;
  /** Called after the project was replaced (reset selection etc.). */
  onReplaced: () => void;
}

/** .mid import, .json backup save/load, drag-and-drop of either, and share links (#s=…). */
export function useProjectFiles({ store, confirm, fail, flash, onReplaced }: Options) {
  const midInput = useRef<HTMLInputElement>(null);
  const jsonInput = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [shareFallback, setShareFallback] = useState<{ url: string; reason: string; reaper?: boolean } | null>(null);
  const opts = useRef({ confirm, fail, flash, onReplaced });
  opts.current = { confirm, fail, flash, onReplaced };

  const replace = async (next: Project, title: string, details: string[]) => {
    const current = store.get();
    const hits = current.patterns.reduce((n, p) => n + p.hits.length, 0);
    if (hits > 0) {
      const ok = await opts.current.confirm({
        title,
        message: (
          <>
            <p>This replaces the current song ({current.arrangement.length} bar slot(s), {hits} hit(s)).</p>
            {details.map((d) => <p key={d}>{d}</p>)}
            <p>Ctrl+Z undoes it.</p>
          </>
        ),
        confirmLabel: 'replace song',
      });
      if (!ok) return false;
    }
    store.dispatch(() => next);
    opts.current.onReplaced();
    return true;
  };

  const openFile = async (file: File) => {
    try {
      if (/\.midi?$/i.test(file.name)) {
        const r = importMidi(await file.arrayBuffer(), store.get(), file.name);
        const details = [`“${file.name}”: ${r.noteCount} notes in ${r.barCount} bar(s), ${r.project.arrangement.length} slot(s) after merging repeats.`];
        if (r.unmapped.length) details.push(`Notes ${r.unmapped.join(', ')} aren't in the kit. They get their own rows (silent here, exported as-is).`);
        details.push(...r.warnings);
        if (await replace(r.project, `Import ${file.name}?`, details)) {
          opts.current.flash(`imported ${r.noteCount} notes`);
          if (r.warnings.length || r.unmapped.length) opts.current.fail([...details.slice(1)].join(' '));
        }
      } else if (/\.json$/i.test(file.name)) {
        const p = projectFromJson(await file.text());
        if (await replace(p, `Load ${file.name}?`, [])) opts.current.flash(`loaded “${p.title}”`);
      } else {
        throw new Error(`“${file.name}” isn't a .mid or .json file.`);
      }
    } catch (err) {
      opts.current.fail(err);
    }
  };

  // Share links: load on open and whenever the fragment changes, then clear it so a reload
  // doesn't re-apply the link over later edits.
  useEffect(() => {
    const openLink = async () => {
      const hash = location.hash;
      if (!isShareHash(hash)) return;
      history.replaceState(null, '', location.pathname + location.search);
      try {
        const p = await decodeShare(hash);
        const hits = p.patterns.reduce((n, x) => n + x.hits.length, 0);
        const details = [`“${p.title}”: ${p.arrangement.length} bar slot(s), ${hits} hit(s), ${p.tempo} BPM.`];
        if (await replace(p, 'Open shared song?', details)) opts.current.flash(`opened “${p.title}”`);
      } catch (err) {
        opts.current.fail(err);
      }
    };
    void openLink();
    window.addEventListener('hashchange', openLink);
    return () => window.removeEventListener('hashchange', openLink);
  }, []);

  useEffect(() => {
    const hasFiles = (e: DragEvent) => e.dataTransfer?.types.includes('Files') ?? false;
    const over = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      setDragging(true);
    };
    const leave = (e: DragEvent) => {
      if (e.relatedTarget === null) setDragging(false);
    };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      setDragging(false);
      const file = e.dataTransfer?.files[0];
      if (file) void openFile(file);
    };
    window.addEventListener('dragover', over);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragover', over);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('drop', drop);
    };
  }, []);

  const onPick = (e: Event) => {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = ''; // allow re-picking the same file
    if (file) void openFile(file);
  };

  const elements = (
    <>
      <input ref={midInput} type="file" accept=".mid,.midi,audio/midi" hidden onChange={onPick} />
      <input ref={jsonInput} type="file" accept=".json,application/json" hidden onChange={onPick} />
      {shareFallback && (
        <ShareLinkModal
          url={shareFallback.url}
          reason={shareFallback.reason}
          onClose={() => setShareFallback(null)}
          {...(shareFallback.reaper ? { title: 'Copy for Reaper', what: 'clip', linkWarning: false } : {})}
        />
      )}
      {dragging && <div class="drop-overlay" aria-hidden="true"><span>drop a .mid or .json to load it</span></div>}
    </>
  );

  return {
    importMid: () => midInput.current?.click(),
    loadJson: () => jsonInput.current?.click(),
    saveJson: () => {
      try {
        const p = store.get();
        downloadBlob(projectToJson(p), 'application/json', `${safeFileName(p.title)}.blastforge.json`);
      } catch (err) {
        opts.current.fail(err);
      }
    },
    /**
     * A clip from public/reaper/BlastForge_copy.lua: its bars go in after slot `after`, as one undo step.
     * Returns the index of the first new bar, or null if it failed.
     */
    pasteClip: (text: string, after: number): number | null => {
      try {
        const current = store.get();
        const { title, bytes } = decodeMidiClip(text);
        const r = importMidi(bytes, current, title || 'Pasted clip');
        const ins = insertClip(current, r.project, after, title);
        store.dispatch(() => ins.project);
        const extra = r.unmapped.length ? ` · ${r.unmapped.length} note number(s) not in the kit got their own row` : '';
        opts.current.flash(`pasted “${title || 'clip'}”: ${r.noteCount} notes as ${ins.count} new bar${ins.count === 1 ? '' : 's'}${extra}`);
        if (r.warnings.length) opts.current.fail(r.warnings.join(' '));
        return ins.first;
      } catch (err) {
        opts.current.fail(err);
        return null;
      }
    },
    exportMid: (excludeMuted: boolean) => {
      try {
        downloadMidi(store.get(), { excludeMuted });
      } catch (err) {
        opts.current.fail(err);
      }
    },
    /** Exported MIDI as clipboard text for public/reaper/BlastForge_paste.lua. */
    copyForReaper: async (excludeMuted: boolean) => {
      let text: string;
      try {
        const p = store.get();
        text = encodeMidiClip(exportMidi(p, { excludeMuted }), p.title);
      } catch (err) {
        return opts.current.fail(err);
      }
      try {
        await navigator.clipboard.writeText(text);
      } catch (err) {
        const why = err instanceof Error ? err.message : String(err);
        return setShareFallback({ url: text, reason: `Your browser blocked copying to the clipboard (${why}).`, reaper: true });
      }
      opts.current.flash('copied for Reaper: run “BlastForge paste” there');
    },
    copyLink: async () => {
      let url: string;
      try {
        url = `${location.origin}${location.pathname}${await encodeShare(store.get())}`;
      } catch (err) {
        return opts.current.fail(err);
      }
      try {
        await navigator.clipboard.writeText(url);
      } catch (err) {
        const why = err instanceof Error ? err.message : String(err);
        return setShareFallback({ url, reason: `Your browser blocked copying to the clipboard (${why}).` });
      }
      if (url.length > LONG_LINK) {
        opts.current.fail(`Link copied, but it's ${url.length.toLocaleString()} characters long. Some chat apps and forums cut links over ${LONG_LINK.toLocaleString()} characters. If it arrives broken, send a .json backup instead.`);
      } else {
        opts.current.flash(`link copied (${url.length} characters)`);
      }
    },
    elements,
  };
}
