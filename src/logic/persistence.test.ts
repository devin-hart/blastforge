import { describe, expect, it } from 'vitest';
import { createProject } from './project';
import { setCell } from './edits';
import {
  BACKUP_KEY, loadSession, loadUserPresets, presetFromPattern, PRESETS_KEY, projectFromJson,
  projectToJson, safeFileName, saveSession, saveUserPresets, SESSION_KEY,
} from './persistence';

function memory() {
  const m = new Map<string, string>();
  return {
    m,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}

describe('session autosave', () => {
  it('round-trips a project', () => {
    const s = memory();
    expect(loadSession(s)).toEqual({ kind: 'empty' });
    let p = createProject();
    p = setCell(p, p.patterns[0].id, 'kick', 3, 110);
    saveSession(p, s);
    expect(loadSession(s)).toEqual({ kind: 'ok', project: p });
  });

  it('keeps unreadable data under a backup key and reports it', () => {
    const s = memory();
    s.setItem(SESSION_KEY, '{"version":99}');
    const r = loadSession(s);
    expect(r.kind).toBe('error');
    expect(r.kind === 'error' && r.message).toMatch(/unsupported project version 99/);
    expect(s.getItem(BACKUP_KEY)).toBe('{"version":99}');
    s.setItem(SESSION_KEY, 'not json');
    expect(loadSession(s).kind).toBe('error');
  });

  it('surfaces storage failures', () => {
    const s = { ...memory(), setItem: () => { throw new Error('QuotaExceededError'); } };
    expect(() => saveSession(createProject(), s)).toThrow(/Autosave failed: QuotaExceededError/);
  });
});

describe('user presets', () => {
  it('saves and loads presets made from a pattern', () => {
    const s = memory();
    let p = createProject();
    p = setCell(p, p.patterns[0].id, 'snare', 4, 122);
    const preset = presetFromPattern(p.patterns[0], '  my beat ', 'up-1');
    expect(preset).toMatchObject({ id: 'up-1', name: 'my beat', subdivision: '16', hits: [{ trackId: 'snare', stepIndex: 4, velocity: 122, microTimingOffset: 0 }] });
    expect('id' in preset.hits[0]).toBe(false);
    saveUserPresets([preset], s);
    expect(loadUserPresets(s)).toEqual([preset]);
  });

  it('fails loudly on corrupt presets', () => {
    const s = memory();
    s.setItem(PRESETS_KEY, '{oops');
    expect(() => loadUserPresets(s)).toThrow(/corrupt/);
    s.setItem(PRESETS_KEY, '[{"id":1}]');
    expect(() => loadUserPresets(s)).toThrow(/unexpected format/);
  });
});

describe('JSON backup', () => {
  it('round-trips and validates', () => {
    const p = createProject();
    expect(projectFromJson(projectToJson(p))).toEqual(p);
    expect(() => projectFromJson('nope')).toThrow(/not valid JSON/);
    expect(() => projectFromJson(JSON.stringify({ ...p, arrangement: [] }))).toThrow(/empty arrangement/);
  });

  it('makes safe file names', () => {
    expect(safeFileName('KVLT Drums: part/2')).toBe('KVLT_Drums_part2');
    expect(safeFileName('???')).toBe('blastforge');
  });
});
