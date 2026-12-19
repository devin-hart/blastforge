import { describe, expect, it } from 'vitest';
import { initialViewBars } from './useBarView';

describe('initialViewBars', () => {
  it('opens on 1 bar on a phone with nothing saved', () => {
    expect(initialViewBars(null, true)).toBe(1);
  });

  it('opens on 2 bars on a wider screen with nothing saved', () => {
    expect(initialViewBars(null, false)).toBe(2);
  });

  it('keeps a saved choice on any screen', () => {
    expect(initialViewBars('4', true)).toBe(4);
    expect(initialViewBars('2', true)).toBe(2);
    expect(initialViewBars('1', false)).toBe(1);
  });

  it('ignores a corrupt saved value', () => {
    expect(initialViewBars('3', true)).toBe(1);
    expect(initialViewBars('', false)).toBe(2);
    expect(initialViewBars('junk', false)).toBe(2);
  });
});
