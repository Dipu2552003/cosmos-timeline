/**
 * The Layer contract: every visual system (CMB, cosmic web, a galaxy, stars,
 * a planet, …) is a Layer living in one reference frame. The engine places the
 * frame relative to the camera; the registry decides how visible the layer is
 * from cosmic time and camera distance, so eras and scales crossfade, never cut.
 */

import type { Object3D } from 'three';
import type { EraState } from '@/core/era';
import type { Frame, FrameContext } from '@/frames/FrameGraph';
import type { QualitySettings } from '@/engine/quality';

/** Where the content comes from — shown to users as a badge. */
export type Provenance = 'observed' | 'simulated' | 'modeled' | 'procedural' | 'artistic';

export const PROVENANCE_LABEL: Record<Provenance, string> = {
  observed: 'Observed',
  simulated: 'Simulated',
  modeled: 'Modeled',
  procedural: 'Procedural',
  artistic: 'Artistic',
};

export interface LayerContext extends FrameContext {
  /** Era weights at the current cosmic time (Phase 5). */
  era: EraState;
  /** Real seconds since the previous rendered frame. */
  dt: number;
  /** Real seconds since engine start — for purely decorative animation only. */
  wallSeconds: number;
  cameraFrame: Frame;
  /** Camera distance to the origin of the given frame, metres. */
  distanceToFrame(frame: Frame): number;
  /** Current device pixel ratio used for rendering (for pixel-sized sprites). */
  pixelRatio: number;
  /** Metres per local unit of the given frame. */
  metersPerUnit(frame: Frame): number;
}

export interface LayerFade {
  /** Time fade width as a fraction of the boundary time (default 0.1 → 10%). */
  time?: number;
  /** Scale fade width in decades of distance (default 0.5). */
  scale?: number;
}

export interface Layer {
  readonly id: string;
  readonly label: string;
  readonly provenance: Provenance;
  /** Frame whose coordinates `object` is expressed in. */
  readonly frame: Frame;
  /** Root Three.js object of the layer (added to the frame's render group). */
  readonly object: Object3D;
  /**
   * Cosmic time interval (years since the Big Bang) in which the layer exists.
   * Use `Infinity` as the upper bound for "until the present" (open-ended).
   */
  readonly timeRange: readonly [number, number];
  /**
   * Camera distance interval (metres) to the layer's content in which it is shown.
   * Distance is measured to the bounding sphere (0 when inside it).
   */
  readonly scaleRange: readonly [number, number];
  /** Bounding-sphere radius around the frame origin, in the frame's local units. */
  readonly boundingRadius?: number;
  readonly fade?: LayerFade;
  /** Load data/resources. Must honour `signal` (abort on dispose). */
  load?(signal: AbortSignal): Promise<void>;
  /** Per-frame update; only called once loaded and while visible. */
  update?(ctx: LayerContext, visibility: number): void;
  /** Adapt to a quality tier (e.g. draw fewer particles). */
  setQuality?(q: QualitySettings): void;
  dispose?(): void;
}

const smoothstep = (e0: number, e1: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/**
 * Time visibility in [0, 1]. Fade-in lasts from `min` to `min·(1+f)`; fade-out from
 * `max·(1−f)` to `max`. A bound of ≤ 0 (min) or Infinity (max) is open.
 */
export function timeFade(t: number, [min, max]: readonly [number, number], f: number): number {
  let w = 1;
  if (min > 0) w *= f > 0 ? smoothstep(min, min * (1 + f), t) : t >= min ? 1 : 0;
  if (Number.isFinite(max)) w *= f > 0 ? 1 - smoothstep(max * (1 - f), max, t) : t <= max ? 1 : 0;
  return w;
}

/**
 * Distance visibility in [0, 1], fading in log space over `decades` inside each
 * bound. A bound of ≤ 0 (min) or Infinity (max) is open.
 */
export function scaleFade(d: number, [min, max]: readonly [number, number], decades: number) {
  if (d <= 0) return min <= 0 ? 1 : 0;
  const v = Math.log10(d);
  let w = 1;
  if (min > 0) {
    const lo = Math.log10(min);
    w *= decades > 0 ? smoothstep(lo, lo + decades, v) : v >= lo ? 1 : 0;
  }
  if (Number.isFinite(max)) {
    const hi = Math.log10(max);
    w *= decades > 0 ? 1 - smoothstep(hi - decades, hi, v) : v <= hi ? 1 : 0;
  }
  return w;
}

/** Distance (metres) from the camera to the layer's bounding sphere (0 inside). */
export function distanceToLayer(layer: Layer, ctx: LayerContext): number {
  const d = ctx.distanceToFrame(layer.frame);
  const r = (layer.boundingRadius ?? 0) * ctx.metersPerUnit(layer.frame);
  return Math.max(0, d - r);
}

export function layerVisibility(layer: Layer, ctx: LayerContext): number {
  return (
    timeFade(ctx.timeYears, layer.timeRange, layer.fade?.time ?? 0.1) *
    scaleFade(distanceToLayer(layer, ctx), layer.scaleRange, layer.fade?.scale ?? 0.5)
  );
}
