/**
 * Depth and shader-range test scene (Phase 3, criteria 3.B and 3.F), at
 * `?view=depth`. Self-similar: everything scales with the camera distance d, so
 * one preset per few decades sweeps 1 mm … 10²⁷ m with identical framing.
 *
 * - Three nested sphere pairs (radius r = d/8): an outer GREEN sphere of radius
 *   r(1+ε) around an inner RED sphere of radius r, for ε = 10⁻³, 10⁻⁴, 10⁻⁵.
 *   The front surfaces are ε·r apart at depth ≈ 7r, i.e. a relative depth gap of
 *   ≈ ε/7. Any red pixel showing through is a depth-precision failure.
 * - One star point above them whose exposure is set so it should look equally
 *   bright at every distance: if the star shader overflowed (float32) it would
 *   vanish, flicker or produce NaN (black/blown blocks after bloom).
 */

import {
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  Points,
  SphereGeometry,
} from 'three';
import { FrameGraph } from '@/frames/FrameGraph';
import type { Layer } from '@/layers/Layer';
import type { SceneDefinition, ViewPreset } from '@/engine/Engine';
import { createStarMaterial } from '@/render/StarMaterial';

export const DEPTH_GAPS = [1e-3, 1e-4, 1e-5] as const;
/** Pair centres along x, in units of r. */
export const PAIR_SPACING = 2.6;
const STAR_ABS_MAG = 0;
const PARSEC = 3.0857e16;

export const DEPTH_LAB_PRESETS: readonly ViewPreset[] = Array.from({ length: 11 }, (_, i) => {
  const k = -3 + 3 * i;
  return {
    id: `d${k}`,
    label: `r = 1e${k} m`,
    frame: 'universe',
    distance: 8 * 10 ** k,
    yaw: 0,
    pitch: 0,
  };
});

function depthProbeLayer(frame: ReturnType<FrameGraph['add']>): Layer {
  const group = new Group();
  const sphere = new SphereGeometry(1, 96, 48);
  const red = new MeshBasicMaterial({ color: 0x990000 });
  const green = new MeshBasicMaterial({ color: 0x009900 });
  DEPTH_GAPS.forEach((eps, i) => {
    const x = (i - 1) * PAIR_SPACING;
    const inner = new Mesh(sphere, red);
    inner.position.set(x, 0, 0);
    const outer = new Mesh(sphere, green);
    outer.position.set(x, 0, 0);
    outer.scale.setScalar(1 + eps);
    group.add(inner, outer);
  });
  const starGeo = new BufferGeometry();
  starGeo.setAttribute('position', new Float32BufferAttribute([0, 2.2, 0], 3));
  starGeo.setAttribute('color', new Float32BufferAttribute([1, 0.9, 0.8], 3));
  starGeo.setAttribute('absMag', new Float32BufferAttribute([STAR_ABS_MAG], 1));
  const starMat = createStarMaterial({ magLimit: 0, maxSize: 9 });
  const star = new Points(starGeo, starMat);
  star.frustumCulled = false;
  group.add(star);
  group.traverse((o) => (o.frustumCulled = false));

  return {
    id: 'depth-probe',
    label: 'Depth probe (test pattern)',
    provenance: 'procedural',
    frame,
    object: group,
    timeRange: [0, Infinity],
    scaleRange: [0, Infinity],
    update: (ctx, v) => {
      const d = Math.max(ctx.distanceToFrame(frame), 1e-6);
      group.scale.setScalar(d / 8);
      // exposure so the star's flux is ~4 at any distance (apparent magnitude
      // tracks distance); the shader computes the same quantity on the GPU
      const starDistPc = (d * Math.hypot(1, 2.2 / 8)) / PARSEC;
      const appMag = STAR_ABS_MAG + 5 * Math.log10(starDistPc) - 5;
      starMat.uniforms.uMagLimit!.value = appMag + 1.5;
      starMat.uniforms.uPixelRatio!.value = ctx.pixelRatio;
      starMat.uniforms.uOpacity!.value = v;
    },
    dispose: () => {
      sphere.dispose();
      red.dispose();
      green.dispose();
      starGeo.dispose();
      starMat.dispose();
    },
  };
}

export function buildDepthLab(initialPreset = 'd0'): SceneDefinition {
  const graph = new FrameGraph({ id: 'universe', label: 'Universe' });
  return {
    graph,
    layers: [depthProbeLayer(graph.root)],
    presets: DEPTH_LAB_PRESETS,
    initialPreset,
  };
}
