import { describe, expect, it } from 'vitest';
import { RATE_PRESETS } from './timeline/ruler';
import { matchShortcut, SHORTCUTS, stepRate, type KeyLike } from './shortcuts';

const key = (k: string, extra: Partial<KeyLike> = {}): KeyLike => ({
  key: k,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  targetKind: 'other',
  ...extra,
});

describe('global shortcuts', () => {
  it('map keys to actions', () => {
    expect(matchShortcut(key(' '))).toBe('playPause');
    expect(matchShortcut(key('r'))).toBe('reverse');
    expect(matchShortcut(key('['))).toBe('slower');
    expect(matchShortcut(key(']'))).toBe('faster');
    expect(matchShortcut(key('T'))).toBe('focusTimeline');
    expect(matchShortcut(key('c'))).toBe('cinema');
    expect(matchShortcut(key('?'))).toBe('help');
    expect(matchShortcut(key('/'))).toBe('search');
    expect(matchShortcut(key('k', { ctrlKey: true }))).toBe('search');
    expect(matchShortcut(key('k', { metaKey: true }))).toBe('search');
    expect(matchShortcut(key('f'))).toBe('flyMode');
    expect(matchShortcut(key('b'))).toBe('back');
    expect(matchShortcut(key('Backspace'))).toBe('back');
    expect(matchShortcut(key('h'))).toBe('home');
    // fly keys are held keys handled by the navigation input layer, not actions
    for (const k of ['w', 'a', 's', 'd', 'q', 'e']) expect(matchShortcut(key(k))).toBeNull();
  });

  it('never steal keys while typing, except Ctrl+K and Esc', () => {
    const typing = { targetKind: 'text' as const };
    for (const k of [' ', 'r', 'c', '/', '?', 't', 'b', 'Backspace', 'f', 'h'])
      expect(matchShortcut(key(k, typing))).toBeNull();
    expect(matchShortcut(key('k', { ...typing, ctrlKey: true }))).toBe('search');
    expect(matchShortcut(key('Escape', typing))).toBe('escape');
  });

  it('let a focused button keep Space, and ignore modified keys', () => {
    expect(matchShortcut(key(' ', { targetKind: 'button' }))).toBeNull();
    expect(matchShortcut(key('r', { ctrlKey: true }))).toBeNull();
    expect(matchShortcut(key('c', { altKey: true }))).toBeNull();
  });

  it('documents every global action in the help list', () => {
    const documented = new Set(SHORTCUTS.map((s) => s.action).filter(Boolean));
    for (const a of [
      'search',
      'help',
      'playPause',
      'reverse',
      'slower',
      'focusTimeline',
      'cinema',
      'escape',
    ]) {
      expect(documented.has(a as never)).toBe(true);
    }
  });
});

describe('stepRate', () => {
  it('steps through presets, clamps at the ends and keeps the direction', () => {
    const v = RATE_PRESETS.map((p) => p.value);
    expect(stepRate(v[3]!, 1)).toBe(v[4]);
    expect(stepRate(v[3]!, -1)).toBe(v[2]);
    expect(stepRate(-v[3]!, 1)).toBe(-v[4]!);
    expect(stepRate(v.at(-1)!, 1)).toBe(v.at(-1));
    expect(stepRate(v[0]!, -1)).toBe(v[0]);
  });
});
