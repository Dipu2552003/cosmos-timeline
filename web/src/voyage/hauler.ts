/** "Atlas": a heavy industrial hauler with two outrigger drive pods. */

import {
  BoxGeometry,
  Color,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Shape,
  SphereGeometry,
  TorusGeometry,
} from 'three';
import { createRng } from '@/core/random';
import { add, lamp, painted, plain, tube, type Nozzle, type ShipModel } from './parts';
import { plating } from './surface';

export function buildHauler(): ShipModel {
  const group = new Group();
  const p = plating(41);
  // extruded faces carry UVs in metres, so their sheet is scaled down
  const sheet = plating(12);
  for (const t of [sheet.map, sheet.bump, sheet.roughness, sheet.lights]) t.repeat.set(0.16, 0.16);
  const hull = painted(sheet, 0x9a9ea6, 0.6, true);
  const deck = painted(sheet, 0x555b66, 0.65, true);
  const shell = painted(p, 0x9a9ea6, 0.6, true);
  const dark = painted(p, 0x41464f, 0.7);
  const accent = painted(p, 0xb5652c, 0.4);
  const steel = plain(0x8d939c, 0.3, 0.95);
  const black = plain(0x14161a, 0.6, 0.6);
  const glass = plain(0x0a1424, 0.06, 1);

  const plan = (points: ReadonlyArray<readonly [number, number]>, depth: number, bevel: number) => {
    const s = new Shape();
    points.forEach(([x, z], i) => (i ? s.lineTo(x, z) : s.moveTo(x, z)));
    const g = new ExtrudeGeometry(s, {
      depth,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 2,
    });
    g.rotateX(Math.PI / 2);
    g.translate(0, depth / 2, 0);
    return g;
  };
  const mirrored = (half: ReadonlyArray<readonly [number, number]>) => [
    ...half,
    ...[...half].reverse().map(([x, z]) => [-x, z] as const),
  ];
  // stacked plates give the hull its stepped, built-up profile
  add(
    group,
    plan(
      mirrored([
        [0.55, -8.2],
        [1.3, -6],
        [2, -3],
        [2.25, 3.2],
        [1.5, 5],
      ]),
      0.8,
      0.25,
    ),
    hull,
  );
  add(
    group,
    plan(
      mirrored([
        [0.5, -6.8],
        [1.5, -3],
        [1.7, 3],
        [1.1, 4.6],
      ]),
      0.35,
      0.12,
    ),
    deck,
    0,
    0.8,
  );
  add(
    group,
    plan(
      mirrored([
        [0.45, -4],
        [1.15, -0.8],
        [1.15, 3.6],
      ]),
      0.5,
      0.14,
    ),
    hull,
    0,
    1.25,
  );
  add(
    group,
    plan(
      mirrored([
        [0.4, -6.5],
        [1.4, -2.5],
        [1.4, 3.4],
      ]),
      0.45,
      0.2,
    ),
    deck,
    0,
    -0.75,
  );

  // bridge with window band
  add(group, new BoxGeometry(1.2, 0.5, 1.7), shell, 0, 1.85, -1.5);
  add(group, new BoxGeometry(1.05, 0.2, 0.3), glass, 0, 1.95, -2.4).rotation.x = 0.4;
  for (let i = -4; i <= 4; i++) {
    add(group, new BoxGeometry(0.08, 0.07, 0.04), lamp(0xffd9a0, 2), i * 0.115, 1.93, -2.56);
  }
  for (const side of [-1, 1]) {
    add(group, new BoxGeometry(0.18, 0.1, 9), accent, side * 1.55, 1.02, 0.2);
    // coolant runs and clamps
    for (const [x, y, r] of [
      [1.98, 0.5, 0.09],
      [2.12, 0.2, 0.06],
    ] as const) {
      add(group, tube(r, r, 6.4, 10), steel, side * x, y, 0.2);
    }
    for (let z = -2.6; z <= 3.2; z += 1.15) {
      add(group, new BoxGeometry(0.3, 0.55, 0.16), black, side * 2.05, 0.35, z);
    }
    // portholes along the flank
    for (let z = -2.8; z <= 2.8; z += 0.42) {
      add(group, new BoxGeometry(0.03, 0.08, 0.17), lamp(0xbfe4ff, 1.6), side * 2.27, -0.12, z);
    }
    // forward sensor prongs
    add(group, tube(0.05, 0.11, 3.2, 8), steel, side * 0.75, -0.1, -8.6);
  }

  const nozzles: Nozzle[] = [];
  /** Bell, throat rings and a ring of actuators around one drive outlet. */
  const bell = (x: number, y: number, z: number, r: number) => {
    const inner = plain(0x1b2330, 0.35, 0.9);
    inner.side = DoubleSide;
    add(group, tube(r * 1.15, r * 0.8, 1, 32, true), dark, x, y, z + 0.1);
    add(group, tube(r, r * 0.45, 0.95, 32, true), inner, x, y, z + 0.1);
    for (const [k, dz] of [
      [1.17, 0.58],
      [1.0, 0.1],
      [0.88, -0.35],
    ] as const) {
      add(group, new TorusGeometry(r * k, r * 0.07, 8, 32), steel, x, y, z + dz);
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      add(
        group,
        tube(0.05, 0.05, 1.1, 6),
        steel,
        x + Math.cos(a) * r * 1.12,
        y + Math.sin(a) * r * 1.12,
        z,
      );
    }
    nozzles.push({ x, y, z: z + 0.15, r });
  };

  for (const side of [-1, 1]) {
    const x = side * 4.3;
    add(group, new BoxGeometry(2.4, 0.3, 1.7), dark, side * 2.8, 0, 1.6);
    add(group, new BoxGeometry(2.4, 0.16, 0.35), steel, side * 2.8, 0.12, 3.5);
    add(group, tube(0.12, 0.12, 2.6, 8), steel, side * 2.8, -0.25, 1.9).rotation.y = side * 1.2;
    add(group, tube(0.85, 1.02, 5.6, 32), shell, x, 0, 2.3);
    add(group, tube(0.45, 0.85, 1.3, 32), dark, x, 0, -1.15);
    add(group, new SphereGeometry(0.45, 24, 12), black, x, 0, -1.75);
    for (const [z, k, mat] of [
      [-0.3, 1.02, steel],
      [0.9, 1.12, accent],
      [2.2, 1.14, dark],
      [3.6, 1.14, dark],
      [4.6, 1.1, steel],
    ] as const) {
      add(group, new TorusGeometry(k * 0.94, 0.09, 10, 40), mat, x, 0, z);
    }
    // radiator stack above each pod
    for (let i = 0; i < 9; i++) {
      add(group, new BoxGeometry(0.05, 0.9, 0.16), dark, x, 1.35, 1.2 + i * 0.3);
    }
    add(group, new BoxGeometry(0.08, 2.2, 1.3), shell, x + side * 0.6, 1.3, 4).rotation.set(
      -0.35,
      0,
      -side * 0.35,
    );
    bell(x, 0, 5.45, 0.82);
    bell(side * 0.85, -0.05, 5.55, 0.55);
    add(
      group,
      new SphereGeometry(0.1, 10, 8),
      lamp(side < 0 ? 0xff4a3d : 0x4dff8a),
      side * 5.4,
      0,
      1.8,
    );
  }

  // antenna cluster and dish
  for (const [x, z, len] of [
    [0.45, 0.6, 2.2],
    [-0.3, 1.4, 1.3],
    [0.1, 2.6, 0.9],
  ] as const) {
    add(group, new BoxGeometry(0.05, len, 0.05), steel, x, 1.6 + len / 2, z);
    add(group, new SphereGeometry(0.06, 8, 6), lamp(0xff6a4a), x, 1.62 + len, z);
  }
  add(
    group,
    new SphereGeometry(0.55, 24, 8, 0, Math.PI * 2, 0, 1),
    painted(p, 0xc9ccd2),
    -0.55,
    1.75,
    0.4,
  ).rotation.x = 0.5;

  // greebles: housings, boxes and small pipes over the deck
  const r = createRng(41);
  const boxes = new InstancedMesh(new BoxGeometry(1, 1, 1), painted(p, 0xffffff, 0.7), 420);
  const m = new Matrix4();
  const shades = [0x9aa0aa, 0x6d737e, 0x3f444d, 0xa7a39a].map((c) => new Color(c));
  for (let i = 0; i < boxes.count; i++) {
    const z = -5.8 + r() * 10.4;
    const half = Math.min(1.6, 0.6 + (z + 8) * 0.22);
    const x = (r() * 2 - 1) * half;
    const top = Math.abs(x) < 1.05 && z > -2.5 && z < 3.4 ? 1.66 : 1.1;
    m.makeScale(0.06 + r() * 0.3, 0.04 + r() * r() * 0.22, 0.08 + r() * 0.55);
    m.setPosition(x, top, z);
    boxes.setMatrixAt(i, m);
    boxes.setColorAt(i, shades[Math.floor(r() * shades.length)]!);
  }
  group.add(boxes);
  return { group, nozzles };
}
