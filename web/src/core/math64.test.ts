import { describe, expect, it } from 'vitest';
import { Mat3d, Similarity, Vec3d } from './math64';

describe('math64', () => {
  it('builds orthonormal rotations', () => {
    const r = Mat3d.fromAxisAngle(1, 2, 3, 0.7);
    const rt = r.clone().transpose();
    const i = new Mat3d().multiplyMatrices(r, rt);
    expect(i.m00).toBeCloseTo(1, 14);
    expect(i.m11).toBeCloseTo(1, 14);
    expect(i.m22).toBeCloseTo(1, 14);
    expect(i.m01).toBeCloseTo(0, 14);
  });

  it('applyTo does not mutate its input by default', () => {
    const v = new Vec3d(1, 2, 3);
    const out = Mat3d.fromAxisAngle(0, 0, 1, Math.PI / 2).applyTo(v);
    expect(v).toEqual(new Vec3d(1, 2, 3));
    expect(out.x).toBeCloseTo(-2, 14);
  });

  it('inverts similarities with rotation and scale', () => {
    const s = new Similarity(
      Mat3d.fromAxisAngle(1, -1, 2, 1.3),
      3.5e22,
      new Vec3d(1e25, -2e24, 7e23),
    );
    const inv = s.clone().invert();
    const p = new Vec3d(12.5, -3, 0.25);
    const back = inv.apply(s.apply(p));
    expect(back.distanceTo(p)).toBeLessThan(1e-9);
  });

  it('composes correctly when the output aliases an input', () => {
    const a = new Similarity(Mat3d.fromAxisAngle(0, 1, 0, 0.4), 2, new Vec3d(1, 2, 3));
    const b = new Similarity(Mat3d.fromAxisAngle(1, 0, 0, -0.9), 0.5, new Vec3d(-4, 5, 6));
    const p = new Vec3d(0.3, -0.7, 1.1);
    const expected = a.apply(b.apply(p));
    const viaB = b.clone();
    viaB.multiply(a, viaB);
    const viaA = a.clone();
    viaA.multiply(viaA, b);
    expect(viaB.apply(p).distanceTo(expected)).toBeLessThan(1e-14);
    expect(viaA.apply(p).distanceTo(expected)).toBeLessThan(1e-14);
  });

  it('invertOf works in place and out of place', () => {
    const s = new Similarity(Mat3d.fromAxisAngle(1, 1, 0, 0.3), 4, new Vec3d(5, 6, 7));
    const out = new Similarity().invertOf(s);
    const p = new Vec3d(1, 2, 3);
    expect(out.apply(s.apply(p)).distanceTo(p)).toBeLessThan(1e-14);
    expect(s.scale).toBe(4); // source untouched
  });
});
