import { describe, expect, it } from 'vitest';
import { Mat3d, Similarity, Vec3d } from '@/core/math64';
import { CosmicTime } from '@/core/time';
import { FrameGraph } from '@/frames/FrameGraph';
import { Navigation, FLY_SPEED } from './Navigation';
import { emptyInput, type NavInput, type NavTarget } from './types';
import { FLIGHT_MAX_S, FLIGHT_MIN_S } from './zoomPan';

const KPC = 3.0857e19;
const PC = 3.0857e16;
const SUN_R = 6.957e8;
const DT = 1 / 60;

function scene() {
  const g = new FrameGraph();
  const lg = g.add({
    id: 'lg',
    toParent: new Similarity(Mat3d.fromAxisAngle(1, 0, 0.3, 0.35)),
    influenceRadius: 1.5e3 * KPC,
  });
  const gal = g.add({ id: 'galaxy', influenceRadius: 100 * KPC }, lg);
  g.add(
    {
      id: 'sun',
      toParent: new Similarity(Mat3d.identity(), 1, new Vec3d(8.2 * KPC, 20 * PC, 0)),
      influenceRadius: 0.5 * PC,
    },
    gal,
  );
  g.add(
    {
      id: 'm31',
      toParent: new Similarity(
        Mat3d.fromAxisAngle(0, 0, 1, 1.2),
        1,
        new Vec3d(-400 * KPC, -200 * KPC, 600 * KPC),
      ),
      influenceRadius: 300 * KPC,
    },
    lg,
  );
  g.add(
    {
      id: 'planet',
      toParent: new Similarity(Mat3d.identity(), 1, new Vec3d(1e9, 0, 0)),
      influenceRadius: 1e9,
    },
    g.get('sun'),
  );
  const targets: NavTarget[] = [
    {
      id: 'sun',
      label: 'Sun',
      frame: 'sun',
      radius: SUN_R,
      solid: true,
      markerRange: [0, Infinity],
    },
    {
      id: 'milky-way',
      label: 'Milky Way',
      frame: 'galaxy',
      radius: 15 * KPC,
      solid: false,
      markerRange: [0, Infinity],
    },
    {
      id: 'm31',
      label: 'M31',
      frame: 'm31',
      radius: 22 * KPC,
      solid: false,
      markerRange: [0, Infinity],
    },
    {
      id: 'planet',
      label: 'Planet',
      frame: 'planet',
      radius: 1e7,
      solid: true,
      markerRange: [0, Infinity],
    },
  ];
  return { g, nav: new Navigation(g, targets) };
}

const input = (p: Partial<NavInput> = {}): NavInput => ({ ...emptyInput(), ...p });
const worldPos = (g: FrameGraph, nav: Navigation) =>
  g.transformPoint(nav.pose.position, nav.pose.frame, g.root);
const distTo = (g: FrameGraph, nav: Navigation, frame: string) =>
  g.transformPoint(new Vec3d(), g.get(frame), nav.pose.frame).distanceTo(nav.pose.position);

describe('orbit', () => {
  it('holds perfectly still when idle (criterion 4.B)', () => {
    const { g, nav } = scene();
    nav.setOrbit(g.get('sun'), 12 * SUN_R, 0.4, 0.2);
    for (let i = 0; i < 30; i++) nav.update(DT, input());
    const p = nav.pose.position.clone();
    const q = nav.pose.orientation.clone();
    for (let i = 0; i < 30; i++) nav.update(DT, input());
    expect(nav.pose.position).toEqual(p);
    expect(nav.pose.orientation.equals(q)).toBe(true);
  });

  it('cannot zoom into a solid body (criterion 4.E)', () => {
    const { g, nav } = scene();
    nav.setOrbit(g.get('sun'), 3 * SUN_R, 0, 0);
    for (let i = 0; i < 200; i++) nav.update(DT, input({ zoom: 5, active: true }));
    expect(distTo(g, nav, 'sun')).toBeGreaterThan(SUN_R * 1.02);
  });

  it('keeps turning briefly after a drag is released (inertia)', () => {
    const { g, nav } = scene();
    nav.setOrbit(g.get('sun'), 12 * SUN_R, 0, 0);
    for (let i = 0; i < 10; i++) nav.update(DT, input({ dragX: 10, dragging: true, active: true }));
    const a = nav.pose.position.clone();
    for (let i = 0; i < 20; i++) nav.update(DT, input());
    expect(nav.pose.position.distanceTo(a)).toBeGreaterThan(0);
  });
});

describe('free fly', () => {
  /** Seconds to fly straight from 10 r to 2 r of a body's centre... surface distance 9r → 1r. */
  function approachTime(id: 'planet' | 'sun', r: number): number {
    const { g, nav } = scene();
    nav.setOrbit(g.get(id), 10 * r, 0, 0);
    nav.update(DT, input());
    let t = 0;
    while (distTo(g, nav, id) > 2 * r && t < 60) {
      nav.update(DT, input({ moveZ: 1, active: true }));
      t += DT;
    }
    return t;
  }

  it('takes the same time to approach bodies of any size (criterion 4.D)', () => {
    const small = approachTime('planet', 1e7);
    const big = approachTime('sun', SUN_R);
    expect(small).toBeGreaterThan(0.5);
    expect(Math.max(small, big) / Math.min(small, big)).toBeLessThan(2);
    // ≈ ln((10−1)/(2−1))/k plus the acceleration lag
    expect(small).toBeLessThan((Math.log(9) / FLY_SPEED) * 2);
  });

  it('never enters a solid body, even at full boost (criterion 4.E)', () => {
    const { g, nav } = scene();
    nav.setOrbit(g.get('sun'), 5 * SUN_R, 0, 0);
    nav.update(DT, input());
    for (let i = 0; i < 1200; i++) {
      nav.update(DT, input({ moveZ: 1, boost: true, active: true }));
      expect(distTo(g, nav, 'sun')).toBeGreaterThanOrEqual(SUN_R * 1.0199);
    }
  });
});

describe('go-to', () => {
  /**
   * Fly and record each frame's movement relative to the scale of the view
   * (camera distance to the nearer of the two ends).
   */
  function flyAndRecord(nav: Navigation, g: FrameGraph, from: string, id: string, to: string) {
    expect(nav.flyTo(id)).toBe(true);
    const steps: number[] = [];
    let t = 0;
    const scale = () => Math.min(distTo(g, nav, from), distTo(g, nav, to));
    let prev = worldPos(g, nav);
    let prevScale = scale();
    while (nav.mode === 'flight' && t < 10) {
      nav.update(DT, input());
      t += DT;
      const p = worldPos(g, nav);
      steps.push(p.distanceTo(prev) / prevScale);
      prev = p;
      prevScale = scale();
    }
    return { t, steps };
  }

  it('flies Sun → galaxy → M31 within 10 s, smoothly, and arrives framed (criterion 4.A)', () => {
    const { g, nav } = scene();
    nav.setOrbit(g.get('sun'), 12 * SUN_R, 0.4, 0.15);
    nav.update(DT, input());
    const a = flyAndRecord(nav, g, 'sun', 'milky-way', 'galaxy');
    const b = flyAndRecord(nav, g, 'galaxy', 'm31', 'm31');
    expect(a.t + b.t).toBeLessThan(10);
    for (const r of [a, b]) {
      expect(r.t).toBeGreaterThanOrEqual(FLIGHT_MIN_S - DT);
      expect(r.t).toBeLessThanOrEqual(FLIGHT_MAX_S + DT);
    }
    expect(nav.mode).toBe('orbit');
    expect(nav.focusId).toBe('m31');
    expect(nav.pose.frame.id).toBe('m31'); // re-parented on arrival
    // no single frame jumps further than the local scale of the scene
    const worst = Math.max(...a.steps, ...b.steps);
    expect(worst).toBeLessThan(0.25);
  });

  it('is interrupted by input within one frame (criterion 4.F)', () => {
    const { g, nav } = scene();
    nav.setOrbit(g.get('sun'), 12 * SUN_R, 0, 0);
    nav.update(DT, input());
    nav.flyTo('m31');
    for (let i = 0; i < 60; i++) nav.update(DT, input());
    const before = worldPos(g, nav);
    nav.update(DT, input({ dragX: 1, dragging: true, active: true }));
    expect(nav.mode).toBe('orbit');
    // stays where it was (no jump when taking over)
    expect(worldPos(g, nav).distanceTo(before) / nav.referenceDistance).toBeLessThan(0.05);
  });

  it('goes back to the previous view', () => {
    const { g, nav } = scene();
    nav.setOrbit(g.get('sun'), 12 * SUN_R, 0.4, 0.15);
    nav.update(DT, input());
    const start = worldPos(g, nav);
    flyAndRecord(nav, g, 'sun', 'm31', 'm31');
    expect(nav.back()).toBe(true);
    let t = 0;
    while (nav.mode === 'flight' && t < 10) {
      nav.update(DT, input());
      t += DT;
    }
    expect(worldPos(g, nav).distanceTo(start) / (12 * SUN_R)).toBeLessThan(1e-3);
    expect(nav.focusId).toBe('sun');
    expect(nav.back()).toBe(false);
  });

  it('jumps instead of flying with reduced motion', () => {
    const { g } = scene();
    const nav = new Navigation(
      g,
      [{ id: 'sun', label: 'Sun', frame: 'sun', radius: SUN_R, solid: true, markerRange: [0, 1] }],
      {
        reducedMotion: () => true,
      },
    );
    nav.setOrbit(g.root, 1e22, 0, 0);
    nav.flyTo('sun');
    expect(nav.mode).toBe('orbit');
    expect(nav.jumps).toBe(1);
    nav.update(DT, input());
    expect(distTo(g, nav, 'sun')).toBeLessThan(20 * SUN_R);
  });

  it('rejects unknown targets', () => {
    expect(scene().nav.flyTo('nope')).toBe(false);
  });
});

describe('place and time (Phase 5.5)', () => {
  const setup = () => {
    let born = true;
    const graph = new FrameGraph({ id: 'universe', label: 'Universe' });
    graph.add({
      id: 'thing',
      label: 'Thing',
      toParent: new Similarity(Mat3d.identity(), 1, new Vec3d(1e12, 0, 0)),
    });
    graph.update({
      time: CosmicTime.fromSinceBigBang(1, 2),
      timeYears: 0,
      scaleFactor: 1,
    });
    const nav = new Navigation(
      graph,
      [
        {
          id: 'thing',
          label: 'Thing',
          frame: 'thing',
          radius: 1e9,
          solid: true,
          markerRange: [0, 1],
        },
      ],
      { exists: () => born },
    );
    nav.setOrbit(graph.get('thing'), 1e10, 0.4, 0.2);
    const run = (seconds: number) => {
      for (let i = 0; i < seconds * 60; i++) nav.update(1 / 60, emptyInput());
    };
    return { graph, nav, run, setBorn: (b: boolean) => (born = b) };
  };

  it('stands back while the target does not exist and returns afterwards', () => {
    const { graph, nav, run, setBorn } = setup();
    setBorn(false);
    expect(nav.flyTo('thing')).toBe(false);
    for (let i = 0; i < 300; i++) {
      nav.setRegion({ frame: graph.root, distance: 5e13 });
      nav.update(1 / 60, emptyInput());
    }
    expect(nav.inRegionView).toBe(true);
    expect(nav.intendedId).toBe('thing');
    expect(nav.pose.position.length()).toBeCloseTo(5e13, -10);
    setBorn(true);
    nav.setRegion(null);
    run(8);
    expect(nav.focusId).toBe('thing');
    expect(nav.range.distance).toBeCloseTo(1e10, -5);
  });
});
