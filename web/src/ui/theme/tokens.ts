/**
 * Design tokens — the single source of truth for the visual language
 * (Direction B "Telemetry", PROJECT.md §15).
 *
 * Components use the CSS custom properties generated from this object
 * (`var(--c-text)` etc.), never raw colour literals; `npm run check` enforces it
 * for `src/ui/**`. Contrast requirements are unit-tested from these values.
 */

export const tokens = {
  color: {
    /** Page / space background. */
    void: '#03060b',
    /** Translucent panel surface (over the 3D view, with backdrop blur). */
    panel: 'rgba(4, 10, 18, 0.82)',
    panelSolid: '#060d16',
    /** Primary text and data. */
    text: '#d3e8f3',
    /** Secondary text (descriptions). */
    text2: '#a9bfcc',
    /** Tertiary text (labels, units). Must still meet 4.5:1. */
    text3: '#7d909d',
    /** Hairlines and borders. */
    line: 'rgba(150, 196, 224, 0.2)',
    lineStrong: 'rgba(150, 196, 224, 0.42)',
    /** Signal: "now", the playhead, primary actions, live state. */
    signal: '#ffb547',
    /** Text placed on signal-coloured backgrounds. */
    onSignal: '#03060b',
    /** Errors and warnings. */
    danger: '#ff8a7a',
    /** Focus ring. */
    focus: '#ffb547',
  },
  font: {
    display: "'Red Hat Display Variable', system-ui, sans-serif",
    mono: "'Red Hat Mono Variable', ui-monospace, monospace",
  },
  /** Type scale in px (minimum 11 px for any text). */
  size: {
    xs: '11px',
    sm: '12.5px',
    md: '14px',
    lg: '18px',
    xl: '26px',
    hero: '56px',
  },
  tracking: {
    label: '0.16em',
    title: '0.24em',
  },
  space: {
    1: '4px',
    2: '8px',
    3: '12px',
    4: '16px',
    5: '24px',
    6: '32px',
    7: '48px',
    gutter: 'clamp(16px, 2.6vw, 36px)',
  },
  radius: {
    none: '0',
    sm: '2px',
    pill: '999px',
  },
  /** Cut-corner size for bracketed panels. */
  cut: '14px',
  blur: '12px',
  motion: {
    fast: '120ms',
    base: '240ms',
    slow: '480ms',
    ease: 'cubic-bezier(0.2, 0.7, 0.1, 1)',
    /** Instrument-like stepped entrance. */
    steps: 'steps(7)',
  },
  z: {
    hud: '10',
    panel: '20',
    palette: '30',
    toast: '40',
    dev: '50',
  },
} as const;

const kebab = (s: string) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

/** Flattens tokens into CSS custom properties, e.g. color.lineStrong → --c-line-strong. */
export function cssVariables(t = tokens): Record<string, string> {
  const prefix: Record<string, string> = {
    color: 'c',
    font: 'font',
    size: 'fs',
    tracking: 'track',
    space: 'sp',
    radius: 'r',
    motion: 'm',
    z: 'z',
  };
  const out: Record<string, string> = {};
  for (const [group, value] of Object.entries(t)) {
    if (typeof value === 'string') {
      out[`--${group}`] = value;
      continue;
    }
    for (const [key, v] of Object.entries(value))
      out[`--${prefix[group] ?? group}-${kebab(key)}`] = v;
  }
  return out;
}

/** Installs the CSS variables on an element (the document root by default). */
export function applyTokens(el: HTMLElement = document.documentElement): void {
  for (const [k, v] of Object.entries(cssVariables())) el.style.setProperty(k, v);
}
