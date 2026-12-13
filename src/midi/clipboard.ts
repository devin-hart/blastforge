/**
 * Clipboard text for "paste into Reaper" (public/reaper/BlastForge_paste.lua decodes it):
 *   BLASTFORGE-MIDI 1
 *   <title, single line>
 *   <base64 of the exported .mid, wrapped at 76 chars>
 * Text is the only clipboard type browsers can write that a DAW-side script can read.
 */
export const CLIP_MAGIC = 'BLASTFORGE-MIDI';
export const CLIP_VERSION = 1;

function toBase64(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

/** True when clipboard text looks like a BlastForge MIDI clip (from REAPER's copy script or [copy for Reaper]). */
export function isMidiClip(text: string): boolean {
  return text.trimStart().startsWith(`${CLIP_MAGIC} `);
}

export function encodeMidiClip(bytes: Uint8Array, title: string): string {
  const b64 = toBase64(bytes);
  const lines = b64.match(/.{1,76}/g) ?? [];
  const safeTitle = title.replace(/[\r\n]+/g, ' ').trim() || 'BlastForge clip';
  return [`${CLIP_MAGIC} ${CLIP_VERSION}`, safeTitle, ...lines, ''].join('\n');
}

/** Decoder for clips pasted from REAPER (and the reference for the Lua paste script). Tolerates CRLF from Wine/Windows clipboards. */
export function decodeMidiClip(text: string): { title: string; bytes: Uint8Array } {
  const lines = text.replace(/\r/g, '').trimStart().split('\n');
  const [magic, version] = (lines[0] ?? '').trim().split(' ');
  if (magic !== CLIP_MAGIC) throw new Error('Clipboard does not hold a BlastForge clip.');
  if (Number(version) !== CLIP_VERSION) throw new Error(`Unsupported BlastForge clip version ${version}.`);
  const b64 = lines.slice(2).join('').replace(/\s+/g, '');
  const bin = atob(b64);
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  if (bin.slice(0, 4) !== 'MThd') throw new Error('BlastForge clip is damaged (no MIDI header).');
  return { title: lines[1] ?? '', bytes };
}
