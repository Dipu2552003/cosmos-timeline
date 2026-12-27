import { Quaternion } from 'three';
import { describe, expect, it } from 'vitest';
import { SHIPS, ShipView } from './ship';

const idle = { moveX: 0, moveY: 0, moveZ: 0, boost: false, warp: 0 };

describe('voyage ship', () => {
  it('every design builds, swaps and leans without going non-finite', () => {
    const view = new ShipView();
    view.setAspect(1.6);
    const orientation = new Quaternion();
    for (const { id } of SHIPS) {
      view.setModel(id);
      for (let i = 0; i < 120; i++) {
        view.update(1 / 60, { ...idle, moveX: 1, warp: i / 120, orientation });
      }
      expect(view.ship.rotation.z).toBeLessThan(-0.1);
      view.update(0, { ...idle, orientation });
      for (const v of [...view.ship.position.toArray(), view.ship.rotation.x]) {
        expect(Number.isFinite(v)).toBe(true);
      }
    }
    view.dispose();
  }, 60_000);
});
