/**
 * Default scene: the Sun inside a procedural Milky-Way-like galaxy, the Local
 * Group around it and the (test-pattern) cosmic web far behind, plus the Phase 4
 * navigation targets (a small, rounded sample of real objects).
 *
 *   universe (root, metres)
 *   ├─ comoving       scale = a(t) · Mpc → cosmic web (procedural test pattern)
 *   ├─ lg             Local Group (galaxy axes) — M31, M33 (stand-ins)
 *   │  └─ galaxy      procedural star field (replaced by catalogues in Phase 8)
 *   │     ├─ sun      8.2 kpc from the centre: limb-darkened surface + star point
 *   │     ├─ stars    Proxima, Sirius, Betelgeuse; clusters M45, M42
 *   │     └─ lmc      Large Magellanic Cloud (stand-in)
 *   ├─ virgo          Virgo Cluster (marker only)
 *   └─ laniakea       Laniakea Supercluster (marker only)
 *
 * Provenance: everything here is procedural, modeled or a labelled sample; real
 * data arrives in Phase 8.
 */

import { Mat3d, Similarity, Vec3d } from '@/core/math64';
import { AU, KILOPARSEC, MEGAPARSEC, PARSEC } from '@/core/units';
import { FrameGraph, type Frame } from '@/frames/FrameGraph';
import type { Layer } from '@/layers/Layer';
import type { SceneDefinition, ViewPreset } from '@/engine/Engine';
import { SUN_ABS_MAG } from '@/physics/stars';
import { SUN_POSITION } from './galaxy/proceduralGalaxy';
import { cosmicWebLayer } from './precisionLab';
import { clusterLayer, galaxyLayer, smoothstep, starLayer } from './bodies';
import { SAMPLE_TARGETS, SUN_RADIUS } from './sampleTargets';

/** Stars in the procedural galaxy at the high quality tier. */
export const GALAXY_STAR_COUNT = 300_000;
const SUN_TEMPERATURE = 5772;
/** Orientation of the galaxy (and Local Group) in the universe frame. */
const GALAXY_TILT = Mat3d.fromAxisAngle(1, 0, 0.3, 0.35);

/**
 * The cosmic-web test pattern, seen from the galaxy. Its own visibility can't
 * hide it from inside (the camera is always inside its bounding sphere), so it
 * fades with the camera's distance from the galaxy: invisible from within the
 * galaxy (distant galaxies are far below naked-eye limits), full beyond ~20 Mpc.
 * HDR brightness is reduced so dense overlaps don't bloom into haze.
 */
function distantWebLayer(comoving: Frame, galaxy: Frame): Layer {
  const base = cosmicWebLayer(comoving);
  const lo = Math.log10(0.5 * MEGAPARSEC);
  const hi = Math.log10(20 * MEGAPARSEC);
  return {
    ...base,
    update: (ctx, v) => {
      const d = Math.log10(Math.max(ctx.distanceToFrame(galaxy), 1));
      base.update?.(ctx, v * 0.35 * smoothstep(lo, hi, d));
    },
  };
}

export const MILKY_WAY_PRESETS: readonly ViewPreset[] = [
  { id: 'sun', label: 'The Sun', frame: 'sun', distance: 12 * SUN_RADIUS, yaw: 0.4, pitch: 0.15 },
  {
    id: 'solar',
    label: 'Solar neighbourhood',
    frame: 'sun',
    distance: 40 * AU,
    yaw: 0.9,
    pitch: 0.2,
  },
  {
    id: 'local',
    label: 'Local stars (~600 pc)',
    frame: 'sun',
    distance: 600 * PARSEC,
    yaw: 2.6,
    pitch: 0.12,
  },
  {
    id: 'galaxy',
    label: 'Galaxy',
    frame: 'galaxy',
    distance: 48 * KILOPARSEC,
    yaw: 0.5,
    pitch: 0.75,
  },
  {
    id: 'local-group',
    label: 'Local Group',
    frame: 'lg',
    distance: 2.4 * MEGAPARSEC,
    yaw: 0.3,
    pitch: 0.5,
  },
  { id: 'cosmic', label: 'Cosmic web', frame: 'universe', distance: 2.5e26, yaw: 0.6, pitch: 0.3 },
];

export function buildMilkyWayScene(initialPreset = 'galaxy'): SceneDefinition {
  const graph = new FrameGraph({ id: 'universe', label: 'Universe' });
  const comoving = graph.add({
    id: 'comoving',
    label: 'Comoving grid',
    evaluate: (ctx, t) => {
      t.scale = ctx.scaleFactor * MEGAPARSEC;
    },
  });
  // Local Group at the root origin, sharing the galaxy's axes (a node of the
  // test-pattern web would be nicer; Phase 6)
  graph.add({
    id: 'lg',
    label: 'Local Group',
    toParent: new Similarity(GALAXY_TILT.clone(), 1, new Vec3d()),
    influenceRadius: 3 * MEGAPARSEC,
  });
  const layers: Layer[] = [];

  // parents before children
  const rank = { universe: 0, lg: 1, galaxy: 2 } as const;
  const ordered = [...SAMPLE_TARGETS].sort((a, b) => rank[a.parent] - rank[b.parent]);
  for (const t of ordered) {
    const b = t.body;
    const rot =
      b?.kind === 'galaxy'
        ? Mat3d.fromAxisAngle(b.tilt[0], b.tilt[1], b.tilt[2], b.tilt[3])
        : Mat3d.identity();
    // positions are in galaxy axes; the universe frame is rotated against them
    const pos = t.parent === 'universe' ? GALAXY_TILT.applyTo(t.position) : t.position;
    const frame = graph.add(
      {
        id: t.frame,
        label: t.label,
        toParent: new Similarity(rot, 1, pos),
        influenceRadius: t.influenceRadius,
      },
      t.parent,
    );
    if (!b) continue;
    if (b.kind === 'star') {
      layers.push(
        starLayer(frame, {
          id: t.id,
          label: `${t.label} (sample position)`,
          provenance: 'modeled',
          radius: t.radius,
          temperature: b.temperature,
          absMag: b.absMag,
          bornYears: 1e9,
          exposureFrame: graph.get('galaxy'),
        }),
      );
    } else if (b.kind === 'cluster') {
      layers.push(
        clusterLayer(frame, {
          id: t.id,
          label: `${t.label} (procedural)`,
          count: b.count,
          seed: b.seed,
          radius: t.radius,
          exposureFrame: graph.get('galaxy'),
        }),
      );
    } else {
      layers.push(
        galaxyLayer(
          frame,
          { id: t.id, label: `${t.label} (procedural stand-in)` },
          {
            count: b.count,
            seed: b.seed,
            scale: b.scale,
            arms: b.arms,
            bulgeFraction: b.bulgeFraction,
          },
        ),
      );
    }
  }

  const galaxy = graph.get('galaxy');
  layers.unshift(
    distantWebLayer(comoving, galaxy),
    galaxyLayer(
      galaxy,
      { id: 'galaxy-stars', label: 'Galaxy stars (procedural)' },
      { count: GALAXY_STAR_COUNT, clearCentre: SUN_POSITION, clearRadius: 3 * PARSEC },
    ),
  );
  layers.push(
    starLayer(graph.get('sun'), {
      id: 'sun',
      label: 'Sun (G2V)',
      provenance: 'modeled',
      radius: SUN_RADIUS,
      temperature: SUN_TEMPERATURE,
      absMag: SUN_ABS_MAG,
      exposureFrame: galaxy,
    }),
  );

  return {
    graph,
    layers,
    presets: MILKY_WAY_PRESETS,
    initialPreset,
    targets: SAMPLE_TARGETS,
  };
}
