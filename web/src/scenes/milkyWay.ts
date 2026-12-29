/**
 * Default scene: the Sun inside a procedural Milky-Way-like galaxy, the Local
 * Group around it and the (test-pattern) cosmic web far behind, plus the Phase 4
 * navigation targets (a small, rounded sample of real objects). Since Phase 5
 * the early universe (fog, growing web) is here too, and everything has a birth.
 *
 *   universe (root, metres)
 *   ├─ comoving       scale = a(t) · Mpc → cosmic web (Zel'dovich model)
 *   ├─ lg             Local Group (galaxy axes) — M31, M33 (stand-ins)
 *   │  └─ galaxy      procedural star field (replaced by catalogues in Phase 8)
 *   │     ├─ sun      8.2 kpc from the centre: limb-darkened surface + star point
 *   │     │  └─ planets (moving with the date) └─ their large moons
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
import { FrameGraph } from '@/frames/FrameGraph';
import type { Layer } from '@/layers/Layer';
import type { SceneDefinition, ViewPreset } from '@/engine/Engine';
import { SUN_ABS_MAG } from '@/physics/stars';
import { SUN_POSITION } from './galaxy/proceduralGalaxy';
import { referenceCosmology } from '@/core/cosmology';
import { birthFade, bornYears } from '@/content/lifetimes';
import { cosmicWebLayer } from './cosmos/web';
import { fogLayer } from './cosmos/fog';
import { clusterLayer, galaxyLayer, starLayer, type Lifetime } from './bodies';
import { SAMPLE_TARGETS, SUN_RADIUS } from './sampleTargets';
import { SOLAR_BODIES } from '@/solar/bodiesData';
import { SOLAR_TARGETS } from '@/solar/targets';
import { bodyOffset, planetLayer } from '@/solar/planetLayer';
import { orbitLayer } from '@/solar/orbitLayer';
import { catalogueScene } from '@/catalog/scene';
import { orbiting, PATTERN_RATE, turned } from '@/galaxy/motion';
import { motionLayer } from '@/galaxy/motionLayer';

/** Stars in the procedural galaxy at the high quality tier. */
export const GALAXY_STAR_COUNT = 300_000;
const SUN_TEMPERATURE = 5772;
/** Orientation of the galaxy (and Local Group) in the universe frame. */
const GALAXY_TILT = Mat3d.fromAxisAngle(1, 0, 0.3, 0.35);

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
    distance: 40 * KILOPARSEC,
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
  { id: 'cosmic', label: 'Cosmic web', frame: 'universe', distance: 2.8e25, yaw: 0.6, pitch: 0.3 },
];

const sunToday = new Vec3d(...SUN_POSITION);
const SUN_ORBIT = Math.hypot(sunToday.x, sunToday.z);
/** Built-in objects close enough to share the Sun's orbit. */
const NEIGHBOURS = ['sun', 'proxima', 'sirius', 'betelgeuse', 'm45', 'm42'];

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
  const age = referenceCosmology.ageYears;
  const life = (id: string, assembles = false): Lifetime => {
    const born = bornYears(id, age);
    return { born, fade: birthFade(born, age), assembles };
  };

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
    // the Sun and its neighbours travel round the galaxy
    const path = NEIGHBOURS.includes(t.id) ? orbiting(pos, SUN_ORBIT, age) : null;
    const frame = graph.add(
      {
        id: t.frame,
        label: t.label,
        toParent: new Similarity(rot, 1, pos),
        influenceRadius: t.influenceRadius,
        ...(path ? { evaluate: path.evaluate } : {}),
      },
      t.parent,
    );
    path?.attach(frame);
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
          bornYears: life(t.id).born,
          birthFade: life(t.id).fade,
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
          life: life(t.id),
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
          life(t.id, true),
        ),
      );
    }
  }

  const galaxy = graph.get('galaxy');
  layers.unshift(
    fogLayer(graph.root),
    cosmicWebLayer(comoving, galaxy, bornYears('milky-way', age)),
    galaxyLayer(
      galaxy,
      { id: 'galaxy-stars', label: 'Galaxy stars (procedural)' },
      { count: GALAXY_STAR_COUNT, clearCentre: SUN_POSITION, clearRadius: 200 * PARSEC },
      life('milky-way', true),
      (years) => turned(PATTERN_RATE, years - age),
    ),
  );
  // where the Sun is today, for things that must not travel with it
  graph.add({ id: 'sun-today', toParent: new Similarity(Mat3d.identity(), 1, sunToday) }, galaxy);
  const motion = { visible: false };
  layers.push(motionLayer(galaxy, sunToday, bornYears('sun', age), age, motion));
  layers.push(
    starLayer(graph.get('sun'), {
      id: 'sun',
      label: 'Sun (G2V)',
      provenance: 'modeled',
      radius: SUN_RADIUS,
      temperature: SUN_TEMPERATURE,
      absMag: SUN_ABS_MAG,
      bornYears: life('sun').born,
      birthFade: life('sun').fade,
      exposureFrame: galaxy,
    }),
  );

  // the Solar System: frames that move with the date, parents first
  for (const body of SOLAR_BODIES) {
    const parent = graph.get(body.parent ?? 'sun');
    const frame = graph.add(
      {
        id: body.id,
        label: body.name,
        influenceRadius: body.influence,
        evaluate: (ctx, t) => {
          bodyOffset(body, ctx.time.sinceEpochS / 86400, t.translation);
        },
      },
      parent,
    );
    const born = bornYears(body.id, age);
    layers.push(orbitLayer(parent, frame, body, born), planetLayer(frame, body, born));
  }

  return {
    graph,
    layers,
    motion,
    catalogue: catalogueScene(graph, GALAXY_TILT),
    presets: MILKY_WAY_PRESETS,
    initialPreset,
    targets: [...SAMPLE_TARGETS, ...SOLAR_TARGETS],
  };
}
