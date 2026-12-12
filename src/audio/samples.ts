/**
 * Sample manifest (public/samples/manifest.json, written by scripts/fetch-samples.sh):
 * per sample key, velocity layers ascending by minVelocity, each with one or more takes (round-robin).
 */
export interface SampleLayer {
  minVelocity: number;
  files: string[];
}
export type SampleManifest = Record<string, SampleLayer[]>;

/** Level trims in dB per sample key, measured from the generated files (ride/hats/splash are recorded quiet). */
export const TRIM_DB: Record<string, number> = { ride: 9, crash2: 3, splash: 8, hat_pedal: 6, hat_closed: 3 };

export function validateManifest(raw: unknown): SampleManifest {
  if (typeof raw !== 'object' || raw === null) throw new Error('Sample manifest is not an object');
  for (const [key, layers] of Object.entries(raw)) {
    if (!Array.isArray(layers) || layers.length === 0) throw new Error(`Sample manifest: "${key}" has no layers`);
    let prev = 0;
    for (const l of layers as SampleLayer[]) {
      if (typeof l.minVelocity !== 'number' || l.minVelocity <= prev) {
        throw new Error(`Sample manifest: "${key}" layers must ascend by minVelocity`);
      }
      if (!Array.isArray(l.files) || l.files.length === 0) throw new Error(`Sample manifest: "${key}" layer ${l.minVelocity} has no files`);
      prev = l.minVelocity;
    }
    if ((layers as SampleLayer[])[0].minVelocity !== 1) throw new Error(`Sample manifest: "${key}" must start at velocity 1`);
  }
  return raw as SampleManifest;
}

/** Highest layer whose minVelocity ≤ velocity, plus that layer's top velocity. */
export function pickLayer(layers: SampleLayer[], velocity: number): { layer: SampleLayer; top: number } {
  let i = 0;
  while (i + 1 < layers.length && layers[i + 1].minVelocity <= velocity) i++;
  const top = i + 1 < layers.length ? layers[i + 1].minVelocity - 1 : 127;
  return { layer: layers[i], top };
}

/**
 * Gain within a layer: amplitude ∝ (velocity / layerTop)², i.e. the usual ~40·log10 velocity curve,
 * relative to the loudness the layer's sample was recorded at.
 */
export function layerGain(velocity: number, top: number): number {
  return Math.min(1, velocity / top) ** 2;
}

/** Round-robin: rotate through a layer's takes per (key, layer). */
export class RoundRobin {
  private next = new Map<string, number>();
  pick(key: string, layer: SampleLayer): string {
    const k = `${key}@${layer.minVelocity}`;
    const i = this.next.get(k) ?? 0;
    this.next.set(k, (i + 1) % layer.files.length);
    return layer.files[i];
  }
  reset(): void {
    this.next.clear();
  }
}
