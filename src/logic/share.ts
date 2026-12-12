/**
 * Share links (SPEC Phase 5): the project in the URL fragment, `#s=<base64url(deflate-raw(compact JSON))>`.
 * The fragment never reaches a server. The compact format drops ids (positions instead) and the default
 * track list, which keeps links ~3× shorter than the raw project. It has its own version number.
 */
import { defaultTracks, GM_MAP } from '../data/drumMaps';
import type { HumanizeParams, Pattern, Project, Slot, Subdivision, Track } from '../types/sequencer';
import { removeUnusedPatterns } from './arrangement';
import { newId, SCHEMA_VERSION, validateProject } from './project';

export const SHARE_VERSION = 1;
export const SHARE_PREFIX = '#s=';
/** Links longer than this get a warning: some chat apps and forums cut URLs around 2,000 characters. */
export const LONG_LINK = 2000;

type CompactHumanize = [seed: number, vel: number, protect: 0 | 1, drift: number, bias: number, flam: 0 | 1, lock: 0 | 1];
/** A default track by index into defaultTracks(), or a full custom track. */
type CompactTrack = number | [id: string, name: string, note: number, sampleKey: string];
/** hits = flat [track, step, velocity, micro, ...] */
type CompactPattern = [name: string, num: number, den: number, sub: Subdivision, humanize: CompactHumanize | 0, hits: number[]];
type CompactSlot = [pattern: number, repeats: number, tempo: number | 0];

interface Compact {
  v: number;
  t: string;
  b: number;
  m: string;
  h: CompactHumanize | 0;
  k: CompactTrack[] | 0; // 0 = default track list
  f?: number[]; // per-track flags (1 mute, 2 solo, 4 hidden); omitted when all clear
  p: CompactPattern[];
  a: CompactSlot[];
}

const packHumanize = (h: HumanizeParams | null): CompactHumanize | 0 =>
  h ? [h.seed, h.velocityVariance, h.protectAccents ? 1 : 0, h.timingDrift, h.bias, h.flamGuard ? 1 : 0, h.lockRepeats ? 1 : 0] : 0;

const unpackHumanize = (h: CompactHumanize | 0): HumanizeParams | null =>
  h === 0 ? null : {
    seed: h[0], velocityVariance: h[1], protectAccents: h[2] === 1, timingDrift: h[3], bias: h[4], flamGuard: h[5] === 1, lockRepeats: h[6] === 1,
  };

export function toCompact(full: Project): Compact {
  const project = removeUnusedPatterns(full); // unused patterns play nowhere: keep links short
  const defaults = defaultTracks();
  const sameAsDefault = (t: Track, i: number) => {
    const d = defaults.findIndex((x) => x.id === t.id);
    const def = defaults[d];
    return d !== -1 && def.name === t.name && def.midiNote === t.midiNote && def.sampleKey === t.sampleKey ? d : -1 - i;
  };
  const trackRefs = project.tracks.map(sameAsDefault);
  const isDefaultList = project.tracks.length === defaults.length && trackRefs.every((r, i) => r === i);
  const k: CompactTrack[] | 0 = isDefaultList ? 0 : project.tracks.map((t, i) => (trackRefs[i] >= 0 ? trackRefs[i] : [t.id, t.name, t.midiNote, t.sampleKey]));
  const trackIndex = new Map(project.tracks.map((t, i) => [t.id, i]));
  const patternIndex = new Map(project.patterns.map((p, i) => [p.id, i]));
  const flags = project.tracks.map((t) => (t.mute ? 1 : 0) | (t.solo ? 2 : 0) | (t.hidden ? 4 : 0));
  return {
    v: SHARE_VERSION,
    t: project.title,
    b: project.tempo,
    m: project.drumMapId,
    h: packHumanize(project.humanize),
    k,
    ...(flags.some((f) => f !== 0) ? { f: flags } : {}),
    p: project.patterns.map((p) => [
      p.name, p.timeSignature[0], p.timeSignature[1], p.subdivision, packHumanize(p.humanize),
      p.hits.flatMap((h) => [trackIndex.get(h.trackId)!, h.stepIndex, h.velocity, h.microTimingOffset]),
    ]),
    a: project.arrangement.map((s) => [patternIndex.get(s.patternId)!, s.repeats, s.tempo ?? 0]),
  };
}

export function fromCompact(c: Compact): Project {
  const bad = (msg: string): never => { throw new Error(`This share link is damaged (${msg}).`); };
  if (typeof c !== 'object' || c === null || typeof c.v !== 'number') bad('no version');
  if (c.v > SHARE_VERSION) throw new Error('This share link was made by a newer version of BlastForge. Reload the page to update, then try again.');
  if (c.v !== SHARE_VERSION) bad(`unknown version ${c.v}`);
  if (!Array.isArray(c.p) || !Array.isArray(c.a)) bad('missing bars');
  const defaults = defaultTracks();
  const tracks: Track[] = (c.k === 0 ? defaults.map((_, i) => i) : c.k).map((ref, i) => {
    const base = typeof ref === 'number'
      ? defaults[ref] ?? bad(`unknown track ${ref}`)
      : { id: ref[0], name: ref[1], midiNote: ref[2], sampleKey: ref[3], mute: false, solo: false, hidden: false };
    const f = c.f?.[i] ?? 0;
    return { ...base, mute: (f & 1) !== 0, solo: (f & 2) !== 0, hidden: (f & 4) !== 0 };
  });
  const patterns: Pattern[] = c.p.map(([name, num, den, sub, h, flat]) => {
    if (!Array.isArray(flat) || flat.length % 4 !== 0) bad(`bad hits in “${name}”`);
    const hits = [];
    for (let i = 0; i < flat.length; i += 4) {
      const track = tracks[flat[i]] ?? bad(`hit on unknown track ${flat[i]}`);
      hits.push({ id: newId('h'), trackId: track.id, stepIndex: flat[i + 1], velocity: flat[i + 2], microTimingOffset: flat[i + 3] });
    }
    return { id: newId('pat'), name, timeSignature: [num, den], subdivision: sub, humanize: unpackHumanize(h), hits };
  });
  const arrangement: Slot[] = c.a.map(([pi, repeats, tempo]) => ({
    id: newId('slot'),
    patternId: (patterns[pi] ?? bad(`bar points at missing pattern ${pi}`)).id,
    repeats,
    tempo: tempo === 0 ? null : tempo,
  }));
  return validateProject({
    version: SCHEMA_VERSION,
    title: String(c.t ?? 'Shared track'),
    tempo: c.b,
    ppq: 480,
    drumMapId: c.m ?? GM_MAP.id,
    humanize: unpackHumanize(c.h),
    tracks,
    patterns,
    arrangement,
  });
}

// ---------- bytes ↔ text ----------

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) throw new Error('This share link is damaged (invalid characters).');
  const bin = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
}

/** The fragment (starting with `#s=`) for a project. */
export async function encodeShare(project: Project): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(toCompact(project)));
  return SHARE_PREFIX + toBase64Url(await pipe(json, new CompressionStream('deflate-raw')));
}

/** Whether a location hash carries a share link. */
export const isShareHash = (hash: string) => hash.startsWith(SHARE_PREFIX);

export async function decodeShare(hash: string): Promise<Project> {
  if (!isShareHash(hash)) throw new Error('Not a BlastForge share link.');
  const payload = hash.slice(SHARE_PREFIX.length);
  if (!payload) throw new Error('This share link is empty.');
  const bytes = fromBase64Url(payload);
  let json: string;
  try {
    json = new TextDecoder().decode(await pipe(bytes, new DecompressionStream('deflate-raw')));
  } catch {
    throw new Error('This share link is damaged or was cut off. Ask for the full link again.');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error('This share link is damaged (not readable).');
  }
  return fromCompact(parsed as Compact);
}
