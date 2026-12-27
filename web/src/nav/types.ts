/**
 * Navigation data types shared by the engine, scenes and UI.
 */

/** Something the camera can fly to (Phase 4.1). */
export interface NavTarget {
  /** Matches the object id in `content/objects.ts` (search, info panel). */
  id: string;
  label: string;
  /** Metric frame whose origin is the object. */
  frame: string;
  /** Physical radius (solid bodies) or visual extent (diffuse ones), metres. */
  radius: number;
  /** Solid bodies have a surface the camera may not enter; diffuse ones (galaxies) can be entered. */
  solid: boolean;
  /** Arrival distance for go-to; default frames the object at ~1/3 of the view height. */
  viewDistance?: number;
  /** Frame of the light source: go-to then arrives on the day side. */
  litFrom?: string;
  /** Camera distance range (metres) in which the marker is shown. */
  markerRange: readonly [number, number];
}

/** Navigation intents for one frame, from the input layer (all zero when idle). */
export interface NavInput {
  /** Pointer drag this frame, CSS pixels (orbit or look). */
  dragX: number;
  dragY: number;
  /** A pointer (or finger) is held down. */
  dragging: boolean;
  /** Zoom in notches, positive = closer (wheel, trackpad pinch, touch pinch). */
  zoom: number;
  /** Held movement keys, each −1…1: x right, y up, z forward. */
  moveX: number;
  moveY: number;
  moveZ: number;
  /** Speed boost (Shift). */
  boost: boolean;
  /** Any navigation input happened this frame (interrupts flights). */
  active: boolean;
}

export function emptyInput(): NavInput {
  return {
    dragX: 0,
    dragY: 0,
    dragging: false,
    zoom: 0,
    moveX: 0,
    moveY: 0,
    moveZ: 0,
    boost: false,
    active: false,
  };
}

export type NavMode = 'orbit' | 'fly' | 'flight';

/** Requests from the UI (search, info panel, shortcuts). */
export type NavCommand =
  | { type: 'flyTo'; id: string }
  | { type: 'view'; frame: string; distance: number; yaw: number; pitch: number }
  | { type: 'back' }
  | { type: 'home' }
  | { type: 'toggleFly' };
