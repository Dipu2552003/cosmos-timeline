/**
 * Layer factories for bodies in the default scene: stars (surface + point),
 * small star clusters and stand-in galaxies. All but the Sun's model are
 * representations: real data and proper representations arrive in Phases 7–8.
 */

import {
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  Points,
  SphereGeometry,
  type ShaderMaterial,
} from 'three';
import { createRng, gaussian } from '@/core/random';
import { KILOPARSEC } from '@/core/units';
import type { Frame } from '@/frames/FrameGraph';
import type { Layer, Provenance } from '@/layers/Layer';
import { blackbodyColor, blackbodyColorFast } from '@/physics/stars';
import { createStarMaterial, createStarSurfaceMaterial } from '@/render/StarMaterial';
import { generateGalaxyStars, type GalaxyOptions } from './galaxy/proceduralGalaxy';

/**
 * Exposure: the procedural galaxy has ~3·10⁵ stars instead of ~10¹¹, so each
 * point stands for many real stars and the "camera" is set more sensitive than an
 * eye (artistic exposure, documented). Outside a galaxy the exposure follows
 * distance so the galaxy stays visible as a whole.
 */
export const EXPOSURE_INSIDE = 11.5;
/** HDR surface radiance (relative): centre just reaches white under AgX (which saturates near 3), so the limb darkening stays visible; bloom takes only the capped excess. */
const SURFACE_INTENSITY = 3.2;

/**
 * Shared "camera" exposure: brighter as the camera moves away from the galaxy
 * it is looking at, on the Milky Way's size scale. Everything inside one galaxy
 * uses the same value, so relative brightness stays physical.
 */
export function galaxyExposure(distanceToGalaxy: number): number {
  return EXPOSURE_INSIDE + 5 * Math.log10(Math.max(1, distanceToGalaxy / (12 * KILOPARSEC)));
}

export function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

export interface StarOptions {
  id: string;
  label: string;
  provenance: Provenance;
  radius: number;
  temperature: number;
  absMag: number;
  /** Cosmic time from which the star exists (years since the Big Bang). */
  bornYears?: number;
  /** Galaxy whose exposure the star shares. */
  exposureFrame?: Frame;
}

/** A star: limb-darkened surface when resolved, a point when far away. */
export function starLayer(frame: Frame, o: StarOptions): Layer {
  const color = blackbodyColor(o.temperature);
  const group = new Group();
  const sphereGeo = new SphereGeometry(o.radius, 96, 48);
  const surface = createStarSurfaceMaterial(color, SURFACE_INTENSITY, 0.6);
  group.add(new Mesh(sphereGeo, surface));
  // the same star as a point, so it stays visible from far away
  const pointGeo = new BufferGeometry();
  pointGeo.setAttribute('position', new Float32BufferAttribute([0, 0, 0], 3));
  pointGeo.setAttribute('color', new Float32BufferAttribute(color, 3));
  pointGeo.setAttribute('absMag', new Float32BufferAttribute([o.absMag], 1));
  const pointMat: ShaderMaterial = createStarMaterial({ magLimit: EXPOSURE_INSIDE, maxSize: 9 });
  const point = new Points(pointGeo, pointMat);
  point.frustumCulled = false;
  group.add(point);
  return {
    id: o.id,
    label: o.label,
    provenance: o.provenance,
    frame,
    object: group,
    timeRange: [o.bornYears ?? 9.2e9, Infinity],
    scaleRange: [0, Infinity],
    update: (ctx, v) => {
      // hand over from point to disc once the disc is resolved (angular radius
      // ~2 → 8 px at ~1 mrad per pixel), so a close-up isn't a giant glare sprite
      const angRadius = o.radius / Math.max(ctx.distanceToFrame(frame), o.radius);
      const resolved = smoothstep(0.002, 0.008, angRadius);
      pointMat.uniforms.uPixelRatio!.value = ctx.pixelRatio;
      pointMat.uniforms.uOpacity!.value = v * (1 - resolved);
      if (o.exposureFrame) {
        pointMat.uniforms.uMagLimit!.value = galaxyExposure(ctx.distanceToFrame(o.exposureFrame));
      }
      surface.uniforms.uIntensity!.value = SURFACE_INTENSITY * v;
      surface.visible = resolved > 0;
    },
    dispose: () => {
      sphereGeo.dispose();
      surface.dispose();
      pointGeo.dispose();
      pointMat.dispose();
    },
  };
}

function pointsLayer(
  frame: Frame,
  id: string,
  label: string,
  positions: Float32Array,
  colors: Float32Array,
  absMag: Float32Array,
  extent: number,
  exposureFrame: Frame,
): Layer {
  const count = absMag.length;
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geo.setAttribute('absMag', new Float32BufferAttribute(absMag, 1));
  const mat = createStarMaterial({ magLimit: EXPOSURE_INSIDE, minFlux: 0.035, maxSize: 9 });
  const points = new Points(geo, mat);
  points.frustumCulled = false;
  return {
    id,
    label,
    provenance: 'procedural',
    frame,
    object: points,
    timeRange: [1e9, Infinity],
    scaleRange: [0, Infinity],
    boundingRadius: extent,
    fade: { time: 0.3 },
    update: (ctx, v) => {
      const u = mat.uniforms;
      u.uMagLimit!.value = galaxyExposure(ctx.distanceToFrame(exposureFrame));
      u.uPixelRatio!.value = ctx.pixelRatio;
      u.uOpacity!.value = v;
    },
    setQuality: (q) => geo.setDrawRange(0, Math.max(1, Math.floor(count * q.particleFraction))),
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}

/** A procedural galaxy (Milky Way, or a stand-in for another galaxy). */
export function galaxyLayer(
  frame: Frame,
  meta: { id: string; label: string },
  gen: GalaxyOptions,
): Layer {
  const scale = gen.scale ?? 1;
  const stars = generateGalaxyStars(gen);
  return pointsLayer(
    frame,
    meta.id,
    meta.label,
    stars.positions,
    stars.colors,
    stars.absMag,
    16 * KILOPARSEC * scale,
    frame,
  );
}

export interface ClusterLayerOptions {
  id: string;
  label: string;
  count: number;
  seed: number;
  /** Half-light radius, metres. */
  radius: number;
  /** Galaxy whose exposure the cluster shares. */
  exposureFrame: Frame;
}

/** A young open cluster: hot bright stars concentrated to the centre (procedural). */
export function clusterLayer(frame: Frame, o: ClusterLayerOptions): Layer {
  const r = createRng(o.seed);
  const n = o.count;
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  const mag = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const s = o.radius * 0.6;
    pos[i * 3] = gaussian(r) * s;
    pos[i * 3 + 1] = gaussian(r) * s;
    pos[i * 3 + 2] = gaussian(r) * s;
    // a few luminous B stars, many fainter A–K stars
    const u = r();
    mag[i] = -1.8 + 10 * Math.pow(u, 0.4); // ~5% brighter than M_V 0.5, like the Pleiades
    const t = 30000 * Math.pow(1 - u, 1.6) + 4000;
    blackbodyColorFast(t, col, i * 3);
  }
  return pointsLayer(frame, o.id, o.label, pos, col, mag, o.radius * 3, o.exposureFrame);
}
