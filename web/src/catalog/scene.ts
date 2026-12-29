/**
 * The catalogues in 3D: every placed star as a point, deep-sky objects as faint
 * dots, and a frame and simple shape for any object the camera goes to.
 */

import { BufferGeometry, Float32BufferAttribute, Points } from 'three';
import { Mat3d, Similarity, Vec3d } from '@/core/math64';
import { referenceCosmology } from '@/core/cosmology';
import { createRng, gaussian } from '@/core/random';
import { KILOPARSEC, MEGAPARSEC, PARSEC } from '@/core/units';
import { registerBirth } from '@/content/lifetimes';
import type { FrameGraph } from '@/frames/FrameGraph';
import type { Layer } from '@/layers/Layer';
import type { NavTarget } from '@/nav/types';
import { blackbodyColorFast } from '@/physics/stars';
import { createStarMaterial } from '@/render/StarMaterial';
import { createSpriteMaterial } from '@/render/SpriteMaterial';
import {
  clusterLayer,
  galaxyLayer,
  smoothstep,
  spritePoints,
  starLayer,
  type Lifetime,
} from '@/scenes/bodies';
import { SUN_POSITION } from '@/scenes/galaxy/proceduralGalaxy';
import { SUN_RADIUS } from '@/scenes/sampleTargets';
import { orbiting, setBase } from '@/galaxy/motion';
import { getCatalogue, loadCatalogue, type StarData } from './catalogue';
import { temperatureFromColour } from './convert';
import type { CatalogEntry } from './types';

export const CATALOGUE_FRAME = 'cat-';

export interface CatalogueScene {
  load(): Promise<{ layers: Layer[]; placedIds: string[] }>;
  materialize(id: string): { target: NavTarget; layers: Layer[] } | null;
}

/** Objects whose frames the scene already has; they move to the catalogue position. */
const BUILT_IN_STARS = ['sirius', 'proxima', 'betelgeuse'];

/** Real stellar positions are only today's: years before present they are shown from. */
const STARS_FROM_YEARS = 5e6;
/**
 * Real stars are one point each, so they use a near-naked-eye exposure; the
 * procedural galaxy, where a point stands for many stars, is set far brighter.
 */
const REAL_STAR_LIMIT = 7;

const BIRTH_YEARS = { star: 1e8, nebula: 1e7, cluster: 1e8, galaxy: 1.25e10 } as const;

const hashSeed = (s: string) =>
  [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7);

/** Radius in metres: from luminosity and temperature for stars, else from apparent size. */
export function objectRadius(e: CatalogEntry): number {
  if (e.kind === 'star') {
    const t = temperatureFromColour(e.ci ?? 0.65);
    const luminosity = Math.pow(10, 0.4 * (4.83 - (e.absMag ?? 4.83)));
    const radius = Math.sqrt(luminosity) * Math.pow(5772 / t, 2);
    return Math.min(1500, Math.max(0.1, radius)) * SUN_RADIUS;
  }
  if (e.size !== undefined && e.dist !== undefined) {
    return e.dist * PARSEC * Math.tan((e.size / 2 / 60) * (Math.PI / 180));
  }
  return e.kind === 'galaxy' ? 10 * KILOPARSEC : e.kind === 'cluster' ? 4 * PARSEC : 2 * PARSEC;
}

function starField(graph: FrameGraph, data: StarData, born: number): Layer {
  const colors = new Float32Array(data.count * 3);
  for (let i = 0; i < data.count; i++) {
    blackbodyColorFast(temperatureFromColour(data.colourIndex[i]!), colors, i * 3);
  }
  const positions = Float32Array.from(data.positions, (v) => v * PARSEC);
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geo.setAttribute('absMag', new Float32BufferAttribute(data.absMag, 1));
  const mat = createStarMaterial({ magLimit: REAL_STAR_LIMIT, maxSize: 9 });
  const points = new Points(geo, mat);
  points.frustumCulled = false;
  const sun = graph.get('sun');
  return {
    id: 'catalogue-stars',
    label: 'Stars (HYG catalogue)',
    provenance: 'observed',
    frame: sun,
    object: points,
    timeRange: [born, Infinity],
    scaleRange: [0, Infinity],
    // the default time fade is a tenth of cosmic time: longer than these have existed
    fade: { time: 0 },
    update: (ctx, v) => {
      // from far outside, these would pile into one bright knot on the Sun
      const far = smoothstep(1.5 * KILOPARSEC, 6 * KILOPARSEC, ctx.distanceToFrame(sun));
      mat.uniforms.uPixelRatio!.value = ctx.pixelRatio;
      mat.uniforms.uOpacity!.value = v * (1 - far);
      points.visible = far < 1;
    },
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}

/** Where every placed deep-sky object is, as a faint dot. */
function deepSkyDots(graph: FrameGraph, entries: readonly CatalogEntry[], born: number): Layer {
  const placed = entries.filter((e) => e.kind !== 'star' && e.pos);
  const positions = new Float32Array(placed.length * 3);
  placed.forEach((e, i) => e.pos!.forEach((v, k) => (positions[i * 3 + k] = v * PARSEC)));
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geo.setAttribute(
    'color',
    new Float32BufferAttribute(
      placed.flatMap((e) =>
        e.kind === 'galaxy'
          ? [0.55, 0.65, 1]
          : e.kind === 'nebula'
            ? [1, 0.45, 0.55]
            : [1, 0.85, 0.6],
      ),
      3,
    ),
  );
  geo.setAttribute(
    'radius',
    new Float32BufferAttribute(
      placed.map((e) => Math.min(objectRadius(e), 0.02 * e.dist! * PARSEC)),
      1,
    ),
  );
  const mat = createSpriteMaterial();
  const points = new Points(geo, mat);
  points.frustumCulled = false;
  return {
    id: 'catalogue-deep-sky',
    label: 'Deep-sky objects (OpenNGC)',
    provenance: 'observed',
    frame: graph.get('sun-today'),
    object: points,
    timeRange: [born, Infinity],
    scaleRange: [0, Infinity],
    // the default time fade is a tenth of cosmic time: longer than these have existed
    fade: { time: 0 },
    update: (ctx, v) => {
      mat.uniforms.uHalfHeight!.value = ((globalThis.innerHeight || 800) * ctx.pixelRatio) / 2;
      mat.uniforms.uSize!.value = 1;
      mat.uniforms.uIntensity!.value = 0.25 * v;
    },
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}

const NEBULA_COLOURS: Array<[RegExp, [number, number, number]]> = [
  [/reflection/i, [0.45, 0.6, 1]],
  [/planetary/i, [0.4, 0.95, 0.85]],
  [/supernova/i, [1, 0.6, 0.45]],
  [/./, [1, 0.42, 0.55]],
];

/** A soft cloud of sprites; planetary nebulae and remnants are hollow shells. */
function nebulaLayer(layerId: string, e: CatalogEntry, graph: FrameGraph, born: number): Layer {
  const r = createRng(hashSeed(e.id));
  const radius = objectRadius(e);
  const colour = NEBULA_COLOURS.find(([re]) => re.test(e.type))![1];
  const shell = /planetary|supernova/i.test(e.type);
  const n = 90;
  const positions = new Float32Array(n * 3);
  const colors = new Float32Array(n * 3);
  const sizes = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const p = [gaussian(r), gaussian(r), gaussian(r)];
    const length = Math.hypot(...p) || 1;
    const at = shell ? (radius * (0.75 + 0.2 * r())) / length : radius * 0.4;
    for (let k = 0; k < 3; k++) {
      positions[i * 3 + k] = p[k]! * at;
      colors[i * 3 + k] = colour[k]! * (0.7 + 0.3 * r());
    }
    sizes[i] = radius * (shell ? 0.22 : 0.3 + 0.35 * r());
  }
  const points = spritePoints({ positions, colors, radius: sizes });
  const mat = points.material as ReturnType<typeof createSpriteMaterial>;
  return {
    id: layerId,
    label: `${e.name} (generated shape)`,
    provenance: 'procedural',
    frame: graph.get(CATALOGUE_FRAME + e.id),
    object: points,
    timeRange: [born, Infinity],
    scaleRange: [0, Infinity],
    // the default time fade is a tenth of cosmic time: longer than these have existed
    fade: { time: 0 },
    update: (ctx, v) => {
      mat.uniforms.uHalfHeight!.value = ((globalThis.innerHeight || 800) * ctx.pixelRatio) / 2;
      mat.uniforms.uSize!.value = 1;
      mat.uniforms.uIntensity!.value = 0.07 * v;
    },
    dispose: () => {
      points.geometry.dispose();
      mat.dispose();
    },
  };
}

export function catalogueScene(graph: FrameGraph, galaxyTilt: Mat3d): CatalogueScene {
  let field: Layer | null = null;
  let stars: StarData | null = null;
  const ageNow = () => referenceCosmology.ageYears;

  const fromSun = (e: CatalogEntry) => new Vec3d(...e.pos!).scale(PARSEC);
  const inGalaxy = (e: CatalogEntry) => fromSun(e).add(new Vec3d(...SUN_POSITION));

  /** Remove a star's point, so a disc drawn in its own frame is the only image of it. */
  const hidePoint = (e: CatalogEntry) => {
    if (e.star === undefined || !field) return;
    const attribute = (field.object as Points).geometry.getAttribute('absMag');
    attribute.setX(e.star, 99);
    attribute.needsUpdate = true;
  };

  return {
    async load() {
      const loaded = await loadCatalogue();
      stars = loaded.stars;
      const age = ageNow();
      field = starField(graph, stars, age - STARS_FROM_YEARS);
      for (const id of BUILT_IN_STARS) {
        const e = loaded.catalogue.byId.get(id);
        if (!e?.pos || !graph.has(id)) continue;
        setBase(graph.get(id), inGalaxy(e));
        hidePoint(e);
      }
      return {
        layers: [field, deepSkyDots(graph, loaded.catalogue.entries, age - BIRTH_YEARS.star)],
        placedIds: loaded.catalogue.entries.filter((e) => e.pos).map((e) => e.id),
      };
    },

    materialize(id) {
      const e = getCatalogue()?.byId.get(id);
      const frameId = CATALOGUE_FRAME + id;
      if (!e?.pos || graph.has(frameId)) return null;
      const distance = e.dist! * PARSEC;
      const parent =
        distance < 50 * KILOPARSEC ? 'galaxy' : distance < 3 * MEGAPARSEC ? 'lg' : 'universe';
      const local = inGalaxy(e);
      const radius = objectRadius(e);
      const star = e.kind === 'star';
      const influenceRadius = star ? 0.4 * PARSEC : Math.max(radius * 8, 10 * PARSEC);
      // things within a couple of kiloparsecs travel with the Sun
      const path =
        parent === 'galaxy' && distance < 2 * KILOPARSEC
          ? orbiting(local, Math.hypot(SUN_POSITION[0], SUN_POSITION[2]), ageNow())
          : null;
      const frame = graph.add(
        {
          ...(path ? { evaluate: path.evaluate } : {}),
          id: frameId,
          label: e.name,
          toParent: new Similarity(
            Mat3d.identity(),
            1,
            // positions are in galaxy axes; the universe frame is rotated against them
            parent === 'universe' ? galaxyTilt.applyTo(local) : local,
          ),
          influenceRadius,
        },
        parent,
      );
      path?.attach(frame);
      const globular = e.type.startsWith('Globular');
      const before = globular ? 1.2e10 : BIRTH_YEARS[e.kind];
      registerBirth(id, before);
      const born = ageNow() - before;
      const life: Lifetime = { born, fade: 0 };
      const exposureFrame = graph.get('galaxy');
      const layerId = `catalogue-${id}`;
      const layers: Layer[] = [];
      if (star) {
        hidePoint(e);
        layers.push(
          starLayer(frame, {
            id: layerId,
            label: e.name,
            provenance: 'modeled',
            radius,
            temperature: temperatureFromColour(e.ci ?? 0.65),
            absMag: e.absMag ?? 5,
            bornYears: born,
            birthFade: life.fade,
            exposureFrame,
          }),
        );
      } else if (e.kind === 'cluster') {
        layers.push(
          clusterLayer(frame, {
            id: layerId,
            label: `${e.name} (generated shape)`,
            count: globular ? 2500 : 180,
            seed: hashSeed(id),
            radius: globular ? radius * 0.35 : radius * 0.6,
            exposureFrame,
            life,
            old: globular,
          }),
        );
      } else if (e.kind === 'nebula') {
        layers.push(nebulaLayer(layerId, e, graph, born));
      } else {
        const r = createRng(hashSeed(id));
        const elliptical = /· E/.test(e.type);
        const layer = galaxyLayer(
          frame,
          { id: layerId, label: `${e.name} (generated shape)` },
          {
            count: 12_000,
            seed: hashSeed(id),
            scale: radius / (16 * KILOPARSEC),
            arms: 2,
            bulgeFraction: elliptical ? 0.95 : 0.15,
          },
          life,
        );
        // orientation is not modelled: a tilt fixed per object
        layer.object.quaternion.setFromAxisAngle(
          layer.object.up.set(r() - 0.5, r() - 0.5, r() - 0.5).normalize(),
          r() * Math.PI,
        );
        layers.push(layer);
      }
      return {
        target: {
          id,
          label: e.name,
          frame: frameId,
          radius,
          solid: star,
          ...(star ? { viewDistance: 12 * radius } : {}),
          markerRange: [0, Math.max(distance * 3, radius * 400)],
        },
        layers,
      };
    },
  };
}
