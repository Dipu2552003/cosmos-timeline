/**
 * Reference cosmology: flat ΛCDM with radiation.
 *
 * Provides cosmic time t ↔ scale factor a ↔ redshift z, the Hubble rate H(a),
 * CMB temperature T(a) and the linear growth factor D(a).
 *
 * Method: the Friedmann equation H(a) = H0·E(a), E² = Ωr/a⁴ + Ωm/a³ + ΩΛ, is
 * integrated once at construction on a log-a grid (Gauss–Legendre per cell) to build
 * a monotonic t(a) table. Lookups use cubic Hermite interpolation with the exact
 * analytic derivative d ln t / d ln a = 1 / (t·H), plus Newton refinement for the
 * inverse.
 *
 * Growth factor: the linear growth equation for pressureless matter perturbations
 *   δ'' + (2 + d ln H/d ln a) δ' − (3/2) Ωm(a) δ = 0      (' = d/d ln a)
 * is integrated with RK4 on the same grid, including radiation in H, starting from
 * the Mészáros growing mode δ ∝ 1 + (3/2) a/a_eq deep in the radiation era.
 *
 * Known approximations (see docs/SCIENCE_NOTES.md):
 *  - Massive neutrinos are folded into Ωm today and counted as radiation via Neff.
 *  - Before ~1 s, g* changes are ignored (pure a ∝ √t extrapolation); no inflation.
 *  - D(a) ignores baryon–photon coupling before recombination and is the sub-horizon,
 *    scale-independent solution; it is quantitatively meaningful after z ≈ 1000.
 */

import { MEGAPARSEC, SPEED_OF_LIGHT, secondsToYears, yearsToSeconds } from './units';

export interface CosmologyParams {
  /** Hubble constant in km/s/Mpc. */
  H0: number;
  /** Total non-relativistic matter density today (incl. baryons, CDM, massive ν). */
  Om0: number;
  /** CMB temperature today in K. */
  Tcmb0: number;
  /** Effective number of neutrino species. */
  Neff: number;
  /** Optional override for the radiation density (photons + relativistic ν). */
  Or0?: number;
  name?: string;
}

/** Planck 2018 TT,TE,EE+lowE+lensing+BAO (Planck Collaboration 2020, A&A 641, A6, Table 2). */
export const PLANCK18: CosmologyParams = {
  name: 'Planck 2018 (flat ΛCDM)',
  H0: 67.66,
  Om0: 0.3111,
  Tcmb0: 2.7255,
  Neff: 3.046,
};

/** Stefan–Boltzmann constant, W m⁻² K⁻⁴ (CODATA 2018, exact). */
const STEFAN_BOLTZMANN = 5.670374419e-8;
/** Newtonian constant of gravitation, m³ kg⁻¹ s⁻² (CODATA 2018). */
const G_NEWTON = 6.6743e-11;

/** Critical density for h = 1, kg/m³: 3 (100 km/s/Mpc)² / (8πG). */
export const CRITICAL_DENSITY_H2 = (3 * (1e5 / MEGAPARSEC) ** 2) / (8 * Math.PI * G_NEWTON);

/** Photon density parameter Ωγ h² for a CMB temperature, from ρ = 4σT⁴/c³. */
export function photonDensityH2(Tcmb0: number): number {
  return (4 * STEFAN_BOLTZMANN * Tcmb0 ** 4) / SPEED_OF_LIGHT ** 3 / CRITICAL_DENSITY_H2;
}

/** Relativistic neutrino energy per species relative to photons: 7/8 · (4/11)^(4/3). */
const NU_PER_SPECIES = (7 / 8) * (4 / 11) ** (4 / 3);

const GRID_LN_A_MIN = Math.log(1e-30);
const GRID_LN_A_MAX = Math.log(2); // a little into the future, for safe interpolation
const GRID_CELLS = 6000;
const GRID_DX = (GRID_LN_A_MAX - GRID_LN_A_MIN) / GRID_CELLS;

// 4-point Gauss–Legendre nodes/weights on [-1, 1]
const GL_X = [-0.8611363115940526, -0.3399810435848563, 0.3399810435848563, 0.8611363115940526];
const GL_W = [0.3478548451374538, 0.6521451548625461, 0.6521451548625461, 0.3478548451374538];

export class Cosmology {
  readonly params: CosmologyParams;
  readonly h: number;
  /** H0 in 1/s */
  readonly H0s: number;
  readonly Om0: number;
  readonly Or0: number;
  readonly Ol0: number;
  /** Scale factor of matter–radiation equality (Infinity if no radiation). */
  readonly aEq: number;
  /** Age of the universe at a = 1 (identified with J2000.0), seconds. */
  readonly ageSeconds: number;
  /** Age of the universe at a = 1, years. */
  readonly ageYears: number;

  private readonly lnA: Float64Array;
  private readonly lnT: Float64Array; // ln(t in seconds)
  private readonly dLnTdLnA: Float64Array;
  private readonly lnGrowth: Float64Array; // ln of unnormalised D(a)
  private readonly lnGrowthNorm: number;

  constructor(params: CosmologyParams) {
    this.params = params;
    this.h = params.H0 / 100;
    this.H0s = (params.H0 * 1000) / MEGAPARSEC;
    this.Om0 = params.Om0;
    this.Or0 =
      params.Or0 ??
      (params.Tcmb0 > 0
        ? (photonDensityH2(params.Tcmb0) / (this.h * this.h)) * (1 + NU_PER_SPECIES * params.Neff)
        : 0);
    this.Ol0 = 1 - this.Om0 - this.Or0; // flat universe
    this.aEq = this.Or0 > 0 ? this.Or0 / this.Om0 : Infinity;

    const n = GRID_CELLS + 1;
    this.lnA = new Float64Array(n);
    this.lnT = new Float64Array(n);
    this.dLnTdLnA = new Float64Array(n);
    this.lnGrowth = new Float64Array(n);

    // --- cosmic time table ---------------------------------------------------
    let t = this.earlyTime(Math.exp(GRID_LN_A_MIN));
    for (let i = 0; i < n; i++) {
      const x = GRID_LN_A_MIN + i * GRID_DX;
      if (i > 0) {
        const xPrev = x - GRID_DX;
        let dt = 0;
        for (let k = 0; k < 4; k++) {
          const ak = Math.exp(xPrev + 0.5 * GRID_DX * (GL_X[k]! + 1));
          dt += GL_W[k]! / this.H(ak); // dt/dlna = 1/H
        }
        t += 0.5 * GRID_DX * dt;
      }
      this.lnA[i] = x;
      this.lnT[i] = Math.log(t);
      this.dLnTdLnA[i] = 1 / (t * this.H(Math.exp(x)));
    }

    // --- growth factor (RK4 in ln a) ----------------------------------------
    let [d, dp] = this.earlyGrowth(Math.exp(GRID_LN_A_MIN));
    this.lnGrowth[0] = Math.log(d);
    for (let i = 1; i < n; i++) {
      const x0 = GRID_LN_A_MIN + (i - 1) * GRID_DX;
      const h = GRID_DX;
      const [k1d, k1p] = this.growthRhs(x0, d, dp);
      const [k2d, k2p] = this.growthRhs(x0 + h / 2, d + (h / 2) * k1d, dp + (h / 2) * k1p);
      const [k3d, k3p] = this.growthRhs(x0 + h / 2, d + (h / 2) * k2d, dp + (h / 2) * k2p);
      const [k4d, k4p] = this.growthRhs(x0 + h, d + h * k3d, dp + h * k3p);
      d += (h / 6) * (k1d + 2 * k2d + 2 * k3d + k4d);
      dp += (h / 6) * (k1p + 2 * k2p + 2 * k3p + k4p);
      this.lnGrowth[i] = Math.log(d);
    }

    this.lnGrowthNorm = this.lnGrowthAt(0);
    this.ageSeconds = this.timeAtScaleFactorSeconds(1);
    this.ageYears = secondsToYears(this.ageSeconds);
  }

  /** Dimensionless Hubble rate E(a) = H(a)/H0. */
  E(a: number): number {
    return Math.sqrt(this.Or0 / (a * a * a * a) + this.Om0 / (a * a * a) + this.Ol0);
  }

  /** Hubble rate in 1/s. */
  H(a: number): number {
    return this.H0s * this.E(a);
  }

  /** Hubble rate in km/s/Mpc. */
  hubbleKmSMpc(a: number): number {
    return this.params.H0 * this.E(a);
  }

  /** Matter density parameter at scale factor a. */
  omegaM(a: number): number {
    const e = this.E(a);
    return this.Om0 / (a * a * a * e * e);
  }

  /** CMB photon temperature in K (T ∝ 1/a; see SCIENCE_NOTES for t < 10 s). */
  temperature(a: number): number {
    return this.params.Tcmb0 / a;
  }

  static zFromA(a: number): number {
    return 1 / a - 1;
  }
  static aFromZ(z: number): number {
    return 1 / (1 + z);
  }

  // --- early-time analytic pieces --------------------------------------------

  /** Cosmic time (s) for a ≤ grid start: analytic radiation + matter solution. */
  private earlyTime(a: number): number {
    const { Om0, Or0, H0s } = this;
    if (Or0 === 0) return ((2 / 3) * Math.pow(a, 1.5)) / (H0s * Math.sqrt(Om0));
    const eps = (Om0 * a) / Or0;
    if (eps < 1e-6) return ((a * a) / (2 * H0s * Math.sqrt(Or0))) * (1 - eps / 3);
    // t = 2/(3 H0 Ωm²) [ (Ωm a − 2Ωr) √(Ωm a + Ωr) + 2 Ωr^{3/2} ]
    return (
      (2 / (3 * H0s * Om0 * Om0)) *
      ((Om0 * a - 2 * Or0) * Math.sqrt(Om0 * a + Or0) + 2 * Math.pow(Or0, 1.5))
    );
  }

  /** Inverse of earlyTime for t below the table (pure radiation or pure matter). */
  private earlyScaleFactor(tSeconds: number): number {
    const { Om0, Or0, H0s } = this;
    if (Or0 === 0) return Math.pow(1.5 * H0s * Math.sqrt(Om0) * tSeconds, 2 / 3);
    return Math.sqrt(2 * H0s * Math.sqrt(Or0) * tSeconds);
  }

  /** Growing mode [δ, dδ/dln a] before the grid: Mészáros (radiation) or δ ∝ a (matter only). */
  private earlyGrowth(a: number): [number, number] {
    if (this.Or0 === 0) return [a, a];
    const y = a / this.aEq;
    return [1 + 1.5 * y, 1.5 * y];
  }

  private growthRhs(x: number, d: number, dp: number): [number, number] {
    const a = Math.exp(x);
    const a3 = a * a * a;
    const a4 = a3 * a;
    const e2 = this.Or0 / a4 + this.Om0 / a3 + this.Ol0;
    const dlnH = ((-4 * this.Or0) / a4 - (3 * this.Om0) / a3) / (2 * e2);
    const om = this.Om0 / a3 / e2;
    return [dp, -(2 + dlnH) * dp + 1.5 * om * d];
  }

  // --- table lookups ------------------------------------------------------------

  private cellIndex(lnA: number): number {
    return Math.min(GRID_CELLS - 1, Math.max(0, Math.floor((lnA - GRID_LN_A_MIN) / GRID_DX)));
  }

  private checkA(a: number): number {
    if (!(a > 0) || !Number.isFinite(a)) throw new RangeError(`scale factor must be > 0, got ${a}`);
    const lnA = Math.log(a);
    if (lnA >= GRID_LN_A_MAX) throw new RangeError(`a = ${a} is beyond the cosmology table`);
    return lnA;
  }

  /** Cubic Hermite interpolation of ln t at ln a. */
  private lnTimeAt(lnA: number): number {
    const i = this.cellIndex(lnA);
    const x0 = this.lnA[i]!;
    const h = this.lnA[i + 1]! - x0;
    const s = (lnA - x0) / h;
    const s2 = s * s;
    const s3 = s2 * s;
    return (
      (2 * s3 - 3 * s2 + 1) * this.lnT[i]! +
      (s3 - 2 * s2 + s) * h * this.dLnTdLnA[i]! +
      (-2 * s3 + 3 * s2) * this.lnT[i + 1]! +
      (s3 - s2) * h * this.dLnTdLnA[i + 1]!
    );
  }

  /** Cosmic time (seconds) at scale factor a. */
  timeAtScaleFactorSeconds(a: number): number {
    const lnA = this.checkA(a);
    if (lnA <= GRID_LN_A_MIN) return this.earlyTime(a);
    return Math.exp(this.lnTimeAt(lnA));
  }

  /** Cosmic time (years) at scale factor a. */
  timeAtScaleFactor(a: number): number {
    return secondsToYears(this.timeAtScaleFactorSeconds(a));
  }

  /** Scale factor at cosmic time t (seconds since the Big Bang). */
  scaleFactorAtSeconds(tSeconds: number): number {
    if (!(tSeconds > 0) || !Number.isFinite(tSeconds)) {
      throw new RangeError(`cosmic time must be finite and > 0, got ${tSeconds}`);
    }
    const lnT = Math.log(tSeconds);
    if (lnT <= this.lnT[0]!) return this.earlyScaleFactor(tSeconds);
    if (lnT >= this.lnT[GRID_CELLS]!) throw new RangeError('time beyond the cosmology table');

    let lo = 0;
    let hi = GRID_CELLS;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (this.lnT[mid]! <= lnT) lo = mid;
      else hi = mid;
    }
    // linear first guess, then Newton on the Hermite curve (slope = d ln t / d ln a)
    const f = (lnT - this.lnT[lo]!) / (this.lnT[hi]! - this.lnT[lo]!);
    let x = this.lnA[lo]! + f * (this.lnA[hi]! - this.lnA[lo]!);
    for (let k = 0; k < 6; k++) {
      const lt = this.lnTimeAt(x);
      const slope = 1 / (Math.exp(lt) * this.H(Math.exp(x)));
      const step = (lt - lnT) / slope;
      x -= step;
      if (Math.abs(step) < 1e-15) break;
    }
    return Math.exp(x);
  }

  /** Scale factor at cosmic time t (years). */
  scaleFactorAt(tYears: number): number {
    return this.scaleFactorAtSeconds(yearsToSeconds(tYears));
  }

  private lnGrowthAt(lnA: number): number {
    if (lnA <= GRID_LN_A_MIN) return Math.log(this.earlyGrowth(Math.exp(lnA))[0]);
    const i = this.cellIndex(lnA);
    const x0 = this.lnA[i]!;
    const f = (lnA - x0) / GRID_DX;
    return this.lnGrowth[i]! + f * (this.lnGrowth[i + 1]! - this.lnGrowth[i]!);
  }

  /** Linear growth factor D(a), normalised to D(1) = 1. */
  growthFactor(a: number): number {
    return Math.exp(this.lnGrowthAt(this.checkA(a)) - this.lnGrowthNorm);
  }

  /** Snapshot of all derived quantities at a cosmic time (seconds since the Big Bang). */
  stateAtSeconds(tSeconds: number): CosmicState {
    const a = this.scaleFactorAtSeconds(tSeconds);
    return {
      timeYears: secondsToYears(tSeconds),
      scaleFactor: a,
      redshift: Cosmology.zFromA(a),
      temperatureK: this.temperature(a),
      hubbleKmSMpc: this.hubbleKmSMpc(a),
      growth: this.growthFactor(a),
    };
  }
}

export interface CosmicState {
  timeYears: number;
  scaleFactor: number;
  redshift: number;
  temperatureK: number;
  hubbleKmSMpc: number;
  growth: number;
}

/** Default reference cosmology instance (inject a different one where needed). */
export const referenceCosmology = new Cosmology(PLANCK18);
