import { describe, expect, it } from 'vitest';
import { Quaternion, Vector3 } from 'three';
import { Mat3d, Similarity, Vec3d } from '@/core/math64';
import { FrameGraph } from '@/frames/FrameGraph';
import { bestFrame, convertPose, Pose, reparent } from './pose';

const KPC = 3.0857e19;
const PC = 3.0857e16;

function graph() {
  const g = new FrameGraph();
  g.add({ id: 'comoving', evaluate: (_c, t) => void (t.scale = 3e22) });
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
      influenceRadius: 100 * KPC,
    },
    lg,
  );
  return g;
}

describe('bestFrame', () => {
  it('descends into the deepest frame containing the point', () => {
    const g = graph();
    expect(bestFrame(g, g.root, new Vec3d(0, 0, 0)).id).toBe('galaxy');
    const nearSun = g.transformPoint(new Vec3d(1e12, 0, 0), g.get('sun'), g.root);
    expect(bestFrame(g, g.root, nearSun).id).toBe('sun');
  });

  it('climbs out when the point leaves the influence sphere', () => {
    const g = graph();
    expect(bestFrame(g, g.get('sun'), new Vec3d(2 * PC, 0, 0)).id).toBe('galaxy');
    expect(bestFrame(g, g.get('sun'), new Vec3d(1e4 * KPC, 0, 0)).id).toBe('universe');
  });

  it('never picks a non-metric frame', () => {
    const g = graph();
    const f = bestFrame(g, g.get('comoving'), new Vec3d(1, 1, 1));
    expect(g.isMetric(f)).toBe(true);
  });
});

describe('reparent', () => {
  it('keeps the world position and orientation continuous (criterion 4.C)', () => {
    const g = graph();
    const sun = g.get('sun');
    // camera 0.49 pc from the Sun → moves to 0.51 pc: crosses out of the Sun frame
    for (const local of [new Vec3d(0.51 * PC, 0, 0), new Vec3d(3e11, -2e10, 7e10)]) {
      const pose = new Pose(
        sun,
        local.clone(),
        new Quaternion().setFromAxisAngle(new Vector3(0.2, 1, 0.1).normalize(), 0.7),
      );
      const worldBefore = g.transformPoint(pose.position, pose.frame, g.root);
      const q0 = pose.orientation.clone();
      const vel = new Vec3d(1, 2, 3);
      reparent(g, pose, vel);
      // force a frame change for the second case as well
      if (pose.frame === sun) convertPose(g, pose, g.get('galaxy'), vel);
      const worldAfter = g.transformPoint(pose.position, pose.frame, g.root);
      const rel = worldAfter.distanceTo(worldBefore) / worldBefore.length();
      expect(rel).toBeLessThan(1e-9);
      // the direction the camera looks in, in root axes, is unchanged
      const dirIn = (q: Quaternion, f: typeof sun) => {
        const v = new Vector3(0, 0, -1).applyQuaternion(q);
        return g.rotationBetween(f, g.root).applyTo(new Vec3d(v.x, v.y, v.z));
      };
      const a = dirIn(q0, sun);
      const b = dirIn(pose.orientation, pose.frame);
      expect(a.distanceTo(b)).toBeLessThan(1e-12);
      expect(vel.length()).toBeCloseTo(Math.hypot(1, 2, 3), 12);
    }
  });

  it('returns null when the frame does not change', () => {
    const g = graph();
    const pose = new Pose(g.get('sun'), new Vec3d(1e11, 0, 0));
    expect(reparent(g, pose)).toBeNull();
  });
});
