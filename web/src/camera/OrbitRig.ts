/**
 * Minimal float64 orbit camera used in Phase 1. It orbits a target point in a
 * given frame; zoom is logarithmic so it behaves identically at every scale.
 * Phase 4 replaces this with full navigation (free fly, go-to, auto re-parenting).
 */

import type { Quaternion } from 'three';
import { Matrix4, Vector3 } from 'three';
import { Vec3d } from '@/core/math64';
import type { Frame } from '@/frames/FrameGraph';

const PITCH_LIMIT = Math.PI / 2 - 0.01;

export class OrbitRig {
  frame: Frame;
  readonly target = new Vec3d();
  minDistance = 1e-2;
  maxDistance = 1e28;

  private distance = 10;
  private yaw = 0;
  private pitch = 0.3;
  // goals that the actual values ease towards
  private goalLogDistance = Math.log(10);
  private goalYaw = 0;
  private goalPitch = 0.3;

  private dom: HTMLElement | null = null;
  private dragging = false;
  private lastX = 0;
  private lastY = 0;
  private readonly m = new Matrix4();
  private readonly eye = new Vector3();
  private static readonly ORIGIN = new Vector3();
  private static readonly UP = new Vector3(0, 1, 0);

  constructor(frame: Frame) {
    this.frame = frame;
  }

  /** Teleport to a view. */
  set(frame: Frame, target: Vec3d, distance: number, yaw = this.yaw, pitch = this.pitch): void {
    this.frame = frame;
    this.target.copy(target);
    this.distance = Math.min(this.maxDistance, Math.max(this.minDistance, distance));
    this.goalLogDistance = Math.log(this.distance);
    this.yaw = this.goalYaw = yaw;
    this.pitch = this.goalPitch = Math.min(PITCH_LIMIT, Math.max(-PITCH_LIMIT, pitch));
  }

  getDistance(): number {
    return this.distance;
  }

  attach(dom: HTMLElement): void {
    this.dom = dom;
    dom.addEventListener('pointerdown', this.onDown);
    dom.addEventListener('pointermove', this.onMove);
    dom.addEventListener('pointerup', this.onUp);
    dom.addEventListener('pointercancel', this.onUp);
    dom.addEventListener('wheel', this.onWheel, { passive: false });
  }

  detach(): void {
    const dom = this.dom;
    if (!dom) return;
    dom.removeEventListener('pointerdown', this.onDown);
    dom.removeEventListener('pointermove', this.onMove);
    dom.removeEventListener('pointerup', this.onUp);
    dom.removeEventListener('pointercancel', this.onUp);
    dom.removeEventListener('wheel', this.onWheel);
    this.dom = null;
  }

  update(dt: number): void {
    const k = 1 - Math.exp(-dt * 10); // frame-rate independent easing
    const logD = Math.log(this.distance);
    this.distance = Math.exp(logD + (this.goalLogDistance - logD) * k);
    this.yaw += (this.goalYaw - this.yaw) * k;
    this.pitch += (this.goalPitch - this.pitch) * k;
  }

  /** Unit vector from target to camera. */
  private direction(out: Vector3): Vector3 {
    const cp = Math.cos(this.pitch);
    return out.set(cp * Math.sin(this.yaw), Math.sin(this.pitch), cp * Math.cos(this.yaw));
  }

  /** Camera position in its frame (float64). */
  localPosition(out = new Vec3d()): Vec3d {
    const d = this.direction(this.eye);
    return out.set(
      this.target.x + d.x * this.distance,
      this.target.y + d.y * this.distance,
      this.target.z + d.z * this.distance,
    );
  }

  /** Camera orientation in its frame. Rotation only, so float32 is fine. */
  orientation(out: Quaternion): Quaternion {
    this.direction(this.eye);
    this.m.lookAt(this.eye, OrbitRig.ORIGIN, OrbitRig.UP);
    return out.setFromRotationMatrix(this.m);
  }

  private readonly onDown = (e: PointerEvent) => {
    this.dragging = true;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  private readonly onMove = (e: PointerEvent) => {
    if (!this.dragging) return;
    const dx = e.clientX - this.lastX;
    const dy = e.clientY - this.lastY;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    this.goalYaw -= dx * 0.005;
    this.goalPitch = Math.min(PITCH_LIMIT, Math.max(-PITCH_LIMIT, this.goalPitch + dy * 0.005));
  };

  private readonly onUp = () => {
    this.dragging = false;
  };

  private readonly onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const delta = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
    this.goalLogDistance = Math.min(
      Math.log(this.maxDistance),
      Math.max(Math.log(this.minDistance), this.goalLogDistance + delta * 0.0015),
    );
  };
}
