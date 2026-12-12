import { describe, expect, it } from 'vitest';
import { barTicks, stepsCount, validSubdivisions } from './timing';

describe('timing', () => {
  it('computes bar ticks at 480 PPQ', () => {
    expect(barTicks([4, 4])).toBe(1920);
    expect(barTicks([6, 8])).toBe(1440);
    expect(barTicks([7, 8])).toBe(1680);
  });

  it('derives step counts', () => {
    expect(stepsCount([4, 4], '16')).toBe(16);
    expect(stepsCount([4, 4], '32')).toBe(32);
    expect(stepsCount([4, 4], '16T')).toBe(24);
    expect(stepsCount([4, 4], '32T')).toBe(48);
    expect(stepsCount([6, 8], '16')).toBe(12);
    expect(stepsCount([6, 8], '16T')).toBe(18);
  });

  it('rejects subdivisions that do not divide the bar', () => {
    expect(stepsCount([5, 16], '16T')).toBeNull();
    expect(validSubdivisions([5, 16])).toEqual(['16', '32', '32T']);
  });
});
