import { describe, expect, it } from 'vitest';
import { KILOPARSEC } from '@/core/units';
import { generateGalaxyStars } from './proceduralGalaxy';
import { applyDust, glowSprites, nebulaSprites } from './structure';

const opts = { count: 2000, seed: 5 };

describe('galaxy structure', () => {
  it('dust only dims', () => {
    const stars = generateGalaxyStars(opts);
    const before = Float32Array.from(stars.colors);
    applyDust(stars.positions, stars.colors, opts);
    let dimmed = 0;
    stars.colors.forEach((c, i) => {
      expect(c).toBeLessThanOrEqual(before[i]!);
      if (c < before[i]! * 0.7) dimmed++;
    });
    expect(dimmed).toBeGreaterThan(0);
  });

  it('sprites are finite, repeatable and inside the galaxy', () => {
    for (const make of [glowSprites, nebulaSprites]) {
      const s = make(500, opts);
      expect(s.positions).toEqual(make(500, opts).positions);
      for (let i = 0; i < 500; i++) {
        const R = Math.hypot(s.positions[i * 3]!, s.positions[i * 3 + 2]!);
        expect(R).toBeLessThan(20 * KILOPARSEC);
        expect(s.radius[i]!).toBeGreaterThan(0);
      }
    }
  });
});
