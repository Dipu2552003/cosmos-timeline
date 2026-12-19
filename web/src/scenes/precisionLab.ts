/**
 * Phase 1 test scene ("precision lab"). Not the real universe: a deliberately
 * extreme set of nested frames used to prove the coordinate architecture.
 *
 *   universe (root, metres)
 *   ├─ comoving        scale = a(t) · Mpc  → procedural "cosmic web" points (Mpc units)
 *   └─ galaxy          at a(t) · (2000, 1500, −1800) Mpc ≈ 1e26 m today
 *      └─ star-system  8 kpc from the galactic centre
 *         └─ planet    orbiting at 1 AU
 *            └─ probe  20 000 km from the planet: a 1 m cube and a 10 m grid
 */

import {
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  GridHelper,
  Group,
  LineBasicMaterial,
  LineLoop,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshNormalMaterial,
  PointLight,
  Points,
  PointsMaterial,
  SphereGeometry,
  AmbientLight,
  EdgesGeometry,
  LineSegments,
} from 'three';
import { Mat3d, Similarity, Vec3d } from '@/core/math64';
import { createRng, gaussian } from '@/core/random';
import { AU, JULIAN_YEAR, KILOPARSEC, MEGAPARSEC } from '@/core/units';
import { FrameGraph } from '@/frames/FrameGraph';
import type { Layer } from '@/layers/Layer';
import type { SceneDefinition, ViewPreset } from '@/engine/Engine';

const rng = createRng;

const WEB_HALF_SIZE_MPC = 2600;
const GALAXY_COMOVING_MPC = new Vec3d(2000, 1500, -1800);
const GALAXY_RADIUS = 15 * KILOPARSEC;

export function cosmicWebLayer(frame: ReturnType<FrameGraph['add']>): Layer {
  const r = rng(7);
  const nodes: Vec3d[] = [];
  for (let i = 0; i < 260; i++) {
    nodes.push(
      new Vec3d(
        (r() * 2 - 1) * WEB_HALF_SIZE_MPC,
        (r() * 2 - 1) * WEB_HALF_SIZE_MPC,
        (r() * 2 - 1) * WEB_HALF_SIZE_MPC,
      ),
    );
  }
  const pos: number[] = [];
  const col: number[] = [];
  const c = new Color();
  // filaments between near neighbours + clumps at nodes
  for (const a of nodes) {
    const near = nodes
      .filter((b) => b !== a)
      .sort((p, q) => p.distanceTo(a) - q.distanceTo(a))
      .slice(0, 3);
    for (const b of near) {
      for (let k = 0; k < 70; k++) {
        const t = r();
        const jitter = 18 + 30 * Math.sin(Math.PI * t);
        pos.push(
          a.x + (b.x - a.x) * t + gaussian(r) * jitter,
          a.y + (b.y - a.y) * t + gaussian(r) * jitter,
          a.z + (b.z - a.z) * t + gaussian(r) * jitter,
        );
        c.setHSL(0.6, 0.35, 0.55 + 0.2 * r());
        col.push(c.r, c.g, c.b);
      }
    }
    for (let k = 0; k < 90; k++) {
      pos.push(a.x + gaussian(r) * 25, a.y + gaussian(r) * 25, a.z + gaussian(r) * 25);
      c.setHSL(0.1, 0.4, 0.75);
      col.push(c.r, c.g, c.b);
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new Float32BufferAttribute(col, 3));
  const mat = new PointsMaterial({
    size: 1.6,
    sizeAttenuation: false,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  const points = new Points(geo, mat);
  points.frustumCulled = false;
  return {
    id: 'cosmic-web',
    label: 'Cosmic web (test pattern)',
    provenance: 'procedural',
    frame,
    object: points,
    timeRange: [3e5, Infinity],
    scaleRange: [0, Infinity],
    boundingRadius: WEB_HALF_SIZE_MPC * Math.sqrt(3), // comoving Mpc (frame units)
    fade: { time: 1 },
    update: (_ctx, v) => {
      mat.opacity = 0.55 * v;
    },
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}

function galaxyLayer(frame: ReturnType<FrameGraph['add']>): Layer {
  const r = rng(42);
  const n = 60000;
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  const c = new Color();
  for (let i = 0; i < n; i++) {
    const bulge = r() < 0.18;
    let x: number, y: number, z: number;
    if (bulge) {
      const rad = Math.abs(gaussian(r)) * 1.2 * KILOPARSEC;
      const th = r() * Math.PI * 2;
      const ph = Math.acos(2 * r() - 1);
      x = rad * Math.sin(ph) * Math.cos(th);
      y = rad * Math.cos(ph) * 0.6;
      z = rad * Math.sin(ph) * Math.sin(th);
      c.setRGB(1.0, 0.82, 0.6);
    } else {
      const rad = (-Math.log(1 - r() * 0.98) / 3.2) * GALAXY_RADIUS;
      const arm = r() < 0.5 ? 0 : Math.PI;
      const th = arm + Math.log(rad / KILOPARSEC + 1) * 2.4 + gaussian(r) * 0.32;
      x = rad * Math.cos(th);
      z = rad * Math.sin(th);
      y = gaussian(r) * 0.15 * KILOPARSEC;
      const young = r() < 0.6;
      c.setRGB(young ? 0.65 : 1.0, young ? 0.78 : 0.9, young ? 1.0 : 0.75);
    }
    pos.set([x, y, z], i * 3);
    col.set([c.r, c.g, c.b], i * 3);
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new Float32BufferAttribute(col, 3));
  const mat = new PointsMaterial({
    size: 1.4,
    sizeAttenuation: false,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  const points = new Points(geo, mat);
  points.frustumCulled = false;
  return {
    id: 'galaxy',
    label: 'Spiral galaxy (test pattern)',
    provenance: 'procedural',
    frame,
    object: points,
    timeRange: [5e8, Infinity],
    boundingRadius: GALAXY_RADIUS,
    scaleRange: [0, Infinity],
    fade: { time: 0.3 },
    update: (_ctx, v) => {
      mat.opacity = 0.8 * v;
    },
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}

function starSystemLayer(frame: ReturnType<FrameGraph['add']>): Layer {
  const g = new Group();
  const sunGeo = new SphereGeometry(6.957e8, 48, 24);
  const sunMat = new MeshBasicMaterial({ color: new Color(1.0, 0.92, 0.75) });
  g.add(new Mesh(sunGeo, sunMat));
  const light = new PointLight(0xffffff, 3, 0, 0);
  g.add(light);
  g.add(new AmbientLight(0xffffff, 0.04));
  const ringPts: number[] = [];
  for (let i = 0; i < 256; i++) {
    const a = (i / 256) * Math.PI * 2;
    ringPts.push(Math.cos(a) * AU, 0, Math.sin(a) * AU);
  }
  const ringGeo = new BufferGeometry();
  ringGeo.setAttribute('position', new Float32BufferAttribute(ringPts, 3));
  const ringMat = new LineBasicMaterial({ color: 0x3a4a66, transparent: true });
  g.add(new LineLoop(ringGeo, ringMat));
  return {
    id: 'star-system',
    label: 'Star + orbit',
    provenance: 'procedural',
    frame,
    object: g,
    timeRange: [9.2e9, Infinity],
    scaleRange: [0, 3e17],
    boundingRadius: 1.2 * AU,
    update: (_ctx, v) => {
      ringMat.opacity = v;
    },
    dispose: () => {
      sunGeo.dispose();
      sunMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
    },
  };
}

function planetLayer(frame: ReturnType<FrameGraph['add']>): Layer {
  const geo = new SphereGeometry(6.371e6, 64, 32);
  const mat = new MeshLambertMaterial({ color: 0x4f7fbf });
  return {
    id: 'planet',
    label: 'Planet',
    provenance: 'procedural',
    frame,
    object: new Mesh(geo, mat),
    timeRange: [9.2e9, Infinity],
    scaleRange: [0, 1e13],
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}

function probeLayer(frame: ReturnType<FrameGraph['add']>): Layer {
  const g = new Group();
  const cubeGeo = new BoxGeometry(1, 1, 1);
  const cubeMat = new MeshNormalMaterial();
  g.add(new Mesh(cubeGeo, cubeMat));
  const edgeGeo = new EdgesGeometry(new BoxGeometry(0.1, 0.1, 0.1));
  const edgeMat = new LineBasicMaterial({ color: 0xffffff });
  const small = new LineSegments(edgeGeo, edgeMat);
  small.position.set(0.8, 0, 0);
  g.add(small);
  const grid = new GridHelper(10, 100, 0x6688aa, 0x223344);
  grid.position.y = -0.5;
  g.add(grid);
  return {
    id: 'probe',
    label: '1 m probe + 10 cm grid',
    provenance: 'artistic',
    frame,
    object: g,
    timeRange: [0, Infinity],
    scaleRange: [0, 1e4],
    dispose: () => {
      cubeGeo.dispose();
      cubeMat.dispose();
      edgeGeo.dispose();
      edgeMat.dispose();
    },
  };
}

export const PRECISION_LAB_PRESETS: readonly ViewPreset[] = [
  { id: 'cosmic', label: 'Cosmic (Gpc)', frame: 'universe', distance: 3e26, pitch: 0.4 },
  {
    id: 'overview',
    label: 'Overview',
    frame: 'universe',
    distance: 1.25e26,
    yaw: 0.9,
    pitch: 0.28,
  },
  { id: 'galaxy', label: 'Galaxy (kpc)', frame: 'galaxy', distance: 1.4e21, pitch: 0.7 },
  { id: 'system', label: 'Star system (AU)', frame: 'star-system', distance: 3.5 * AU, pitch: 0.5 },
  { id: 'planet', label: 'Planet (km)', frame: 'planet', distance: 2.5e7, pitch: 0.2 },
  { id: 'probe', label: 'Probe (1 m)', frame: 'probe', distance: 3, pitch: 0.35 },
];

/** Builds a fresh scene. The engine that receives it owns and disposes it. */
export function buildPrecisionLab(initialPreset = 'probe'): SceneDefinition {
  const graph = new FrameGraph({ id: 'universe', label: 'Universe' });

  const comoving = graph.add({
    id: 'comoving',
    label: 'Comoving grid',
    evaluate: (ctx, t) => {
      t.scale = ctx.scaleFactor * MEGAPARSEC;
    },
  });

  const galaxyTilt = Mat3d.fromAxisAngle(1, 0.2, 0.4, 0.5);
  const galaxy = graph.add({
    id: 'galaxy',
    label: 'Galaxy',
    evaluate: (ctx, t) => {
      t.rotation.copy(galaxyTilt);
      t.translation.copy(GALAXY_COMOVING_MPC).scale(ctx.scaleFactor * MEGAPARSEC);
    },
  });

  const system = graph.add(
    {
      id: 'star-system',
      label: 'Star system',
      toParent: new Similarity(
        Mat3d.identity(),
        1,
        new Vec3d(8 * KILOPARSEC, 0, 0.02 * KILOPARSEC),
      ),
    },
    galaxy,
  );

  const planet = graph.add(
    {
      id: 'planet',
      label: 'Planet',
      // circular 1-year orbit, a deterministic function of time since J2000
      // (sinceEpochS keeps sub-second precision at the present epoch)
      evaluate: (ctx, t) => {
        const a = (2 * Math.PI * ctx.time.sinceEpochS) / JULIAN_YEAR;
        t.translation.set(Math.cos(a) * AU, 0, -Math.sin(a) * AU);
      },
    },
    system,
  );

  const probe = graph.add(
    {
      id: 'probe',
      label: 'Probe (1 m)',
      toParent: new Similarity(Mat3d.identity(), 1, new Vec3d(2e7, 0, 0)),
    },
    planet,
  );

  return {
    graph,
    layers: [
      cosmicWebLayer(comoving),
      galaxyLayer(galaxy),
      starSystemLayer(system),
      planetLayer(planet),
      probeLayer(probe),
    ],
    presets: PRECISION_LAB_PRESETS,
    initialPreset,
    precisionProbe: { frame: 'probe', point: new Vec3d(0.5, 0.5, 0.5) },
  };
}
