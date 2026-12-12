import { describe, expect, it } from 'vitest';
import { defaultTracks } from '../data/drumMaps';
import rawManifest from '../../public/samples/manifest.json';
import { layerGain, pickLayer, RoundRobin, validateManifest } from './samples';

const manifest = validateManifest(rawManifest);
const oggFiles = new Set(
  Object.keys(import.meta.glob('../../public/samples/*.ogg')).map((p) => p.split('/').pop()!.replace(/\.ogg$/, '')),
);

describe('sample manifest', () => {
  it('covers every default track sample key and every file exists', () => {
    for (const t of defaultTracks()) expect(manifest[t.sampleKey], t.sampleKey).toBeDefined();
    for (const layers of Object.values(manifest)) {
      for (const l of layers) for (const f of l.files) expect(oggFiles.has(f), f).toBe(true);
    }
  });

  it('rejects malformed manifests', () => {
    expect(() => validateManifest({ k: [] })).toThrow(/no layers/);
    expect(() => validateManifest({ k: [{ minVelocity: 5, files: ['a'] }] })).toThrow(/start at velocity 1/);
    expect(() => validateManifest({ k: [{ minVelocity: 1, files: ['a'] }, { minVelocity: 1, files: ['b'] }] })).toThrow(/ascend/);
  });
});

describe('layer selection', () => {
  const layers = manifest.kick;
  it('picks layers by velocity', () => {
    expect(pickLayer(layers, 1).layer.minVelocity).toBe(1);
    expect(pickLayer(layers, 50).layer.minVelocity).toBe(1);
    expect(pickLayer(layers, 51).layer.minVelocity).toBe(51);
    expect(pickLayer(layers, 101)).toMatchObject({ top: 101 });
    expect(pickLayer(layers, 127)).toMatchObject({ top: 127 });
    expect(pickLayer(layers, 127).layer.minVelocity).toBe(102);
  });

  it('uses a squared velocity curve within a layer', () => {
    expect(layerGain(127, 127)).toBe(1);
    expect(layerGain(64, 127)).toBeCloseTo(0.254, 3);
    expect(layerGain(130, 127)).toBe(1);
  });

  it('round-robins takes per layer', () => {
    const rr = new RoundRobin();
    const l = manifest.snare[3];
    expect([rr.pick('snare', l), rr.pick('snare', l), rr.pick('snare', l)]).toEqual([l.files[0], l.files[1], l.files[0]]);
  });
});
