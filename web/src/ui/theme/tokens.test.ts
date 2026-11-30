import { describe, expect, it } from 'vitest';
import { contrast, over, parseColor, type Rgba } from './contrast';
import { cssVariables, tokens } from './tokens';

const c = tokens.color;
const VOID = parseColor(c.void);
/**
 * Worst realistic backdrop behind a panel: the blurred average of a dense, bright
 * star/particle field (assumption recorded in PROJECT.md §15, criterion 2.B).
 */
const BRIGHT_BACKDROP: Rgba = [70, 78, 90, 1];
const PANEL_ON_VOID = over(parseColor(c.panel), VOID);
const PANEL_ON_BRIGHT = over(parseColor(c.panel), BRIGHT_BACKDROP);

describe('contrast utilities', () => {
  it('match WCAG reference values', () => {
    expect(contrast([0, 0, 0, 1], [255, 255, 255, 1])).toBeCloseTo(21, 5);
    expect(contrast([119, 119, 119, 1], [255, 255, 255, 1])).toBeCloseTo(4.48, 2);
  });
});

describe('design tokens — criterion 2.B (WCAG AA 4.5:1 for text)', () => {
  const texts = {
    text: c.text,
    text2: c.text2,
    text3: c.text3,
    signal: c.signal,
    danger: c.danger,
  };
  for (const [name, value] of Object.entries(texts)) {
    it(`${name} is readable on the void, on panels, and on panels over a bright backdrop`, () => {
      const fg = parseColor(value);
      expect(contrast(fg, VOID)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(fg, PANEL_ON_VOID)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(fg, PANEL_ON_BRIGHT)).toBeGreaterThanOrEqual(4.5);
    });
  }

  it('text on signal-coloured buttons is readable', () => {
    expect(contrast(parseColor(c.onSignal), parseColor(c.signal))).toBeGreaterThanOrEqual(4.5);
  });

  it('the focus ring is visible against the void (≥ 3:1, non-text)', () => {
    expect(contrast(parseColor(c.focus), VOID)).toBeGreaterThanOrEqual(3);
  });

  it('exports every token as a CSS variable', () => {
    const v = cssVariables();
    expect(v['--c-text3']).toBe(c.text3);
    expect(v['--fs-hero']).toBe('56px');
    expect(v['--sp-gutter']).toContain('clamp');
    expect(v['--cut']).toBe('14px');
  });
});
