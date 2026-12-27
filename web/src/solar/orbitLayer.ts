/**
 * The path of a planet (around the Sun) or a moon (around its planet), drawn
 * from the parent's frame and faded out close to the body itself.
 */

import { BufferGeometry, Float32BufferAttribute, LineBasicMaterial, LineLoop } from 'three';
import { Vec3d } from '@/core/math64';
import type { Frame } from '@/frames/FrameGraph';
import type { Layer } from '@/layers/Layer';
import type { SolarBody } from './bodiesData';
import {
  ECLIPTIC_TO_GALAXY,
  moonOffset,
  orbitPoints,
  type MoonId,
  type PlanetId,
  SATELLITES,
} from './ephemeris';

const SEGMENTS = 720;

export function orbitLayer(
  parent: Frame,
  bodyFrame: Frame,
  body: SolarBody,
  bornYears: number,
): Layer {
  const geo = new BufferGeometry();
  const positions = new Float32Array(SEGMENTS * 3);
  geo.setAttribute('position', new Float32BufferAttribute(positions, 3));
  const mat = new LineBasicMaterial({
    color: body.tint,
    transparent: true,
    depthWrite: false,
  });
  const line = new LineLoop(geo, mat);
  line.frustumCulled = false;
  const period =
    body.id === 'moon'
      ? 27.32
      : (SATELLITES as Record<string, { period: number }>)[body.id]?.period;
  let madeAt = Infinity;

  const make = (d: number) => {
    madeAt = d;
    const points = body.parent
      ? Array.from({ length: SEGMENTS }, (_, k) =>
          moonOffset(body.id as MoonId, d + ((period ?? 1) * k) / SEGMENTS, new Vec3d()),
        )
      : orbitPoints(body.id as PlanetId, d, SEGMENTS);
    const attr = geo.getAttribute('position');
    points.forEach((p, k) => {
      const g = ECLIPTIC_TO_GALAXY.applyTo(p, p);
      attr.setXYZ(k, g.x, g.y, g.z);
    });
    attr.needsUpdate = true;
  };

  return {
    id: `${body.id}-orbit`,
    label: `${body.name} orbit`,
    provenance: 'modeled',
    frame: parent,
    object: line,
    timeRange: [bornYears, Infinity],
    scaleRange: [body.orbit * 0.02, body.orbit * 60],
    update: (ctx, v) => {
      const d = ctx.time.sinceEpochS / 86400;
      // planet orbits change over centuries; the Moon's path shifts each month
      if (Math.abs(d - madeAt) > (body.parent ? 2 : 3650)) make(d);
      // a line this large is not exact enough to draw right beside its own world
      const near = ctx.distanceToFrame(bodyFrame) / body.orbit;
      mat.opacity = 0.32 * v * Math.min(1, Math.max(0, (near - 0.02) / 0.18));
      line.visible = mat.opacity > 0.01;
    },
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}
