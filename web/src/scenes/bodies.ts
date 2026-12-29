/**
 * Layer factories for bodies in the default scene: stars (surface + point),
 * small star clusters and stand-in galaxies. All but the Sun's model are
 * representations: real data and proper representations arrive in Phases 7–8.
 */

import {
  BufferGeometry,
  type Color,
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
import { applyDust, glowSprites, nebulaSprites, type Sprites } from './galaxy/structure';
import { createSpriteMaterial } from '@/render/SpriteMaterial';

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

export interface Lifetime {
  /** Years since the Big Bang. */
  born: number;
  /** Time-fade fraction after birth. */
  fade: number;
  /** Stars accumulate over cosmic time (galaxies). */
  assembles?: boolean;
}

export interface StarOptions {
  id: string;
  label: string;
  provenance: Provenance;
  radius: number;
  temperature: number;
  absMag: number;
  /** Cosmic time from which the star exists (years since the Big Bang). */
  bornYears: number;
  /** Time-fade fraction after birth. */
  birthFade: number;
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
    timeRange: [o.bornYears, Infinity],
    scaleRange: [0, Infinity],
    fade: { time: o.birthFade },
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
  life: Lifetime,
): Layer {
  const count = absMag.length;
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geo.setAttribute('absMag', new Float32BufferAttribute(absMag, 1));
  const mat = createStarMaterial({ magLimit: EXPOSURE_INSIDE, minFlux: 0.035, maxSize: 9 });
  const points = new Points(geo, mat);
  points.frustumCulled = false;
  let formed = 1;
  let budget = 1;
  const draw = () => geo.setDrawRange(0, Math.max(1, Math.floor(count * formed * budget)));
  return {
    id,
    label,
    provenance: 'procedural',
    frame,
    object: points,
    timeRange: [life.born, Infinity],
    scaleRange: [0, Infinity],
    boundingRadius: extent,
    fade: { time: life.fade },
    update: (ctx, v) => {
      const u = mat.uniforms;
      u.uMagLimit!.value = galaxyExposure(ctx.distanceToFrame(exposureFrame));
      u.uPixelRatio!.value = ctx.pixelRatio;
      u.uOpacity!.value = v;
      // a galaxy fills with stars as cosmic star formation proceeds (modeled)
      formed = life.assembles ? Math.max(0.06, ctx.era.assembled) : 1;
      // while stars form fast, the population is brighter and bluer (modeled look)
      const young = life.assembles ? ctx.era.starFormation * (1 - ctx.era.assembled) : 0;
      u.uBrightness!.value = 1 + 2.5 * young;
      (u.uTint!.value as Color).setRGB(1 - 0.35 * young, 1 - 0.15 * young, 1 + 0.25 * young);
      // young discs are smaller and puffier, settling as they age (modeled look)
      const grown = life.assembles ? ctx.era.assembled : 1;
      const size = 0.55 + 0.45 * grown;
      points.scale.set(size, size * (1 + 2.5 * (1 - grown)), size);
      draw();
    },
    setQuality: (q) => {
      budget = q.particleFraction;
      draw();
    },
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}

export function spritePoints(s: Sprites): Points {
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(s.positions, 3));
  geo.setAttribute('color', new Float32BufferAttribute(s.colors, 3));
  geo.setAttribute('radius', new Float32BufferAttribute(s.radius, 1));
  const points = new Points(geo, createSpriteMaterial());
  points.frustumCulled = false;
  return points;
}

/** A procedural galaxy (Milky Way, or a stand-in for another galaxy). */
export function galaxyLayer(
  frame: Frame,
  meta: { id: string; label: string },
  gen: GalaxyOptions,
  life: Lifetime,
  /** Angle of the spiral pattern at a cosmic time, radians. */
  turn?: (timeYears: number) => number,
): Layer {
  const scale = gen.scale ?? 1;
  const stars = generateGalaxyStars(gen);
  applyDust(stars.positions, stars.colors, gen);
  const base = pointsLayer(
    frame,
    meta.id,
    meta.label,
    stars.positions,
    stars.colors,
    stars.absMag,
    16 * KILOPARSEC * scale,
    frame,
    life,
  );
  const glow = spritePoints(glowSprites(22000, gen));
  const nebulae = spritePoints(nebulaSprites(420, gen));
  const group = new Group();
  group.add(base.object, glow, nebulae);
  const sprites = [glow, nebulae];
  const material = (p: Points) => p.material as ShaderMaterial;
  return {
    ...base,
    object: group,
    update: (ctx, v) => {
      base.update!(ctx, v);
      if (turn) group.rotation.y = turn(ctx.timeYears);
      // seen from outside only: from inside, the stars alone make the sky
      const seen = smoothstep(7, 24, ctx.distanceToFrame(frame) / (KILOPARSEC * scale));
      // from the Sun (8 kpc out) they would be all but invisible yet fill the screen many
      // times over, so they stay off until they can be seen
      const outside = Math.max(0, seen - 0.05) / 0.95;
      const forming = life.assembles ? ctx.era.starFormation : 0.12;
      const grown = life.assembles ? ctx.era.assembled : 1;
      const halfHeight = ((globalThis.innerHeight || 800) * ctx.pixelRatio) / 2;
      for (const p of sprites) {
        p.visible = outside * v > 0;
        p.scale.copy(base.object.scale);
        material(p).uniforms.uHalfHeight!.value = halfHeight;
        material(p).uniforms.uSize!.value = base.object.scale.x;
      }
      material(glow).uniforms.uIntensity!.value = 0.019 * outside * v * (0.35 + 0.65 * grown);
      // star formation was far busier around 10 billion years ago (modeled look)
      material(nebulae).uniforms.uIntensity!.value = outside * v * (0.25 + 1.3 * forming);
    },
    dispose: () => {
      base.dispose!();
      for (const p of sprites) {
        p.geometry.dispose();
        material(p).dispose();
      }
    },
  };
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
  life: Lifetime;
  /** An old population (globular): cooler, redder stars. */
  old?: boolean;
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
    if (o.old) mag[i] = mag[i]! + 3; // no luminous blue stars left, and thousands overlap
    const t = o.old ? 3500 + 3000 * (1 - u) : 30000 * Math.pow(1 - u, 1.6) + 4000;
    blackbodyColorFast(t, col, i * 3);
  }
  return pointsLayer(frame, o.id, o.label, pos, col, mag, o.radius * 3, o.exposureFrame, o.life);
}
