/**
 * What makes the motion visible: the Sun's orbit, the path just behind it,
 * and tracer stars whose tails show inner orbits running ahead of outer ones.
 */

import {
  BufferAttribute,
  BufferGeometry,
  Group,
  Line,
  LineBasicMaterial,
  LineSegments,
  Points,
  PointsMaterial,
} from 'three';
import { Vec3d } from '@/core/math64';
import { createRng } from '@/core/random';
import { JULIAN_YEAR, KILOPARSEC } from '@/core/units';
import type { Frame } from '@/frames/FrameGraph';
import type { Layer } from '@/layers/Layer';
import { angularRate, orbitYears, rotateInPlane } from './motion';

const TRACERS = 48;
const TRAIL_STEPS = 16;
/** Tail length of a tracer, years. */
const TRAIL_YEARS = 40e6;
const ORBIT_STEPS = 256;

/** Shared with the engine: the layer is drawn only while someone is watching. */
export interface MotionSwitch {
  visible: boolean;
}

export function motionLayer(
  frame: Frame,
  sunToday: Vec3d,
  sunBorn: number,
  presentYears: number,
  show: MotionSwitch,
): Layer {
  const sunRadius = Math.hypot(sunToday.x, sunToday.z);
  const r = createRng(2026);
  const tracers = Array.from({ length: TRACERS }, (_, i) => {
    const radius = (2 + (12 * i) / TRACERS) * KILOPARSEC;
    const at = r() * 2 * Math.PI;
    return {
      rate: angularRate(radius),
      today: new Vec3d(radius * Math.cos(at), 0, radius * Math.sin(at)),
    };
  });

  const buffer = (vertices: number) => {
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array(vertices * 3), 3));
    return geo;
  };
  const line = (color: number, opacity: number) =>
    new LineBasicMaterial({ color, opacity, transparent: true, depthTest: false });
  const dot = (color: number, size: number) =>
    new PointsMaterial({ color, size, sizeAttenuation: false, depthTest: false });

  const orbitGeo = buffer(ORBIT_STEPS + 1);
  const pathGeo = buffer(ORBIT_STEPS + 1);
  const tailGeo = buffer(TRACERS * TRAIL_STEPS * 2);
  const headGeo = buffer(TRACERS);
  const sunGeo = buffer(1);
  const materials = {
    orbit: line(0xffc36b, 0.2),
    path: line(0xffe6b0, 1),
    tail: line(0x8fd8ff, 0.55),
    head: dot(0x8fd8ff, 3),
    sun: dot(0xffd27a, 11),
  };
  const group = new Group();
  const parts = [
    new Line(orbitGeo, materials.orbit),
    new LineSegments(tailGeo, materials.tail),
    new Points(headGeo, materials.head),
    new Line(pathGeo, materials.path),
    new Points(sunGeo, materials.sun),
  ];
  for (const p of parts) {
    p.frustumCulled = false;
    p.renderOrder = 10;
    group.add(p);
  }

  const v = new Vec3d();
  const write = (geo: BufferGeometry, i: number, p: Vec3d) =>
    geo.getAttribute('position').setXYZ(i, p.x, p.y, p.z);
  for (let i = 0; i <= ORBIT_STEPS; i++) {
    write(orbitGeo, i, rotateInPlane(sunToday, (i / ORBIT_STEPS) * 2 * Math.PI, v));
  }

  const lap = orbitYears(sunRadius);
  const sunRate = angularRate(sunRadius);
  return {
    id: 'galaxy-motion',
    label: 'Orbits in the Milky Way (modelled)',
    provenance: 'modeled',
    frame,
    object: group,
    timeRange: [sunBorn, Infinity],
    scaleRange: [0, Infinity],
    fade: { time: 0 },
    update: (ctx, visibility) => {
      group.visible = show.visible && visibility > 0;
      if (!group.visible) return;
      const years = ctx.timeYears - presentYears;
      const angle = (rate: number, y: number) => rate * y * JULIAN_YEAR;
      write(sunGeo, 0, rotateInPlane(sunToday, angle(sunRate, years), v));
      // a third of a lap behind the Sun, so it reads apart from the whole orbit
      const span = Math.min(lap / 3, ctx.timeYears - sunBorn);
      for (let i = 0; i <= ORBIT_STEPS; i++) {
        const y = years - (span * i) / ORBIT_STEPS;
        write(pathGeo, i, rotateInPlane(sunToday, angle(sunRate, y), v));
      }
      tracers.forEach((t, n) => {
        write(headGeo, n, rotateInPlane(t.today, angle(t.rate, years), v));
        for (let k = 0; k < TRAIL_STEPS; k++) {
          for (let end = 0; end < 2; end++) {
            const y = years - (TRAIL_YEARS * (k + end)) / TRAIL_STEPS;
            write(
              tailGeo,
              (n * TRAIL_STEPS + k) * 2 + end,
              rotateInPlane(t.today, angle(t.rate, y), v),
            );
          }
        }
      });
      for (const geo of [sunGeo, pathGeo, headGeo, tailGeo]) {
        geo.getAttribute('position').needsUpdate = true;
      }
    },
    dispose: () => {
      for (const p of parts) p.geometry.dispose();
      for (const m of Object.values(materials)) m.dispose();
    },
  };
}
