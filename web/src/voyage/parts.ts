/** What both ship designs are built from. */

import {
  Color,
  CylinderGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type BufferGeometry,
  type Group,
  type Material,
} from 'three';
import type { Plating } from './surface';

export interface Nozzle {
  x: number;
  y: number;
  z: number;
  r: number;
}

export interface ShipModel {
  group: Group;
  /** Drive outlets, facing +z. */
  nozzles: Nozzle[];
  /** Moving parts; `moving` is 0 at rest, 1 under way. */
  animate?(moving: number): void;
}

export function painted(
  p: Plating,
  colour: number,
  metalness = 0.55,
  lit = false,
): MeshStandardMaterial {
  return new MeshStandardMaterial({
    color: colour,
    map: p.map,
    bumpMap: p.bump,
    bumpScale: 2.2,
    roughnessMap: p.roughness,
    roughness: 1,
    metalness,
    emissiveMap: lit ? p.lights : null,
    emissive: new Color(lit ? 0xffffff : 0x000000),
    emissiveIntensity: 2.2,
  });
}

export function plain(colour: number, roughness = 0.45, metalness = 0.8): MeshStandardMaterial {
  return new MeshStandardMaterial({ color: colour, roughness, metalness });
}

/** A lamp bright enough to bloom. */
export function lamp(colour: number, strength = 3): MeshBasicMaterial {
  return new MeshBasicMaterial({ color: new Color(colour).multiplyScalar(strength) });
}

export function add(to: Group, geo: BufferGeometry, mat: Material, x = 0, y = 0, z = 0): Mesh {
  const m = new Mesh(geo, mat);
  m.position.set(x, y, z);
  to.add(m);
  return m;
}

/** A tube lying along z (r1 at the +z end). */
export function tube(
  r1: number,
  r2: number,
  length: number,
  sides = 24,
  open = false,
): CylinderGeometry {
  const g = new CylinderGeometry(r1, r2, length, sides, 1, open);
  g.rotateX(Math.PI / 2);
  return g;
}
