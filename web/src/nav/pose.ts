/**
 * Camera pose: the frame the camera lives in, its float64 position in that frame
 * and its orientation (camera axes → frame axes). The camera frame must be
 * metric, so positions are in metres.
 *
 * Re-parenting (criterion 4.C): the camera always lives in the deepest metric
 * frame whose influence sphere contains it, so its coordinates stay small and
 * precise wherever it goes. Switching frames re-expresses the same pose exactly
 * (float64 similarity composition), so nothing moves on screen.
 */

import { Quaternion } from 'three';
import { Similarity, Vec3d } from '@/core/math64';
import type { Frame, FrameGraph } from '@/frames/FrameGraph';
import { quatFromMat3d } from './vec';

export class Pose {
  constructor(
    public frame: Frame,
    public readonly position = new Vec3d(),
    public readonly orientation = new Quaternion(),
  ) {}

  copy(p: Pose): this {
    this.frame = p.frame;
    this.position.copy(p.position);
    this.orientation.copy(p.orientation);
    return this;
  }

  clone(): Pose {
    return new Pose(this.frame, this.position.clone(), this.orientation.clone());
  }
}

const REL = new Similarity();
const Q = new Quaternion();

/**
 * Express `pose` in frame `to` (both metric), in place. Extra direction vectors
 * (e.g. a velocity) are rotated along with it.
 */
export function convertPose(graph: FrameGraph, pose: Pose, to: Frame, ...dirs: Vec3d[]): void {
  if (pose.frame === to) return;
  graph.relative(pose.frame, to, REL);
  REL.apply(pose.position, pose.position);
  pose.orientation.premultiply(quatFromMat3d(REL.rotation, Q)).normalize();
  for (const d of dirs) REL.rotation.applyTo(d, d);
  pose.frame = to;
}

/** Is `frame` a valid camera frame (metres per unit = 1)? */
function metric(graph: FrameGraph, frame: Frame): boolean {
  return graph.isMetric(frame, 1e-9);
}

const LOCAL = new Vec3d();
const INV = new Similarity();

/**
 * Find the best camera frame for a position given in `from` coordinates:
 * climb while outside the current frame's influence, then descend into the
 * child (through non-metric frames too) whose influence contains the point,
 * preferring the one the point is relatively closest to.
 */
export function bestFrame(graph: FrameGraph, from: Frame, position: Vec3d): Frame {
  let frame = from;
  const p = new Vec3d().copy(position);
  // climb
  while (frame.parent && (!metric(graph, frame) || p.length() > frame.influenceRadius)) {
    frame.toParent.apply(p, p);
    frame = frame.parent;
  }
  // descend
  for (;;) {
    let best: Frame | null = null;
    let bestScore = Infinity;
    const bestLocal = new Vec3d();
    const visit = (parent: Frame, pp: Vec3d) => {
      for (const c of parent.children) {
        INV.invertOf(c.toParent).apply(pp, LOCAL);
        if (!metric(graph, c)) {
          visit(c, LOCAL.clone());
          continue;
        }
        if (!Number.isFinite(c.influenceRadius)) continue; // only bounded frames pull the camera in
        const score = LOCAL.length() / c.influenceRadius;
        if (score <= 1 && score < bestScore) {
          best = c;
          bestScore = score;
          bestLocal.copy(LOCAL);
        }
      }
    };
    visit(frame, p);
    if (!best) return frame;
    frame = best;
    p.copy(bestLocal);
  }
}

/**
 * Move the pose into its best frame. Returns the previous frame when it
 * changed (for diagnostics), else null.
 */
export function reparent(graph: FrameGraph, pose: Pose, ...dirs: Vec3d[]): Frame | null {
  const target = bestFrame(graph, pose.frame, pose.position);
  if (target === pose.frame) return null;
  const prev = pose.frame;
  convertPose(graph, pose, target, ...dirs);
  return prev;
}
