/**
 * Precision diagnostics: emulate what the GPU computes in float32.
 *
 * `gpuTransformF32` reproduces the GPU's float32 model-view multiplication.
 * `measurePrecision` compares the float32 result with the float64 LCA composition
 * (an independent code path from the renderer's `CameraSpace`). It measures GPU
 * error only; float64 composition error is verified separately by exact-arithmetic
 * tests (see FrameGraph.test.ts).
 */

import { Similarity, Vec3d } from '@/core/math64';
import type { Frame, FrameGraph } from './FrameGraph';

const f = Math.fround;

/** Emulates the GPU: float32 matrix (sR | t) applied to a float32 vertex in float32 arithmetic. */
export function gpuTransformF32(m: Similarity, p: Vec3d): Vec3d {
  const r = m.rotation;
  const s = m.scale;
  const x = f(p.x);
  const y = f(p.y);
  const z = f(p.z);
  const row = (a: number, b: number, c: number, d: number) =>
    f(f(f(f(f(s * a) * x) + f(f(s * b) * y)) + f(f(s * c) * z)) + f(d));
  return new Vec3d(
    row(r.m00, r.m01, r.m02, m.translation.x),
    row(r.m10, r.m11, r.m12, m.translation.y),
    row(r.m20, r.m21, r.m22, m.translation.z),
  );
}

/** Float64 model-view transform object frame → camera space, via the LCA. */
export function cameraRelative(
  graph: FrameGraph,
  objectFrame: Frame,
  cameraFrame: Frame,
  cameraLocalPos: Vec3d,
  out = new Similarity(),
): Similarity {
  graph.relative(objectFrame, cameraFrame, out);
  out.translation.sub(cameraLocalPos);
  return out;
}

export interface PrecisionReport {
  /** |error| of the floating-origin pipeline (float32 GPU stage), metres. */
  floatingOriginError: number;
  /** |error| if every position were a single float32 root-frame coordinate, metres. */
  naiveGlobalError: number;
  /** Camera-to-vertex distance, metres. */
  distance: number;
}

/** Float32 error for vertex `p` (in `objectFrame`) seen from `cameraLocalPos` in `cameraFrame`. */
export function measurePrecision(
  graph: FrameGraph,
  objectFrame: Frame,
  p: Vec3d,
  cameraFrame: Frame,
  cameraLocalPos: Vec3d,
): PrecisionReport {
  const mv = cameraRelative(graph, objectFrame, cameraFrame, cameraLocalPos);
  const truth = mv.apply(p);
  const floatingOriginError = gpuTransformF32(mv, p).distanceTo(truth);

  // naive: object and camera both stored as float32 root coordinates
  const root = graph.root;
  const objGlobal = graph.relative(objectFrame, root).apply(p);
  const camGlobal = graph.relative(cameraFrame, root).apply(cameraLocalPos);
  const naive = new Vec3d(
    f(f(objGlobal.x) - f(camGlobal.x)),
    f(f(objGlobal.y) - f(camGlobal.y)),
    f(f(objGlobal.z) - f(camGlobal.z)),
  );
  const camToRoot = graph.relative(cameraFrame, root);
  const truthRoot = camToRoot.rotation.applyTo(truth).scale(camToRoot.scale);
  return {
    floatingOriginError,
    naiveGlobalError: naive.distanceTo(truthRoot),
    distance: truth.length(),
  };
}
