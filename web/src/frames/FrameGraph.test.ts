import { describe, expect, it } from 'vitest';
import { Mat3d, Similarity, Vec3d } from '@/core/math64';
import { CosmicTime } from '@/core/time';
import { createRng } from '@/core/random';
import { CameraSpace } from './CameraSpace';
import { FrameGraph, type Frame } from './FrameGraph';
import { gpuTransformF32, measurePrecision } from './precision';

/** Exact 90° rotations (entries 0/±1) keep float64 arithmetic exact. */
const RZ90 = new Mat3d(0, -1, 0, 1, 0, 0, 0, 0, 1);
const RX90 = new Mat3d(1, 0, 0, 0, 0, -1, 0, 1, 0);

/**
 * universe → far (~1e26 m, generic rotation) → system (2^67 m ≈ 4.8 kpc, RX90)
 *   → planet (2^37 m ≈ 0.9 AU) → probeA (2^24 m) and probeB (2^24−3, 0.5, 0; RZ90)
 * All translations below `far` are exactly representable, so expected values are exact.
 */
function buildDeepGraph() {
  const g = new FrameGraph();
  const far = g.add({
    id: 'far',
    toParent: new Similarity(
      Mat3d.fromAxisAngle(1, 2, 3, 0.7),
      1,
      new Vec3d(6.1e25, 4.3e25, -5.9e25),
    ),
  });
  const system = g.add(
    { id: 'system', toParent: new Similarity(RX90, 1, new Vec3d(2 ** 67, 0, 2 ** 60)) },
    far,
  );
  const planet = g.add(
    { id: 'planet', toParent: new Similarity(Mat3d.identity(), 1, new Vec3d(2 ** 37, 2 ** 30, 0)) },
    system,
  );
  const probeA = g.add(
    { id: 'probeA', toParent: new Similarity(Mat3d.identity(), 1, new Vec3d(2 ** 24, 0, 0)) },
    planet,
  );
  const probeB = g.add(
    { id: 'probeB', toParent: new Similarity(RZ90, 1, new Vec3d(2 ** 24 - 3, 0.5, 0)) },
    planet,
  );
  return { g, far, system, planet, probeA, probeB };
}

const V = new Vec3d(0.5, 0.5, 0.5);

describe('FrameGraph structure', () => {
  it('finds the lowest common ancestor across distinct branches', () => {
    const { g, far, planet, probeA, probeB } = buildDeepGraph();
    expect(g.lowestCommonAncestor(probeA, probeB)).toBe(planet);
    expect(g.lowestCommonAncestor(probeA, far)).toBe(far);
    const other = g.add({ id: 'other' });
    expect(g.lowestCommonAncestor(probeA, other)).toBe(g.root);
  });

  it('removes frames (recursively on request) and emits events', () => {
    const { g, system, planet } = buildDeepGraph();
    const events: string[] = [];
    g.subscribe((e) => events.push(`${e.type}:${e.frame.id}`));
    expect(() => g.remove(planet)).toThrow(/children/);
    expect(() => g.remove(g.root)).toThrow();
    g.remove(planet, { recursive: true });
    expect(g.has('planet') || g.has('probeA') || g.has('probeB')).toBe(false);
    expect(system.children).toHaveLength(0);
    expect(events).toEqual(['removed:probeA', 'removed:probeB', 'removed:planet']);
  });

  it('reports metres per unit and metric frames, incl. time-dependent scale', () => {
    const g = new FrameGraph();
    const comoving = g.add({
      id: 'comoving',
      evaluate: (ctx, t) => {
        t.scale = ctx.scaleFactor * 1000;
      },
    });
    const child = g.add({ id: 'child' }, comoving);
    g.update({ time: CosmicTime.fromSinceEpoch(0, 1), timeYears: 0, scaleFactor: 0.5 });
    expect(g.metersPerUnit(child)).toBe(500);
    expect(g.isMetric(child)).toBe(false);
    expect(g.isMetric(g.root)).toBe(true);
    expect(g.transformPoint(new Vec3d(10, 0, 0), comoving, g.root).x).toBe(5000);
  });

  it('gives the rotation between frames for re-parenting directions', () => {
    const { g, planet, probeB } = buildDeepGraph();
    const r = g.rotationBetween(probeB, planet);
    const d = r.applyTo(new Vec3d(1, 0, 0));
    expect(d).toEqual(new Vec3d(0, 1, 0));
  });
});

describe('precision (acceptance criterion 1.4) — exact expected values', () => {
  it('camera in a sibling frame: exact float64 composition, < 1 µm on the GPU', () => {
    const { g, probeA, probeB } = buildDeepGraph();
    const cam = new Vec3d(0, 0, 3);
    // planet coords: vertex = (2^24 + .5, .5, .5); minus probeB origin = (3.5, 0, .5);
    // rotate by RZ90ᵀ → (0, −3.5, .5); minus camera (0, 0, 3) → (0, −3.5, −2.5)
    const exact = new Vec3d(0, -3.5, -2.5);

    const cs = new CameraSpace();
    cs.update(g, probeB, cam);
    const mv = cs.modelView(probeA, new Similarity());
    expect(mv.apply(V)).toEqual(exact); // float64 path through CameraSpace: exact
    expect(gpuTransformF32(mv, V).distanceTo(exact)).toBeLessThan(1e-6);

    const r = measurePrecision(g, probeA, V, probeB, cam); // independent LCA path
    expect(r.floatingOriginError).toBeLessThan(1e-6);
    expect(r.distance).toBeCloseTo(exact.length(), 12);
    // a single float32 root coordinate cannot even separate camera and object
    expect(r.naiveGlobalError / r.distance).toBeGreaterThan(0.5);
  });

  it('camera in the parent frame (~0.9 AU from its origin): < 1 µm', () => {
    const { g, planet, probeA } = buildDeepGraph();
    const cam = new Vec3d(2 ** 24, 0, 3);
    const exact = new Vec3d(0.5, 0.5, -2.5);
    const cs = new CameraSpace();
    cs.update(g, planet, cam);
    const mv = cs.modelView(probeA, new Similarity());
    expect(mv.apply(V)).toEqual(exact);
    expect(gpuTransformF32(mv, V).distanceTo(exact)).toBeLessThan(1e-6);
  });

  it('distances are metres, measured to frame origins', () => {
    const { g, planet, probeA, probeB } = buildDeepGraph();
    const cs = new CameraSpace();
    cs.update(g, probeB, new Vec3d(0, 0, 0));
    expect(cs.distanceTo(probeA)).toBeCloseTo(Math.hypot(3, 0.5), 12);
    expect(cs.distanceTo(planet)).toBeCloseTo(Math.hypot(2 ** 24 - 3, 0.5), 3);
    expect(cs.metersPerUnit(probeA)).toBe(1);
  });
});

describe('CameraSpace agrees with LCA composition on a random graph', () => {
  it('matches graph.relative for every frame and camera position', () => {
    const rng = createRng(1234);
    const g = new FrameGraph();
    const frames: Frame[] = [g.root];
    for (let i = 0; i < 80; i++) {
      const parent = frames[Math.floor(rng() * frames.length)]!;
      const mag = 10 ** (rng() * 20);
      frames.push(
        g.add(
          {
            id: `f${i}`,
            toParent: new Similarity(
              Mat3d.fromAxisAngle(rng() - 0.5, rng() - 0.5, rng() - 0.5, rng() * 6),
              rng() < 0.2 ? 10 ** (rng() * 6 - 3) : 1,
              new Vec3d((rng() - 0.5) * mag, (rng() - 0.5) * mag, (rng() - 0.5) * mag),
            ),
          },
          parent,
        ),
      );
    }
    const cs = new CameraSpace();
    const mv = new Similarity();
    for (let trial = 0; trial < 10; trial++) {
      const camFrame = frames[Math.floor(rng() * frames.length)]!;
      const cam = new Vec3d(rng(), rng(), rng());
      cs.update(g, camFrame, cam);
      for (const f of frames) {
        cs.modelView(f, mv);
        const ref = g.relative(f, camFrame);
        ref.translation.sub(cam);
        const scaleTol = 1e-12 * Math.abs(ref.scale);
        expect(Math.abs(mv.scale - ref.scale)).toBeLessThanOrEqual(scaleTol);
        expect(Math.abs(mv.rotation.m01 - ref.rotation.m01)).toBeLessThan(1e-12);
        // translation agreement relative to the magnitudes involved (cancellation bound)
        const tol = 1e-12 * (ref.translation.length() + 1e21);
        expect(mv.translation.distanceTo(ref.translation)).toBeLessThan(tol);
      }
    }
  });
});
