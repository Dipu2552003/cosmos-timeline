/**
 * Keyboard shortcuts: the single source for both the global handler and the
 * help overlay, so the two can never disagree.
 */

import { nearestRateIndex, RATE_PRESETS } from './timeline/ruler';

export type ShortcutAction =
  | 'search'
  | 'help'
  | 'playPause'
  | 'reverse'
  | 'slower'
  | 'faster'
  | 'focusTimeline'
  | 'cinema'
  | 'escape'
  | 'back'
  | 'home'
  | 'flyMode';

export interface Shortcut {
  /** Keys as shown to people. */
  keys: readonly string[];
  label: string;
  group: 'Time' | 'Navigate' | 'Explore' | 'View';
  /** Handled globally (false = documented only, handled where focus is). */
  action?: ShortcutAction;
}

export const SHORTCUTS: readonly Shortcut[] = [
  { keys: ['Space'], label: 'Play / pause', group: 'Time', action: 'playPause' },
  { keys: ['R'], label: 'Reverse direction', group: 'Time', action: 'reverse' },
  { keys: ['[', ']'], label: 'Slower / faster', group: 'Time', action: 'slower' },
  { keys: ['T'], label: 'Focus the timeline', group: 'Time', action: 'focusTimeline' },
  { keys: ['← →'], label: 'Step through time (timeline focused; Shift = fine)', group: 'Time' },
  { keys: ['PgUp', 'PgDn'], label: 'Big steps (timeline focused)', group: 'Time' },
  { keys: ['Home', 'End'], label: 'Start of history / today (timeline focused)', group: 'Time' },
  {
    keys: ['+', '−', '0'],
    label: 'Zoom timeline in / out / fit (timeline focused)',
    group: 'Time',
  },
  { keys: ['Drag'], label: 'Orbit (or look around in fly mode)', group: 'Navigate' },
  { keys: ['Scroll', 'Pinch'], label: 'Zoom in / out', group: 'Navigate' },
  { keys: ['W A S D'], label: 'Fly forward / left / back / right', group: 'Navigate' },
  { keys: ['Q', 'E'], label: 'Fly down / up', group: 'Navigate' },
  { keys: ['Shift'], label: 'Fly faster (hold)', group: 'Navigate' },
  { keys: ['F'], label: 'Switch fly / orbit mode', group: 'Navigate', action: 'flyMode' },
  {
    keys: ['B', 'Backspace'],
    label: 'Back to the previous view',
    group: 'Navigate',
    action: 'back',
  },
  { keys: ['H'], label: 'Home view', group: 'Navigate', action: 'home' },
  {
    keys: ['/', 'Ctrl K'],
    label: 'Search (Enter flies there)',
    group: 'Explore',
    action: 'search',
  },
  {
    keys: ['Esc'],
    label: 'Close search, panel or cinema mode',
    group: 'Explore',
    action: 'escape',
  },
  { keys: ['C'], label: 'Cinema mode (hide the interface)', group: 'View', action: 'cinema' },
  { keys: ['?'], label: 'Keyboard shortcuts', group: 'View', action: 'help' },
  { keys: ['`'], label: 'Developer diagnostics', group: 'View' },
];

/** Minimal shape of a keyboard event (testable without the DOM). */
export interface KeyLike {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  /** What the event targets: typing fields and buttons keep their own keys. */
  targetKind: 'text' | 'button' | 'other';
}

/** The global action for a key press, or null. */
export function matchShortcut(e: KeyLike): ShortcutAction | null {
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === 'k') return 'search';
  if (e.key === 'Escape') return 'escape';
  if (mod || e.altKey || e.targetKind === 'text') return null;
  switch (e.key) {
    case '/':
      return 'search';
    case '?':
      return 'help';
    case ' ':
      // a focused button uses Space to activate itself
      return e.targetKind === 'button' ? null : 'playPause';
    case 'r':
    case 'R':
      return 'reverse';
    case '[':
      return 'slower';
    case ']':
      return 'faster';
    case 't':
    case 'T':
      return 'focusTimeline';
    case 'c':
    case 'C':
      return 'cinema';
    case 'f':
    case 'F':
      return 'flyMode';
    case 'b':
    case 'B':
    case 'Backspace':
      return 'back';
    case 'h':
    case 'H':
      return 'home';
    default:
      return null;
  }
}

/** Next rate preset in a direction, keeping the playback direction (sign). */
export function stepRate(rate: number, dir: 1 | -1): number {
  const i = Math.min(RATE_PRESETS.length - 1, Math.max(0, nearestRateIndex(rate) + dir));
  return (rate < 0 ? -1 : 1) * RATE_PRESETS[i]!.value;
}
