/**
 * Camera-space resolver: one O(N), allocation-free pass per frame that computes,
 * for every frame F, the float64 transform F → camera frame C.
 *
 *  1. Walk up from C to the root: T(parent→C) = T(child→C) ∘ inverse(child.toParent).
 *  2. Walk down from the root for all other frames: T(F→C) = T(parent→C) ∘ F.toParent.
 *
 * This has the same precision as composing through the lowest common ancestor
 * (each subtree is reached from its nearest ancestor on the camera path), without
 * recomputing the camera chain for every frame.
 *
 * The camera frame must be metric (the engine enforces it), so camera space is in
 * metres and `scale` of T(F→C) is metres per unit of F.
 */

import { Similarity, Vec3d } from '@/core/math64';
import type { Frame, FrameGraph } from './FrameGraph';

export class CameraSpace {
  private readonly toCamera = new WeakMap<Frame, Similarity>();
  private readonly onPath = new Set<Frame>();
  private readonly stack: Frame[] = [];
  private readonly inv = new Similarity();
  readonly cameraPosition = new Vec3d();
  cameraFrame: Frame | null = null;

  private slot(f: Frame): Similarity {
    let s = this.toCamera.get(f);
    if (!s) {
      s = new Similarity();
      this.toCamera.set(f, s);
    }
    return s;
  }

  /** Recompute all frame → camera transforms. Call after `graph.update(ctx)`. */
  update(graph: FrameGraph, cameraFrame: Frame, cameraPosition: Vec3d): void {
    this.cameraFrame = cameraFrame;
    this.cameraPosition.copy(cameraPosition);

    // 1. camera path, bottom-up
    this.onPath.clear();
    let child = cameraFrame;
    this.slot(child).setIdentity();
    this.onPath.add(child);
    while (child.parent) {
      const p = child.parent;
      this.slot(p).multiply(this.slot(child), this.inv.invertOf(child.toParent));
      this.onPath.add(p);
      child = p;
    }

    // 2. everything else, top-down
    const stack = this.stack;
    stack.length = 0;
    stack.push(graph.root);
    while (stack.length > 0) {
      const f = stack.pop()!;
      if (!this.onPath.has(f)) this.slot(f).multiply(this.slot(f.parent!), f.toParent);
      for (const c of f.children) stack.push(c);
    }
  }

  /**
   * Model-view transform F → camera space (metres, camera at the origin, camera
   * frame axes). Writes into `out`.
   */
  modelView(frame: Frame, out: Similarity): Similarity {
    out.copy(this.slot(frame));
    out.translation.sub(this.cameraPosition);
    return out;
  }

  /** Distance (metres) from the camera to the frame's origin. */
  distanceTo(frame: Frame): number {
    const t = this.slot(frame).translation;
    const p = this.cameraPosition;
    return Math.hypot(t.x - p.x, t.y - p.y, t.z - p.z);
  }

  /** Metres per local unit of the frame (valid because the camera frame is metric). */
  metersPerUnit(frame: Frame): number {
    return this.slot(frame).scale;
  }
}
