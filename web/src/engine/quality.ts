/**
 * Quality tiers and the automatic quality governor (Phase 3.5).
 *
 * The governor watches frame times and steps the tier down after sustained slow
 * frames, and back up after sustained headroom, with a cooldown after each
 * change (criterion 3.E). It is pure and time-driven so it can be unit-tested
 * with simulated frame-time series.
 *
 * Headroom on a vsync-locked display: frame intervals never drop below the
 * refresh period (16.7 ms at 60 Hz, 13.3 ms at 75 Hz), so "faster than X ms"
 * alone can never fire. A frame therefore also counts as fast when the smoothed
 * interval sits at the best interval seen so far (≈ the refresh period). GPU
 * timer queries would be better but are often unavailable (ANGLE/D3D11). Each
 * step down doubles the wait before the next step up (cap ×8), so a tier that
 * can't hold vsync does not flap. The first seconds (shader compiles) and the
 * seconds after a tab returns are ignored.
 */

export type QualityTier = 'low' | 'medium' | 'high';
export type QualityMode = 'auto' | QualityTier;

export interface QualitySettings {
  tier: QualityTier;
  /** Upper bound for devicePixelRatio. */
  maxPixelRatio: number;
  /** Bloom on/off and its strength scale. */
  bloom: boolean;
  /** Fraction of a layer's particle budget to draw (brightest first). */
  particleFraction: number;
  /** MSAA samples on the HDR target. */
  msaa: number;
}

export const QUALITY: Record<QualityTier, QualitySettings> = {
  high: { tier: 'high', maxPixelRatio: 2, bloom: true, particleFraction: 1, msaa: 4 },
  medium: { tier: 'medium', maxPixelRatio: 1.25, bloom: true, particleFraction: 0.6, msaa: 0 },
  low: { tier: 'low', maxPixelRatio: 0.75, bloom: false, particleFraction: 0.3, msaa: 0 },
};

const ORDER: readonly QualityTier[] = ['low', 'medium', 'high'];

export interface GovernorOptions {
  /** Frame time (ms) above which frames count as slow. */
  slowMs?: number;
  /** Frame time (ms) below which frames always count as fast. */
  fastMs?: number;
  /** Seconds of sustained slowness before stepping down. */
  downAfterS?: number;
  /** Seconds of sustained headroom before stepping up (before back-off). */
  upAfterS?: number;
  /** Seconds after any change during which no further change happens. */
  cooldownS?: number;
  /** Smoothing time constant (s) for the frame-time average. */
  smoothingS?: number;
  /** Seconds ignored at start and after warmUp() (shader compiles, tab return). */
  warmupS?: number;
  /** Within this fraction of the best interval seen, frames count as vsync-locked. */
  vsyncTolerance?: number;
}

export class QualityGovernor {
  tier: QualityTier;
  private avgMs = 16.7;
  private bestMs = Infinity;
  private slowFor = 0;
  private fastFor = 0;
  private cooldown = 0;
  private warm: number;
  private upBackoff = 1;
  private readonly o: Required<GovernorOptions>;

  constructor(initial: QualityTier = 'high', opts: GovernorOptions = {}) {
    this.tier = initial;
    this.o = {
      slowMs: opts.slowMs ?? 20,
      fastMs: opts.fastMs ?? 12,
      downAfterS: opts.downAfterS ?? 2,
      upAfterS: opts.upAfterS ?? 6,
      cooldownS: opts.cooldownS ?? 4,
      smoothingS: opts.smoothingS ?? 0.5,
      warmupS: opts.warmupS ?? 3,
      vsyncTolerance: opts.vsyncTolerance ?? 0.06,
    };
    this.warm = this.o.warmupS;
  }

  /** Smoothed frame time in ms. */
  get averageMs(): number {
    return this.avgMs;
  }

  /** Ignore the next warm-up period (call when the tab becomes visible again). */
  warmUp(): void {
    this.warm = this.o.warmupS;
    this.slowFor = 0;
    this.fastFor = 0;
  }

  /**
   * Feed one frame. Returns the new tier if it changed, otherwise null.
   * @param frameMs real time since the previous frame, in ms
   */
  sample(frameMs: number): QualityTier | null {
    if (!(frameMs > 0) || frameMs > 1000) return null; // ignore tab switches / hitches
    const dt = frameMs / 1000;
    if (this.warm > 0) {
      this.warm -= dt;
      if (this.warm <= 0) this.avgMs = frameMs; // start the average fresh
      return null;
    }
    const k = 1 - Math.exp(-dt / this.o.smoothingS);
    this.avgMs += (frameMs - this.avgMs) * k;
    this.bestMs = Math.min(this.bestMs, this.avgMs);

    if (this.cooldown > 0) {
      this.cooldown -= dt;
      return null;
    }
    const slow = this.avgMs > this.o.slowMs;
    const vsyncLocked = this.avgMs <= this.bestMs * (1 + this.o.vsyncTolerance);
    const fast = !slow && (this.avgMs < this.o.fastMs || vsyncLocked);
    this.slowFor = slow ? this.slowFor + dt : 0;
    this.fastFor = fast ? this.fastFor + dt : 0;

    const i = ORDER.indexOf(this.tier);
    if (this.slowFor >= this.o.downAfterS && i > 0) {
      this.upBackoff = Math.min(this.upBackoff * 2, 8);
      return this.change(ORDER[i - 1]!);
    }
    if (this.fastFor >= this.o.upAfterS * this.upBackoff && i < ORDER.length - 1) {
      return this.change(ORDER[i + 1]!);
    }
    return null;
  }

  private change(t: QualityTier): QualityTier {
    this.tier = t;
    this.slowFor = 0;
    this.fastFor = 0;
    this.cooldown = this.o.cooldownS;
    return t;
  }
}
