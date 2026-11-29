/**
 * Reference-frame graph.
 *
 * Every object lives in exactly one frame. A frame stores its transform to its
 * parent (similarity: rotation, uniform scale, translation, in float64), which may
 * be time-dependent (orbits, cosmic expansion via the scale factor).
 *
 * Rules (see docs/PROJECT.md §4 and SCIENCE_NOTES.md):
 *  - The root frame is in metres.
 *  - A frame's transform must be a deterministic function of cosmic time
 *    (`FrameContext`) — never of wall-clock time — so scrubbing, reversing and
 *    jumping are exact.
 *  - The camera must live in a *metric* frame (metres per unit = 1) and in the
 *    deepest frame near it; float64 resolution at magnitude X is ≈ X·1.1e-16.
 *
 * `relative()` composes through the lowest common ancestor (used for queries and
 * tests). Per-frame rendering uses `CameraSpace`, a single O(N) pass.
 */

import { Mat3d, Similarity, Vec3d } from '@/core/math64';
import type { CosmicTime } from '@/core/time';

export interface FrameContext {
  /** Canonical time (both since-Big-Bang and since-J2000 coordinates). */
  time: CosmicTime;
  /** Convenience: cosmic time in years since the Big Bang. */
  timeYears: number;
  /** Scale factor a(t). */
  scaleFactor: number;
}

export type FrameEvaluator = (ctx: FrameContext, toParent: Similarity) => void;

export interface FrameOptions {
  id: string;
  label?: string;
  /** Initial transform to the parent. `evaluate`, if given, may overwrite any part of it. */
  toParent?: Similarity;
  /** Time-dependent transform to the parent. Writes into `toParent`. */
  evaluate?: FrameEvaluator;
  /**
   * Radius (metres) of the region in which the camera should be parented to this
   * frame. Used by navigation (Phase 4).
   */
  influenceRadius?: number;
}

export class Frame {
  readonly id: string;
  readonly label: string;
  parent: Frame | null = null;
  readonly children: Frame[] = [];
  readonly toParent: Similarity;
  readonly evaluate: FrameEvaluator | undefined;
  readonly influenceRadius: number;
  depth = 0;

  constructor(opts: FrameOptions) {
    this.id = opts.id;
    this.label = opts.label ?? opts.id;
    this.toParent = opts.toParent?.clone() ?? Similarity.identity();
    this.evaluate = opts.evaluate;
    this.influenceRadius = opts.influenceRadius ?? Infinity;
  }
}

export type FrameGraphEvent = { type: 'added' | 'removed'; frame: Frame };

export class FrameGraph {
  readonly root: Frame;
  private readonly frames = new Map<string, Frame>();
  private readonly listeners = new Set<(e: FrameGraphEvent) => void>();

  constructor(rootOpts: FrameOptions = { id: 'universe', label: 'Universe' }) {
    this.root = new Frame(rootOpts);
    this.frames.set(this.root.id, this.root);
  }

  add(opts: FrameOptions, parent: Frame | string = this.root): Frame {
    if (this.frames.has(opts.id)) throw new Error(`Duplicate frame id "${opts.id}"`);
    const p = typeof parent === 'string' ? this.get(parent) : parent;
    if (this.frames.get(p.id) !== p) throw new Error(`Parent "${p.id}" is not in this graph`);
    const f = new Frame(opts);
    f.parent = p;
    f.depth = p.depth + 1;
    p.children.push(f);
    this.frames.set(f.id, f);
    this.emit({ type: 'added', frame: f });
    return f;
  }

  /**
   * Remove a frame. With `recursive`, its whole subtree is removed (children first);
   * otherwise a frame with children cannot be removed. The root cannot be removed.
   */
  remove(frame: Frame | string, { recursive = false } = {}): void {
    const f = typeof frame === 'string' ? this.get(frame) : frame;
    if (f === this.root) throw new Error('Cannot remove the root frame');
    if (this.frames.get(f.id) !== f) throw new Error(`Frame "${f.id}" is not in this graph`);
    if (f.children.length > 0) {
      if (!recursive) throw new Error(`Frame "${f.id}" has children; pass { recursive: true }`);
      for (const c of [...f.children]) this.remove(c, { recursive: true });
    }
    const siblings = f.parent!.children;
    siblings.splice(siblings.indexOf(f), 1);
    this.frames.delete(f.id);
    f.parent = null;
    this.emit({ type: 'removed', frame: f });
  }

  has(id: string): boolean {
    return this.frames.has(id);
  }

  get(id: string): Frame {
    const f = this.frames.get(id);
    if (!f) throw new Error(`Unknown frame "${id}"`);
    return f;
  }

  all(): IterableIterator<Frame> {
    return this.frames.values();
  }

  get size(): number {
    return this.frames.size;
  }

  subscribe(listener: (e: FrameGraphEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(e: FrameGraphEvent): void {
    for (const l of this.listeners) l(e);
  }

  /**
   * Re-evaluate all time-dependent frame transforms.
   * (Evaluates every frame; visibility-based lazy evaluation comes with streaming, Phase 7–8.)
   */
  update(ctx: FrameContext): void {
    for (const f of this.frames.values()) f.evaluate?.(ctx, f.toParent);
  }

  lowestCommonAncestor(a: Frame, b: Frame): Frame {
    let x: Frame = a;
    let y: Frame = b;
    while (x.depth > y.depth) x = x.parent!;
    while (y.depth > x.depth) y = y.parent!;
    while (x !== y) {
      x = x.parent!;
      y = y.parent!;
    }
    return x;
  }

  /** Transform mapping coordinates of `frame` into coordinates of its ancestor `ancestor`. */
  toAncestor(frame: Frame, ancestor: Frame, out = new Similarity()): Similarity {
    out.setIdentity();
    for (let f: Frame | null = frame; f !== ancestor; f = f.parent) {
      if (!f?.parent) throw new Error(`${ancestor.id} is not an ancestor of ${frame.id}`);
      out.multiply(f.toParent, out); // apply child-to-parent after what we have
    }
    return out;
  }

  /** Transform mapping coordinates in `from` into coordinates in `to` (via the LCA). */
  relative(from: Frame, to: Frame, out = new Similarity()): Similarity {
    if (from === to) return out.setIdentity();
    const lca = this.lowestCommonAncestor(from, to);
    const fromUp = this.toAncestor(from, lca, out);
    const toUp = this.toAncestor(to, lca).invert();
    return out.multiply(toUp, fromUp);
  }

  /** A point given in `from` coordinates, expressed in `to` coordinates. */
  transformPoint(p: Vec3d, from: Frame, to: Frame, out = new Vec3d()): Vec3d {
    return this.relative(from, to).apply(p, out);
  }

  /** Rotation taking directions in `from` axes to `to` axes (e.g. to re-parent a camera pose). */
  rotationBetween(from: Frame, to: Frame, out = new Mat3d()): Mat3d {
    return out.copy(this.relative(from, to).rotation);
  }

  /** Metres per local unit of `frame` (product of scales up to the metric root). */
  metersPerUnit(frame: Frame): number {
    let s = 1;
    for (let f: Frame | null = frame; f && f.parent; f = f.parent) s *= f.toParent.scale;
    return s;
  }

  /** True if the frame's local unit is the metre (required for camera frames). */
  isMetric(frame: Frame, tolerance = 1e-12): boolean {
    return Math.abs(this.metersPerUnit(frame) - 1) <= tolerance;
  }
}
