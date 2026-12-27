/** "Pilgrim": a plated sphere with a ring of drives aft and legs that fold away. */

import {
  BoxGeometry,
  CircleGeometry,
  DoubleSide,
  Group,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';
import { createRng } from '@/core/random';
import { add, lamp, painted, plain, tube, type Nozzle, type ShipModel } from './parts';
import { plating } from './surface';

const R = 3.9;
const OUT = new Vector3(0, 0, 1);

export function buildOrb(): ShipModel {
  const group = new Group();
  const skin = plating(77, 2048, 1024);
  for (const t of [skin.map, skin.bump, skin.roughness, skin.lights]) t.repeat.set(2, 1);
  const p = plating(5);
  const hull = painted(skin, 0xd3cfc4, 0.35, true);
  const plate = painted(p, 0xbcb8ae, 0.4, true);
  const trim = painted(p, 0x63676f, 0.65);
  const steel = plain(0x9aa0a8, 0.28, 0.95);
  const groove = plain(0x17191e, 0.7, 0.5);
  const glass = plain(0x0a1424, 0.06, 1);

  add(group, new SphereGeometry(R, 128, 96), hull);

  // trenches: an equatorial one and a meridian pair
  add(group, new TorusGeometry(R, 0.09, 10, 160), groove).rotation.x = Math.PI / 2;
  for (const x of [-0.42, 0.42]) {
    add(group, new TorusGeometry(Math.sqrt(R * R - x * x), 0.05, 8, 160), groove, x).rotation.y =
      Math.PI / 2;
  }
  add(group, new TorusGeometry(R * 0.78, 0.04, 8, 160), groove, 0, R * 0.625).rotation.x =
    Math.PI / 2;

  /** Point on the sphere (latitude, longitude from the stern) and a mount facing out. */
  const mount = (lat: number, lon: number, lift = 0) => {
    const dir = new Vector3(
      Math.cos(lat) * Math.sin(lon),
      Math.sin(lat),
      Math.cos(lat) * Math.cos(lon),
    );
    const g = new Group();
    g.position.copy(dir).multiplyScalar(R + lift);
    g.quaternion.setFromUnitVectors(OUT, dir);
    group.add(g);
    return g;
  };

  // aft drive plate: one large outlet and four small, on a raised disc
  const nozzles: Nozzle[] = [];
  const disc = 1.95;
  const face = Math.sqrt(R * R - disc * disc) + 0.75;
  add(group, tube(disc, disc * 1.04, 1.1, 64), plate, 0, 0, face - 0.55);
  add(group, new TorusGeometry(disc, 0.14, 12, 80), trim, 0, 0, face);
  add(group, new TorusGeometry(disc * 0.72, 0.05, 8, 80), groove, 0, 0, face + 0.01);
  const outlet = (x: number, y: number, r: number) => {
    const inner = plain(0x1b2330, 0.35, 0.9);
    inner.side = DoubleSide;
    add(group, tube(r * 1.2, r, 0.4, 32, true), trim, x, y, face + 0.2);
    add(group, tube(r, r * 0.5, 0.38, 32, true), inner, x, y, face + 0.2);
    add(group, new TorusGeometry(r * 1.2, r * 0.1, 10, 36), steel, x, y, face + 0.4);
    nozzles.push({ x, y, z: face + 0.03, r: r * 0.9 });
  };
  outlet(0, 0, 0.5);
  for (const [x, y] of [
    [0, 1],
    [1, 0],
    [0, -1],
    [-1, 0],
  ] as const) {
    outlet(x * 1.2, y * 1.2, 0.22);
    add(
      group,
      new BoxGeometry(x ? 0.5 : 0.07, y ? 0.5 : 0.07, 0.08),
      groove,
      x * 0.75,
      y * 0.75,
      face,
    );
  }

  // forward-quarter view ports and service bays
  for (const side of [-1, 1]) {
    const bridge = mount(0.55, side * 2.25);
    add(bridge, new BoxGeometry(1.5, 0.34, 0.12), trim);
    add(bridge, new BoxGeometry(1.34, 0.18, 0.1), glass, 0, 0, 0.05);
    for (let i = -5; i <= 5; i++) {
      add(bridge, new BoxGeometry(0.06, 0.06, 0.02), lamp(0xffd9a0, 2), i * 0.11, 0, 0.11);
    }
    const bay = mount(-0.12, side * 1.35);
    add(bay, new BoxGeometry(1.7, 1.5, 0.16), plate);
    add(bay, new BoxGeometry(1.3, 0.5, 0.1), groove, 0, -0.25, 0.07);
    for (let i = 0; i < 7; i++) {
      add(bay, new BoxGeometry(0.07, 0.42, 0.08), steel, -0.54 + i * 0.18, -0.25, 0.12);
    }
    for (const x of [-0.35, 0.35]) {
      add(bay, new TorusGeometry(0.2, 0.05, 8, 24), trim, x, 0.38, 0.1);
      add(bay, new CircleGeometry(0.18, 24), groove, x, 0.38, 0.09);
    }
    add(
      mount(0.02, side * 1.95, 0.05),
      new SphereGeometry(0.1, 10, 8),
      lamp(side < 0 ? 0xff4a3d : 0x4dff8a),
    );
  }

  // surface fittings
  const r = createRng(77);
  for (let i = 0; i < 260; i++) {
    const lat = Math.asin(r() * 1.9 - 0.95);
    const lon = r() * Math.PI * 2;
    // keep the drive plate clear
    if (Math.cos(lat) * Math.cos(lon) > 0.8) continue;
    const g = mount(lat, lon);
    const w = 0.08 + r() * r() * 0.5;
    add(g, new BoxGeometry(w, 0.05 + r() * 0.2, 0.05 + r() * r() * 0.16), r() < 0.5 ? plate : trim);
    g.rotateZ(r() < 0.5 ? 0 : Math.PI / 2);
  }
  // crown: dish and antennae
  add(group, tube(0.7, 0.85, 0.22, 32), trim, 0, R, 0).rotation.x = Math.PI / 2;
  for (const [x, z, len] of [
    [0.2, 0.1, 1.5],
    [-0.3, -0.2, 0.9],
  ] as const) {
    add(group, new BoxGeometry(0.05, len, 0.05), steel, x, R + len / 2, z);
    add(group, new SphereGeometry(0.06, 8, 6), lamp(0xff6a4a), x, R + len, z);
  }

  // landing legs, hinged under the hull
  const legs: { hinge: Group; spread: number }[] = [];
  for (let i = 0; i < 4; i++) {
    const yaw = Math.PI / 4 + (i * Math.PI) / 2;
    const root = new Group();
    root.position.set(Math.sin(yaw) * R * 0.62, -R * 0.74, Math.cos(yaw) * R * 0.62);
    root.rotation.y = yaw;
    group.add(root);
    const hinge = new Group();
    root.add(hinge);
    add(hinge, tube(0.19, 0.19, 1.1, 16), trim, 0, -0.55, 0).rotation.x = Math.PI / 2;
    add(hinge, tube(0.11, 0.11, 1.1, 12), steel, 0, -1.4, 0).rotation.x = Math.PI / 2;
    add(hinge, new SphereGeometry(0.26, 16, 10), plate, 0, -1.95, 0).scale.y = 0.7;
    legs.push({ hinge, spread: -0.45 });
  }

  return {
    group,
    nozzles,
    animate: (moving) => {
      // down when at rest, folded back against the hull under way
      for (const l of legs) l.hinge.rotation.x = l.spread + moving * 1.9;
    },
  };
}
