/**
 * The Voyage ship: original designs built from code, drawn
 * in their own small scene over the universe (the universe's depth buffer spans
 * 1e26 m; a 14 m hull has no place in it). Units here are metres.
 */

import {
  AdditiveBlending,
  AmbientLight,
  BackSide,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  DataTexture,
  DirectionalLight,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  PMREMGenerator,
  Quaternion,
  Scene,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  Texture,
  Vector3,
  type WebGLRenderer,
  type WebGLRenderTarget,
} from 'three';
import { createRng } from '@/core/random';
import { buildHauler } from './hauler';
import { buildOrb } from './orb';
import { lamp, type ShipModel } from './parts';

export const SHIPS = [
  { id: 'hauler', name: 'Atlas hauler', build: buildHauler },
  { id: 'orb', name: 'Pilgrim sphere', build: buildOrb },
] as const;

export type ShipId = (typeof SHIPS)[number]['id'];

export interface ShipInput {
  /** Held movement keys, −1…1. */
  moveX: number;
  moveY: number;
  moveZ: number;
  boost: boolean;
  /** The camera's orientation this frame: the ship leans into turns. */
  orientation: Quaternion;
  /** Boost travel, 0…1. */
  warp: number;
}

const STREAKS = 500;

/** Soft round falloff, without needing a DOM canvas. */
function glowTexture(): DataTexture {
  const n = 64;
  const data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const r = Math.hypot(x - n / 2 + 0.5, y - n / 2 + 0.5) / (n / 2);
      const a = Math.max(0, 1 - r) ** 2;
      data.set([255, 255, 255, Math.round(a * 255)], (y * n + x) * 4);
    }
  }
  const tex = new DataTexture(data, n, n);
  tex.needsUpdate = true;
  return tex;
}

export class ShipView {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(42, 1, 0.5, 600);
  readonly ship = new Group();
  private readonly glows: Sprite[] = [];
  private readonly flames: MeshBasicMaterial[] = [];
  private readonly glow = glowTexture();
  private model: ShipModel | null = null;
  private shipId: ShipId | null = null;
  private environment: WebGLRenderTarget | null = null;
  private moving = 0;
  private readonly streaks: LineSegments;
  private readonly streakSeeds: Float32Array;
  private readonly prev = new Quaternion();
  private readonly delta = new Quaternion();
  private readonly lean = new Vector3();
  private readonly shift = new Vector3();
  private thrust = 0;
  private time = 0;
  private travelled = 0;

  constructor(id: ShipId = 'hauler') {
    this.camera.position.set(0, 11, 30);
    this.camera.lookAt(0, 3, -6);
    this.scene.add(new AmbientLight(0x2a3450, 0.6));
    const key = new DirectionalLight(0xffe0bd, 3.4);
    key.position.set(-14, 16, 8);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, far: 60 });
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.04;
    const rim = new DirectionalLight(0x6d94ff, 2.4);
    rim.position.set(12, 3, -14);
    this.scene.add(key, rim, this.ship);
    this.setModel(id);
    this.streakSeeds = new Float32Array(STREAKS * 4);
    this.streaks = this.buildStreaks();
    this.scene.add(this.streaks);
  }

  /** Swap the design; the ship keeps its place and motion. */
  setModel(id: ShipId): void {
    if (id === this.shipId) return;
    this.shipId = id;
    disposeTree(this.ship);
    this.ship.clear();
    this.glows.length = 0;
    this.flames.length = 0;
    this.model = SHIPS.find((s) => s.id === id)!.build();
    this.ship.add(this.model.group);
    this.ship.scale.setScalar(id === 'orb' ? 0.86 : 1);
    for (const n of this.model.nozzles) {
      const flame = lamp(0x9fd4ff, 1);
      const disc = new Mesh(new CircleGeometry(n.r * 0.62, 32), flame);
      disc.position.set(n.x, n.y, n.z);
      this.flames.push(flame);
      const glow = new Sprite(
        new SpriteMaterial({
          map: this.glow,
          color: 0x5fa8ff,
          blending: AdditiveBlending,
          depthWrite: false,
        }),
      );
      glow.position.set(n.x, n.y, n.z + 0.7);
      glow.userData.size = n.r * 3.6;
      this.glows.push(glow);
      this.ship.add(disc, glow);
    }
    this.ship.traverse((o) => {
      if (o instanceof Mesh && !(o.material instanceof MeshBasicMaterial)) {
        o.castShadow = o.receiveShadow = true;
      }
    });
  }

  /** Reflections and shadows need the renderer; call before drawing. */
  prepare(renderer: WebGLRenderer): void {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    if (this.environment) return;
    // surroundings for metal to reflect: dark sky, a warm star and two cool glows
    const sky = new Scene();
    sky.add(
      new Mesh(
        new SphereGeometry(50, 32, 16),
        new MeshBasicMaterial({ color: 0x0a0e18, side: BackSide }),
      ),
    );
    const light = (
      colour: number,
      strength: number,
      x: number,
      y: number,
      z: number,
      size: number,
    ) => {
      const m = new Mesh(new BoxGeometry(size, size, size), lamp(colour, strength));
      m.position.set(x, y, z);
      m.lookAt(0, 0, 0);
      sky.add(m);
    };
    light(0xffdcb0, 9, -25, 28, 14, 14);
    light(0x5578d0, 2.2, 32, 4, -24, 20);
    light(0x8a6aa8, 0.9, -18, -20, -30, 26);
    light(0x9aa6c0, 0.7, 6, 4, 40, 30);
    const pmrem = new PMREMGenerator(renderer);
    this.environment = pmrem.fromScene(sky, 0.05);
    this.scene.environment = this.environment.texture;
    pmrem.dispose();
    disposeTree(sky);
  }

  private buildStreaks(): LineSegments {
    const r = createRng(9);
    for (let i = 0; i < STREAKS; i++) {
      const angle = r() * Math.PI * 2;
      const radius = 9 + r() * 55;
      this.streakSeeds.set(
        [Math.cos(angle) * radius, Math.sin(angle) * radius, r() * 260, 0.4 + r()],
        i * 4,
      );
    }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array(STREAKS * 6), 3));
    const lines = new LineSegments(
      geo,
      new LineBasicMaterial({
        color: 0x9ec4ff,
        transparent: true,
        opacity: 0,
        blending: AdditiveBlending,
        depthWrite: false,
      }),
    );
    lines.frustumCulled = false;
    lines.visible = false;
    return lines;
  }

  setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    // narrow screens: step back so the drive pods stay in view
    this.camera.fov = aspect < 1 ? 42 / Math.sqrt(Math.max(aspect, 0.45)) : 42;
    this.camera.updateProjectionMatrix();
  }

  update(dt: number, input: ShipInput): void {
    this.time += dt;
    const k = 1 - Math.exp(-dt * 5);
    // how fast the camera is turning, from its last orientation
    this.delta.copy(this.prev).invert().multiply(input.orientation);
    this.prev.copy(input.orientation);
    const rate = 2 / Math.max(dt, 1e-3);
    const clamp = (v: number) => Math.min(1, Math.max(-1, v));
    const yaw = clamp(this.delta.y * rate);
    const pitch = clamp(this.delta.x * rate);
    this.lean.x += (pitch * 0.22 + input.moveY * 0.14 - this.lean.x) * k;
    this.lean.y += (yaw * 0.22 - input.moveX * 0.08 - this.lean.y) * k;
    this.lean.z += (yaw * 0.5 - input.moveX * 0.35 - this.lean.z) * k;
    this.shift.x += (input.moveX * 1.4 - yaw * 1.2 - this.shift.x) * k;
    this.shift.y += (input.moveY * 0.9 - this.shift.y) * k;
    this.shift.z += (-input.moveZ * 1.6 - input.warp * 2.5 - this.shift.z) * k;
    this.ship.rotation.set(this.lean.x, this.lean.y, this.lean.z);
    this.ship.position.copy(this.shift);
    this.ship.position.y += Math.sin(this.time * 0.9) * 0.08;
    // a slight turn at rest shows the shape off
    this.ship.rotation.y += Math.sin(this.time * 0.23) * 0.12 * (1 - this.moving);

    const moving = Math.max(Math.abs(input.moveX), Math.abs(input.moveY), Math.abs(input.moveZ));
    const want = Math.max(0.18, moving * (input.boost ? 1 : 0.6), input.warp * 1.3);
    this.thrust += (want - this.thrust) * k;
    this.moving += (Math.max(moving, input.warp > 0 ? 1 : 0) - this.moving) * (k * 0.4);
    this.model?.animate?.(this.moving);
    const flicker = 1 + 0.06 * Math.sin(this.time * 37) * this.thrust;
    for (const g of this.glows) {
      const size = (g.userData.size as number) * (0.35 + this.thrust) * flicker;
      g.scale.set(size, size, 1);
    }
    for (const f of this.flames) f.color.setHex(0x9fd4ff).multiplyScalar(0.5 + this.thrust * 2.2);

    // boost travel: stars drawn out into streaks
    const warp = input.warp;
    this.streaks.visible = warp > 0.01;
    if (!this.streaks.visible) return;
    this.travelled += dt * 420 * warp;
    const pos = this.streaks.geometry.getAttribute('position') as BufferAttribute;
    const a = pos.array as Float32Array;
    for (let i = 0; i < STREAKS; i++) {
      const s = this.streakSeeds;
      const z = ((s[i * 4 + 2]! + this.travelled * s[i * 4 + 3]!) % 260) - 230;
      const len = 2 + 38 * warp * s[i * 4 + 3]!;
      a.set([s[i * 4]!, s[i * 4 + 1]!, z, s[i * 4]!, s[i * 4 + 1]!, z - len], i * 6);
    }
    pos.needsUpdate = true;
    (this.streaks.material as LineBasicMaterial).opacity = 0.7 * warp;
  }

  dispose(): void {
    disposeTree(this.scene);
    this.glow.dispose();
    this.environment?.dispose();
  }
}

function disposeTree(root: Group | Scene): void {
  root.traverse((o) => {
    const m = o as Mesh;
    m.geometry?.dispose();
    const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
    for (const mat of mats) {
      for (const value of Object.values(mat)) {
        // hull sheets go with their ship; the shared glow is freed by the view
        if (value instanceof Texture && !(mat instanceof SpriteMaterial)) value.dispose();
      }
      mat.dispose();
    }
  });
}
