/**
 * Navigation (Phase 4): owns the camera pose and switches between controllers.
 *
 *  - orbit:  orbit a point (usually an object) with logarithmic zoom and inertia;
 *  - fly:    free flight, speed proportional to the distance to the nearest surface;
 *  - flight: a go-to transition on a van Wijk–Nuij zoom/pan path.
 *
 * Every frame: controller → keep out of solid bodies → re-parent into the best
 * frame → smooth orientation after a controller switch. Pure and time-driven
 * (no DOM, no wall clock), so all of it is unit-testable.
 *
 * Precision: a flight is computed in its start frame for the first half of the
 * path and in its end frame for the second, so coordinates stay small at both
 * ends however far apart they are.
 */

import { Quaternion, Vector3 } from 'three';
import { Mat3d, Vec3d } from '@/core/math64';
import type { Frame, FrameGraph } from '@/frames/FrameGraph';
import { convertPose, Pose, reparent } from './pose';
import type { NavInput, NavMode, NavTarget } from './types';
import {
  cameraToFrame,
  cross,
  forwardOf,
  lookRotation,
  normalize,
  quatFromMat3d,
  rotateAbout,
  slerpDir,
} from './vec';
import { easeInOut, flightDuration, planZoomPan, type ZoomPanPath } from './zoomPan';

const PITCH_LIMIT = Math.PI / 2 - 0.01;
const MIN_DISTANCE = 1e-6;
const MAX_DISTANCE = 1e27;
/** ln-distance per zoom notch (×1.16). */
const ZOOM_STEP = 0.15;
/** Radians per CSS pixel of drag. */
const ROTATE_SPEED = 0.005;
/** Free-fly speed in reference distances per second (time from 10r to 2r ≈ ln(9)/k s). */
export const FLY_SPEED = 1.0;
const BOOST = 5;
/** Solid bodies keep the camera this far out (× radius). */
const SURFACE_MARGIN = 1.02;
const HISTORY_MAX = 20;
/** Maximum downward tilt of the view in mid-flight, radians. */
const FLIGHT_TILT = 0.5;
const UP = new Vec3d(0, 1, 0);
const X_AXIS = new Vector3(1, 0, 0);
const Y_AXIS = new Vector3(0, 1, 0);

interface ResolvedTarget {
  t: NavTarget;
  frame: Frame;
}

interface OrbitState {
  frame: Frame;
  point: Vec3d;
  distance: number;
  goalLogDistance: number;
  yaw: number;
  pitch: number;
  goalYaw: number;
  goalPitch: number;
  yawVel: number;
  pitchVel: number;
  minDistance: number;
  targetId: string | null;
}

/** Where to stand while the place being looked at does not exist yet (Phase 5.5). */
export interface RegionView {
  frame: Frame;
  /** Camera distance from the frame origin, metres (follows cosmic expansion). */
  distance: number;
}

/** A view to return to (back history, home). */
export type ViewSnapshot =
  | {
      kind: 'orbit';
      frame: Frame;
      point: Vec3d;
      distance: number;
      yaw: number;
      pitch: number;
      minDistance: number;
      targetId: string | null;
    }
  | { kind: 'fly'; pose: Pose };

interface FlightPlan {
  startFrame: Frame;
  c0: Vec3d; // start focus, start frame
  f0: Vec3d; // start forward, start frame
  endFrame: Frame;
  c1: Vec3d; // end focus, end frame
  f1: Vec3d; // end forward, end frame
  length: number;
  path: ZoomPanPath;
  duration: number;
  t: number;
  then: ViewSnapshot;
  // current focus (for interruption)
  cFrame: Frame;
  c: Vec3d;
  f: Vec3d;
  d: number;
}

export interface NavigationOptions {
  /** Vertical field of view, radians (for framing). */
  fovY?: number;
  /** When true, go-to jumps instead of flying (prefers-reduced-motion). */
  reducedMotion?: () => boolean;
  /** Whether a target exists at the current cosmic time (default: always). */
  exists?: (id: string) => boolean;
}

export class Navigation {
  readonly pose: Pose;
  mode: NavMode = 'orbit';
  /** Camera speed over the last update, m/s. */
  speed = 0;
  /** Distance to the nearest surface (or orbit distance), metres: sets speed and near plane. */
  referenceDistance = 1;
  /** Nearest target and the distance to its surface (telemetry). */
  nearest: { id: string; label: string; distance: number } | null = null;
  /** Last frame switch, for diagnostics. */
  lastReparent: { from: string; to: string } | null = null;
  reparentCount = 0;
  /** Incremented on every instant jump (reduced-motion go-to), for a fade. */
  jumps = 0;

  private readonly targets = new Map<string, ResolvedTarget>();
  private orbit: OrbitState;
  private readonly flyVel = new Vec3d();
  private pendingDolly = 0;
  private flight: FlightPlan | null = null;
  private readonly history: ViewSnapshot[] = [];
  private blend: { frame: Frame; q: Quaternion; t: number; duration: number } | null = null;
  private readonly prev: Pose;
  private readonly fovY: number;
  private readonly reducedMotion: () => boolean;
  private readonly exists: (id: string) => boolean;
  private region: { saved: ViewSnapshot; zoom: number } | null = null;
  private readonly targetPos = new Map<string, Vec3d>();

  constructor(
    private readonly graph: FrameGraph,
    targets: readonly NavTarget[] = [],
    opts: NavigationOptions = {},
  ) {
    this.fovY = opts.fovY ?? (55 * Math.PI) / 180;
    this.reducedMotion = opts.reducedMotion ?? (() => false);
    this.exists = opts.exists ?? (() => true);
    for (const t of targets) {
      if (graph.has(t.frame)) this.targets.set(t.id, { t, frame: graph.get(t.frame) });
    }
    this.pose = new Pose(graph.root);
    this.prev = new Pose(graph.root);
    this.orbit = {
      frame: graph.root,
      point: new Vec3d(),
      distance: 1,
      goalLogDistance: 0,
      yaw: 0,
      pitch: 0,
      goalYaw: 0,
      goalPitch: 0,
      yawVel: 0,
      pitchVel: 0,
      minDistance: MIN_DISTANCE,
      targetId: null,
    };
  }

  // --- queries -----------------------------------------------------------------

  addTarget(t: NavTarget): void {
    if (this.graph.has(t.frame)) this.targets.set(t.id, { t, frame: this.graph.get(t.frame) });
  }

  hasTarget(id: string): boolean {
    return this.targets.has(id);
  }

  targetList(): NavTarget[] {
    return [...this.targets.values()].map((r) => r.t);
  }

  /** Id of the target being orbited (or flown to), if any. */
  get focusId(): string | null {
    if (this.mode === 'flight' && this.flight?.then.kind === 'orbit')
      return this.flight.then.targetId;
    return this.mode === 'orbit' ? this.orbit.targetId : null;
  }

  /** Target the user means to look at, even while standing in for it. */
  get intendedId(): string | null {
    const saved = this.region?.saved;
    if (saved) return saved.kind === 'orbit' ? saved.targetId : null;
    return this.focusId;
  }

  get inRegionView(): boolean {
    return this.region !== null;
  }

  /** The view to share: a frame, a distance from its origin and two angles. */
  sharedView(): { frame: string; distance: number; yaw: number; pitch: number } | null {
    let v = this.region ? this.region.saved : this.flight ? this.flight.then : this.snapshot();
    if (v.kind === 'orbit' && v.point.length() === 0) {
      return { frame: v.frame.id, distance: v.distance, yaw: v.yaw, pitch: v.pitch };
    }
    // flying or orbiting empty space: same place, turned towards the frame origin
    if (v.kind === 'orbit') v = { kind: 'fly', pose: this.pose.clone() };
    const p = v.pose.position;
    const distance = p.length();
    if (!(distance > 0)) return null;
    return {
      frame: v.pose.frame.id,
      distance,
      ...yawPitchFromForward(p.clone().scale(-1 / distance)),
    };
  }

  /** Slow cinematic turn around the current target; does nothing while flying. */
  drift(radians: number): void {
    if (this.mode !== 'orbit' || this.reducedMotion()) return;
    this.orbit.yaw += radians;
    this.orbit.goalYaw += radians;
  }

  /** Flight progress 0…1 (0 when not flying). */
  get flightProgress(): number {
    return this.flight ? Math.min(1, this.flight.t / Math.max(this.flight.duration, 1e-9)) : 0;
  }

  /** Range readout: distance to the orbited point, else to the nearest surface. */
  get range(): { distance: number; label: string | null } {
    if (this.mode === 'orbit') {
      const id = this.orbit.targetId;
      return {
        distance: this.orbit.distance,
        label: id ? (this.targets.get(id)?.t.label ?? null) : null,
      };
    }
    return this.nearest
      ? { distance: this.nearest.distance, label: this.nearest.label }
      : { distance: this.referenceDistance, label: null };
  }

  get historyLength(): number {
    return this.history.length;
  }

  // --- commands ----------------------------------------------------------------

  /** A view orbiting a point of `frame` (the frame's target, if it has one, at its origin). */
  orbitView(
    frame: Frame,
    distance: number,
    yaw: number,
    pitch: number,
    point = new Vec3d(),
  ): ViewSnapshot {
    const target = [...this.targets.values()].find(
      (r) => r.frame === frame && point.length() === 0,
    );
    return {
      kind: 'orbit',
      frame,
      point: point.clone(),
      distance,
      yaw,
      pitch,
      minDistance: target ? this.minDistanceFor(target.t) : MIN_DISTANCE,
      targetId: target?.t.id ?? null,
    };
  }

  /**
   * Enter, follow or leave the region view. Entering remembers the current view;
   * leaving (null) flies back to it.
   */
  setRegion(view: RegionView | null): void {
    if (!view) {
      const r = this.region;
      if (!r) return;
      this.region = null;
      this.startFlight(r.saved);
      return;
    }
    if (!this.region) {
      const saved = this.flight ? this.flight.then : this.snapshot();
      this.flight = null;
      this.region = { saved, zoom: 1 };
    }
    if (this.mode !== 'orbit' || this.orbit.frame !== view.frame || this.orbit.targetId) {
      // start from where the camera is, so the move out is continuous
      const here = this.pose.clone();
      convertPose(this.graph, here, view.frame);
      const distance = Math.max(here.position.length(), MIN_DISTANCE);
      this.applySnapshot({
        kind: 'orbit',
        frame: view.frame,
        point: new Vec3d(),
        distance,
        ...yawPitchFromForward(forwardOf(here.orientation)),
        minDistance: MIN_DISTANCE,
        targetId: null,
      });
      this.startBlend(0.6);
    }
    this.orbit.goalLogDistance = Math.log(view.distance * this.region.zoom);
  }

  /** Orbit a point of `frame` instantly (presets, initial view). */
  setOrbit(frame: Frame, distance: number, yaw: number, pitch: number, point = new Vec3d()): void {
    this.region = null;
    this.applySnapshot(this.orbitView(frame, distance, yaw, pitch, point));
    this.flight = null;
    this.blend = null;
    this.prev.copy(this.pose);
  }

  /** Start a go-to flight to a target. Returns false for unknown targets. */
  flyTo(id: string): boolean {
    const r = this.targets.get(id);
    if (!r || !this.exists(id)) return false;
    this.pushHistory();
    this.region = null;
    this.startFlight({
      kind: 'orbit',
      frame: r.frame,
      point: new Vec3d(),
      distance: this.viewDistanceFor(r.t),
      yaw: NaN, // derived from the travel direction on arrival
      pitch: NaN,
      minDistance: this.minDistanceFor(r.t),
      targetId: id,
    });
    return true;
  }

  /** Fly back to the previous view. Returns false when the history is empty. */
  back(): boolean {
    const v = this.history.pop();
    if (!v) return false;
    this.region = null;
    this.startFlight(v);
    return true;
  }

  /** Fly to a stored view (e.g. home) without touching the history order. */
  flyToView(v: ViewSnapshot): void {
    this.pushHistory();
    this.region = null;
    this.startFlight(v);
  }

  toggleFly(): void {
    if (this.region) return;
    if (this.mode === 'flight') this.interrupt();
    if (this.mode === 'fly') {
      // orbit the point in front of the camera
      const f = forwardOf(this.pose.orientation);
      const d = this.referenceDistance;
      const point = this.pose.position.clone().add(f.clone().scale(d));
      this.startBlend(0.4);
      this.applySnapshot({
        kind: 'orbit',
        frame: this.pose.frame,
        point,
        distance: d,
        ...yawPitchFromForward(f),
        minDistance: MIN_DISTANCE,
        targetId: null,
      });
    } else {
      this.mode = 'fly';
      this.flyVel.set(0, 0, 0);
    }
  }

  // --- frame update ------------------------------------------------------------

  update(dt: number, input: NavInput): void {
    this.prev.copy(this.pose);
    this.measureTargets();

    const moving = input.moveX !== 0 || input.moveY !== 0 || input.moveZ !== 0;
    if (this.mode === 'flight' && input.active) this.interrupt();
    if (this.region && input.zoom !== 0) {
      this.region.zoom = clamp(this.region.zoom * Math.exp(-input.zoom * ZOOM_STEP), 0.05, 4);
      input = { ...input, zoom: 0 };
    }
    if (moving && this.mode === 'orbit' && !this.region) {
      this.mode = 'fly';
      this.flyVel.set(0, 0, 0);
    }

    if (this.mode === 'orbit') this.updateOrbit(dt, input);
    else if (this.mode === 'fly') this.updateFly(dt, input);
    else this.updateFlight(dt);

    this.keepOutOfSurfaces();
    const from = reparent(this.graph, this.pose, this.flyVel);
    if (from) {
      this.lastReparent = { from: from.id, to: this.pose.frame.id };
      this.reparentCount++;
    }
    this.applyBlend(dt);
    this.measureTargets();
    this.measureSpeed(dt);
  }

  // --- orbit -------------------------------------------------------------------

  private updateOrbit(dt: number, input: NavInput): void {
    const o = this.orbit;
    const rx = -input.dragX * ROTATE_SPEED;
    const ry = input.dragY * ROTATE_SPEED;
    if (input.dragging) {
      // velocity estimate for inertia after release
      const k = 1 - Math.exp(-dt * 30);
      o.yawVel += (rx / Math.max(dt, 1e-3) - o.yawVel) * k;
      o.pitchVel += (ry / Math.max(dt, 1e-3) - o.pitchVel) * k;
      o.goalYaw += rx;
      o.goalPitch += ry;
    } else {
      o.goalYaw += o.yawVel * dt;
      o.goalPitch += o.pitchVel * dt;
      const decay = Math.exp(-dt * 4);
      o.yawVel *= decay;
      o.pitchVel *= decay;
    }
    o.goalPitch = clamp(o.goalPitch, -PITCH_LIMIT, PITCH_LIMIT);
    if (input.zoom !== 0) {
      o.goalLogDistance = clamp(
        o.goalLogDistance - input.zoom * ZOOM_STEP,
        Math.log(o.minDistance),
        Math.log(MAX_DISTANCE),
      );
    }
    const k = 1 - Math.exp(-dt * 10); // frame-rate independent easing
    o.yaw += (o.goalYaw - o.yaw) * k;
    o.pitch += (o.goalPitch - o.pitch) * k;
    const logD = Math.log(o.distance);
    o.distance = Math.max(o.minDistance, Math.exp(logD + (o.goalLogDistance - logD) * k));
    this.writeOrbitPose();
  }

  /** Pose from the orbit state (in the orbit frame; re-parenting follows). */
  private writeOrbitPose(): void {
    const o = this.orbit;
    const cp = Math.cos(o.pitch);
    const dir = new Vec3d(cp * Math.sin(o.yaw), Math.sin(o.pitch), cp * Math.cos(o.yaw));
    this.pose.frame = o.frame;
    this.pose.position.copy(o.point).add(dir.clone().scale(o.distance));
    lookRotation(dir.scale(-1), UP, this.pose.orientation);
  }

  // --- free fly ----------------------------------------------------------------

  private updateFly(dt: number, input: NavInput): void {
    const q = this.pose.orientation;
    if (input.dragX !== 0 || input.dragY !== 0) {
      const yaw = new Quaternion().setFromAxisAngle(Y_AXIS, -input.dragX * ROTATE_SPEED * 0.6);
      const pitch = new Quaternion().setFromAxisAngle(X_AXIS, -input.dragY * ROTATE_SPEED * 0.6);
      q.multiply(yaw).multiply(pitch).normalize();
    }
    const ref = this.referenceDistance;
    const speed = FLY_SPEED * ref * (input.boost ? BOOST : 1);
    const want = cameraToFrame(q, input.moveX, input.moveY, -input.moveZ).scale(speed);
    const k = 1 - Math.exp(-dt / 0.2);
    this.flyVel.set(
      this.flyVel.x + (want.x - this.flyVel.x) * k,
      this.flyVel.y + (want.y - this.flyVel.y) * k,
      this.flyVel.z + (want.z - this.flyVel.z) * k,
    );
    const cap = FLY_SPEED * BOOST * ref;
    const v = this.flyVel.length();
    if (v > cap) this.flyVel.scale(cap / v);
    const step = this.flyVel.clone().scale(dt);
    // wheel: dolly along the view in steps relative to the reference distance
    this.pendingDolly += input.zoom;
    const used = this.pendingDolly * (1 - Math.exp(-dt * 12));
    this.pendingDolly -= used;
    if (Math.abs(this.pendingDolly) < 1e-4) this.pendingDolly = 0;
    if (used !== 0) {
      const dist =
        used > 0
          ? ref * (1 - Math.exp(-ZOOM_STEP * used))
          : -ref * (Math.exp(ZOOM_STEP * -used) - 1);
      step.add(forwardOf(q).scale(dist));
    }
    const len = step.length();
    if (len > 0.5 * ref) step.scale((0.5 * ref) / len); // never jump through a surface
    this.pose.position.add(step);
  }

  // --- go-to flight --------------------------------------------------------------

  private startFlight(end: ViewSnapshot): void {
    if (this.mode === 'flight') this.interrupt();
    const pose = this.pose;
    const A = pose.frame;
    const f0 = forwardOf(pose.orientation);
    let c0: Vec3d;
    let d0: number;
    if (this.mode === 'orbit') {
      c0 = this.graph.transformPoint(this.orbit.point, this.orbit.frame, A);
      d0 = Math.max(c0.distanceTo(pose.position), MIN_DISTANCE);
    } else {
      d0 = this.referenceDistance;
      c0 = pose.position.clone().add(f0.clone().scale(d0));
    }

    let B: Frame;
    let c1: Vec3d;
    let d1: number;
    let f1: Vec3d | null = null;
    if (end.kind === 'orbit') {
      B = end.frame;
      c1 = end.point.clone();
      d1 = end.distance;
      if (Number.isFinite(end.yaw)) f1 = forwardFromYawPitch(end.yaw, end.pitch);
    } else {
      B = end.pose.frame;
      f1 = forwardOf(end.pose.orientation);
      d1 = Math.max(this.referenceDistanceAt(end.pose), MIN_DISTANCE);
      c1 = end.pose.position.clone().add(f1.clone().scale(d1));
    }

    const lit =
      end.kind === 'orbit' && !f1 ? this.targets.get(end.targetId ?? '')?.t.litFrom : null;
    if (lit && this.graph.has(lit)) {
      // look from the sunward side, turned a little so the night edge shows
      const away = c1.clone().sub(this.graph.transformPoint(new Vec3d(), this.graph.get(lit), B));
      if (normalize(away)) f1 = Mat3d.fromAxisAngle(0, 1, 0, 0.6).applyTo(away);
    }
    const c1A = this.graph.transformPoint(c1, B, A);
    const D = c1A.clone().sub(c0);
    const length = D.length();
    if (!f1) {
      // arrive looking along the travel direction (you approach from where you came)
      const dirA = D.clone();
      if (!normalize(dirA)) dirA.copy(f0);
      f1 = this.graph.rotationBetween(A, B).applyTo(dirA);
      normalize(f1);
    }
    const then: ViewSnapshot =
      end.kind === 'orbit' && !Number.isFinite(end.yaw)
        ? { ...end, ...yawPitchFromForward(f1) }
        : end;

    const path = planZoomPan(d0, d1, length);
    const duration = this.reducedMotion() ? 0 : flightDuration(path.S);
    this.flight = {
      startFrame: A,
      c0,
      f0,
      endFrame: B,
      c1,
      f1,
      length,
      path,
      duration,
      t: 0,
      then,
      cFrame: A,
      c: c0.clone(),
      f: f0.clone(),
      d: d0,
    };
    this.mode = 'flight';
    this.startBlend(Math.min(0.6, 0.3 * duration));
    if (duration === 0) {
      this.jumps++;
      this.finishFlight();
    }
  }

  private updateFlight(dt: number): void {
    const fl = this.flight;
    if (!fl) {
      this.mode = 'orbit';
      return;
    }
    fl.t += dt;
    if (fl.t >= fl.duration) {
      this.finishFlight();
      return;
    }
    const x = easeInOut(fl.t / fl.duration);
    const s = x * fl.path.S;
    const frac = fl.length > 0 ? fl.path.u(s) / fl.length : 0;
    const d = fl.path.w(s);
    const turn = easeInOut(Math.min(1, x / 0.5)); // face the travel direction early
    const g = this.graph;
    const A = fl.startFrame;
    const B = fl.endFrame;
    let frame: Frame;
    const c = new Vec3d();
    let f: Vec3d;
    let up: Vec3d;
    if (frac < 0.5) {
      frame = A;
      const c1A = g.transformPoint(fl.c1, B, A);
      c.copy(fl.c0).add(c1A.sub(fl.c0).scale(frac));
      const rBA = g.rotationBetween(B, A);
      f = slerpDir(fl.f0, rBA.applyTo(fl.f1), turn);
      up = slerpDir(UP, rBA.applyTo(UP), x);
    } else {
      frame = B;
      const c0B = g.transformPoint(fl.c0, A, B);
      c.copy(fl.c1).add(c0B.sub(fl.c1).scale(1 - frac));
      const rAB = g.rotationBetween(A, B);
      f = slerpDir(rAB.applyTo(fl.f0), fl.f1, turn);
      up = slerpDir(rAB.applyTo(UP), UP, x);
    }
    // Look down on the line while zoomed out, so the camera arcs up and over it
    // instead of backing straight through the start object (0 at both ends).
    const right = cross(f, up, new Vec3d());
    if (normalize(right)) rotateAbout(f, right, -FLIGHT_TILT * Math.sin(Math.PI * x));
    fl.cFrame = frame;
    fl.c.copy(c);
    fl.f.copy(f);
    fl.d = d;
    this.pose.frame = frame;
    this.pose.position.copy(c).sub(f.clone().scale(d));
    lookRotation(f, up, this.pose.orientation);
  }

  private finishFlight(): void {
    const fl = this.flight;
    if (!fl) return;
    this.flight = null;
    this.applySnapshot(fl.then);
  }

  /** User input during a flight: stay where we are, orbiting the current focus point. */
  private interrupt(): void {
    const fl = this.flight;
    this.flight = null;
    if (!fl) {
      this.mode = 'orbit';
      return;
    }
    this.startBlend(0.3);
    this.applySnapshot({
      kind: 'orbit',
      frame: fl.cFrame,
      point: fl.c.clone(),
      distance: fl.d,
      ...yawPitchFromForward(fl.f),
      minDistance: MIN_DISTANCE,
      targetId: null,
    });
  }

  // --- snapshots and history -------------------------------------------------------

  snapshot(): ViewSnapshot {
    if (this.mode === 'fly' || this.mode === 'flight')
      return { kind: 'fly', pose: this.pose.clone() };
    const o = this.orbit;
    return {
      kind: 'orbit',
      frame: o.frame,
      point: o.point.clone(),
      distance: o.distance,
      yaw: o.yaw,
      pitch: o.pitch,
      minDistance: o.minDistance,
      targetId: o.targetId,
    };
  }

  private pushHistory(): void {
    this.history.push(this.snapshot());
    if (this.history.length > HISTORY_MAX) this.history.shift();
  }

  private applySnapshot(v: ViewSnapshot): void {
    if (v.kind === 'fly') {
      this.pose.copy(v.pose);
      this.flyVel.set(0, 0, 0);
      this.mode = 'fly';
      return;
    }
    const pitch = clamp(v.pitch, -PITCH_LIMIT, PITCH_LIMIT);
    const distance = clamp(v.distance, v.minDistance, MAX_DISTANCE);
    this.orbit = {
      frame: v.frame,
      point: v.point.clone(),
      distance,
      goalLogDistance: Math.log(distance),
      yaw: v.yaw,
      pitch,
      goalYaw: v.yaw,
      goalPitch: pitch,
      yawVel: 0,
      pitchVel: 0,
      minDistance: v.minDistance,
      targetId: v.targetId,
    };
    this.mode = 'orbit';
    this.writeOrbitPose();
  }

  // --- helpers ---------------------------------------------------------------------

  private minDistanceFor(t: NavTarget): number {
    return t.solid ? t.radius * SURFACE_MARGIN * 1.03 : Math.max(t.radius * 1e-3, MIN_DISTANCE);
  }

  private viewDistanceFor(t: NavTarget): number {
    // object's angular radius ≈ 0.3 × half the vertical field of view
    return t.viewDistance ?? t.radius / Math.sin(0.3 * (this.fovY / 2));
  }

  private startBlend(duration: number): void {
    if (duration <= 0) {
      this.blend = null;
      return;
    }
    this.blend = { frame: this.pose.frame, q: this.pose.orientation.clone(), t: 0, duration };
  }

  private applyBlend(dt: number): void {
    const b = this.blend;
    if (!b) return;
    b.t += dt;
    if (b.t >= b.duration) {
      this.blend = null;
      return;
    }
    const from = quatFromMat3d(this.graph.rotationBetween(b.frame, this.pose.frame)).multiply(b.q);
    const e = easeInOut(b.t / b.duration);
    this.pose.orientation.copy(from.slerp(this.pose.orientation, e)).normalize();
  }

  /** Target origins in the camera frame. */
  private measureTargets(): void {
    let best: { id: string; label: string; distance: number } | null = null;
    let ref = Infinity;
    for (const [id, r] of this.targets) {
      if (!this.exists(id)) continue;
      const p = this.graph.transformPoint(new Vec3d(), r.frame, this.pose.frame);
      this.targetPos.set(id, p);
      const d = p.distanceTo(this.pose.position);
      const surface = surfaceDistance(r.t, d);
      if (surface < ref) {
        ref = surface;
        best = { id, label: r.t.label, distance: Math.max(0, d - r.t.radius) };
      }
    }
    this.nearest = best;
    if (this.mode === 'orbit') ref = Math.min(ref, this.orbit.distance);
    if (!Number.isFinite(ref)) ref = Math.max(this.pose.position.length(), MIN_DISTANCE);
    this.referenceDistance = Math.max(ref, MIN_DISTANCE);
  }

  private referenceDistanceAt(pose: Pose): number {
    let ref = Infinity;
    for (const r of this.targets.values()) {
      if (!this.exists(r.t.id)) continue;
      const p = this.graph.transformPoint(new Vec3d(), r.frame, pose.frame);
      ref = Math.min(ref, surfaceDistance(r.t, p.distanceTo(pose.position)));
    }
    return Number.isFinite(ref) ? ref : Math.max(pose.position.length(), MIN_DISTANCE);
  }

  /** Push the camera out of any solid body it got into. */
  private keepOutOfSurfaces(): void {
    for (const r of this.targets.values()) {
      if (!r.t.solid || !this.exists(r.t.id)) continue;
      const p = this.graph.transformPoint(new Vec3d(), r.frame, this.pose.frame);
      const rel = this.pose.position.clone().sub(p);
      const d = rel.length();
      const min = r.t.radius * SURFACE_MARGIN;
      if (d >= min) continue;
      if (!normalize(rel)) rel.copy(forwardOf(this.pose.orientation).scale(-1));
      this.pose.position.copy(p).add(rel.scale(min));
      this.flyVel.set(0, 0, 0);
    }
  }

  private measureSpeed(dt: number): void {
    if (dt <= 0) return;
    const p = this.prev.clone();
    try {
      convertPose(this.graph, p, this.pose.frame);
    } catch {
      return;
    }
    const v = p.position.distanceTo(this.pose.position) / dt;
    this.speed = Number.isFinite(v) ? v : 0;
  }
}

/** Distance that sets the scale of motion near a target. */
export function surfaceDistance(t: NavTarget, d: number): number {
  if (t.solid) return Math.max(d - t.radius, t.radius * 1e-3);
  // diffuse bodies (galaxies) can be entered: inside, the scale is a tenth of their size
  return Math.max(d - t.radius, 0.1 * t.radius);
}

function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x));
}

/** Orbit angles that put the camera on the far side of `forward` (looking along it at the focus). */
function yawPitchFromForward(f: Vec3d): { yaw: number; pitch: number } {
  const dir = f.clone().scale(-1); // focus → camera
  return { yaw: Math.atan2(dir.x, dir.z), pitch: Math.asin(clamp(dir.y, -1, 1)) };
}

function forwardFromYawPitch(yaw: number, pitch: number): Vec3d {
  const cp = Math.cos(pitch);
  return new Vec3d(-cp * Math.sin(yaw), -Math.sin(pitch), -cp * Math.cos(yaw));
}
