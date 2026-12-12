import { useEffect, useRef, useState } from 'preact/hooks';
import type { Store } from '../logic/history';
import { downloadBlob, projectFromJson, projectToJson, safeFileName } from '../logic/persistence';
import { importMidi } from '../midi/importer';
import type { Project } from '../types/sequencer';
import type { ConfirmOptions } from './useConfirm';

interface Options {
  store: Store;
  confirm: (opts: ConfirmOptions) => Promise<boolean>;
  fail: (err: unknown) => void;
  flash: (msg: string) => void;
  /** Called after the project was replaced (reset selection etc.). */
  onReplaced: () => void;
}

/** .mid import, .json backup save/load, and drag-and-drop of either onto the page. */
export function useProjectFiles({ store, confirm, fail, flash, onReplaced }: Options) {
  const midInput = useRef<HTMLInputElement>(null);
  const jsonInput = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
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
    elements,
  };
}
