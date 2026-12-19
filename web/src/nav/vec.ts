/**
 * Small float64 vector/rotation helpers for navigation. Positions use `Vec3d`
 * (float64); orientations use Three's `Quaternion` (JS numbers are float64 too,
 * and orientation needs no extra range).
 *
 * Camera convention (as Three.js): the camera looks along its local −Z, with +Y
 * up and +X right. An orientation maps camera axes into frame axes.
 */

import { Matrix4, Quaternion, Vector3 } from 'three';
import { Vec3d, type Mat3d } from '@/core/math64';

export function dot(a: Vec3d, b: Vec3d): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function cross(a: Vec3d, b: Vec3d, out = new Vec3d()): Vec3d {
  return out.set(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
}

/** Normalise in place; returns false (and leaves v unchanged) for a zero vector. */
export function normalize(v: Vec3d): boolean {
  const n = v.length();
  if (!(n > 0) || !Number.isFinite(n)) return false;
  v.scale(1 / n);
  return true;
}

/** Rotate v about a unit axis by `angle` (Rodrigues), in place. */
export function rotateAbout(v: Vec3d, axis: Vec3d, angle: number): Vec3d {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const d = dot(axis, v) * (1 - c);
  const cx = axis.y * v.z - axis.z * v.y;
  const cy = axis.z * v.x - axis.x * v.z;
  const cz = axis.x * v.y - axis.y * v.x;
  return v.set(
    v.x * c + cx * s + axis.x * d,
    v.y * c + cy * s + axis.y * d,
    v.z * c + cz * s + axis.z * d,
  );
}

/** Any unit vector perpendicular to the unit vector v. */
export function perpendicular(v: Vec3d, out = new Vec3d()): Vec3d {
  const a = Math.abs(v.x) < 0.9 ? new Vec3d(1, 0, 0) : new Vec3d(0, 1, 0);
  cross(v, a, out);
  normalize(out);
  return out;
}

/** Spherical interpolation between unit vectors (handles parallel and opposite). */
export function slerpDir(a: Vec3d, b: Vec3d, t: number, out = new Vec3d()): Vec3d {
  const d = Math.min(1, Math.max(-1, dot(a, b)));
  const angle = Math.acos(d);
  if (angle < 1e-9) return out.copy(b);
  let axis = cross(a, b, new Vec3d());
  if (!normalize(axis)) axis = perpendicular(a); // opposite vectors: any axis works
  return rotateAbout(out.copy(a), axis, angle * t);
}

/**
 * Orientation looking along `forward` (unit) with `up` as the up hint. Falls back
 * to a perpendicular up when forward and up are (nearly) parallel.
 */
export function lookRotation(forward: Vec3d, up: Vec3d, out = new Quaternion()): Quaternion {
  const right = cross(forward, up, new Vec3d());
  if (right.length() < 1e-9) cross(forward, perpendicular(forward), right);
  normalize(right);
  const u = cross(right, forward, new Vec3d());
  // columns: camera +X = right, +Y = up, +Z = −forward
  const m = new Matrix4().set(
    right.x, u.x, -forward.x, 0,
    right.y, u.y, -forward.y, 0,
    right.z, u.z, -forward.z, 0,
    0, 0, 0, 1,
  ); // prettier-ignore
  return out.setFromRotationMatrix(m);
}

const V = new Vector3();

/** Camera forward (−Z) in frame axes. */
export function forwardOf(q: Quaternion, out = new Vec3d()): Vec3d {
  V.set(0, 0, -1).applyQuaternion(q);
  return out.set(V.x, V.y, V.z);
}

/** Camera right (+X) in frame axes. */
export function rightOf(q: Quaternion, out = new Vec3d()): Vec3d {
  V.set(1, 0, 0).applyQuaternion(q);
  return out.set(V.x, V.y, V.z);
}

/** A direction expressed in camera axes, in frame axes. */
export function cameraToFrame(q: Quaternion, x: number, y: number, z: number, out = new Vec3d()) {
  V.set(x, y, z).applyQuaternion(q);
  return out.set(V.x, V.y, V.z);
}

/** Quaternion of a pure rotation matrix. */
export function quatFromMat3d(m: Mat3d, out = new Quaternion()): Quaternion {
  const r = new Matrix4().set(
    m.m00, m.m01, m.m02, 0,
    m.m10, m.m11, m.m12, 0,
    m.m20, m.m21, m.m22, 0,
    0, 0, 0, 1,
  ); // prettier-ignore
  return out.setFromRotationMatrix(r);
}
