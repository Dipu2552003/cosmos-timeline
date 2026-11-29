# Science notes

Records every scientific model, parameter and approximation used, with its limits.
Anything shown to users must trace back to an entry here or in `DATA_SOURCES.md`.

## Reference cosmology (`web/src/core/cosmology.ts`)

**Model:** flat ΛCDM with radiation.
`H(a) = H0 · √(Ωr/a⁴ + Ωm/a³ + ΩΛ)`, with ΩΛ = 1 − Ωm − Ωr.

**Parameters:** Planck 2018, TT,TE,EE+lowE+lensing+BAO (Planck Collaboration 2020, A&A 641, A6, Table 2, last column).

| Parameter | Value |
|---|---|
| H₀ | 67.66 km/s/Mpc |
| Ωm | 0.3111 |
| T_CMB,0 | 2.7255 K |
| N_eff | 3.046 |
| Ωγ h² (derived) | 4σT⁴/c³ ÷ ρc,100 = 2.4730e-5 (σ, c exact; G = 6.6743e-11, CODATA 2018) |
| Ωr (derived) | Ωγ (1 + 0.2271 N_eff) = 9.139e-5 |

**Derived quantities:** cosmic time t(a), a(t), z = 1/a − 1, T = T₀/a, H(a), and the linear growth factor D(a), normalised to D(1) = 1.

**Numerical method:**
- t(a) = ∫ d ln a / H, integrated with 4-point Gauss–Legendre on 6000 cells uniform in ln a (a from 1e-30 to 2). Before the grid starts, the analytic radiation+matter solution is used. Lookups use cubic Hermite interpolation with the exact derivative, and the inverse uses Newton refinement.
- D(a) comes from the linear growth equation δ'' + (2 + d ln H/d ln a) δ' − (3/2) Ωm(a) δ = 0 (' = d/d ln a), integrated with RK4 on the same grid with radiation in H. It starts from the Mészáros growing mode δ ∝ 1 + 3a/(2a_eq).

**Resulting values:**

| Quantity | Value |
|---|---|
| Age today (a = 1) | 13.786 Gyr (Planck 2018: 13.787 ± 0.020) |
| Recombination (z = 1090) | 372 kyr |
| Matter–radiation equality | z = 3403, ~50 kyr |
| D(0.5) | 0.608 |
| D(1e-3)/D(2e-3) | 0.545 (radiation-era suppression; pure matter would give 0.5) |

**Verified (unit tests):**
- The integrator matches the closed-form matter+Λ solution and the closed-form radiation+matter solution to < 1e-6, including deep in the radiation era.
- The growth ODE matches the Heath (1977) integral without radiation to 1e-5, and the exact Mészáros solution with radiation (no Λ) to 1e-4.
- The independent review also checked t(a) against a separate 2M-cell Simpson integration: about 1e-11 relative.

**Approximations and limits:**
1. **Neutrinos.** Massive neutrinos are counted in Ωm today and as radiation (via N_eff) early on. This simplification explains the ~1 Myr (≈ 1e-4) gap to the Planck/astropy age.
2. **Very early universe (t ≲ 1 s).** The real expansion depends on the number of relativistic species g*, which changes at the electroweak and QCD transitions and at e± annihilation. We extrapolate a ∝ √t with today's radiation content, so values of a and T before ~1 s are indicative only. **Inflation is not modelled**; the timeline starts at 10⁻³⁶ s by convention.
3. **Temperature.** T = T₀/a is exact for photons after e± annihilation (~10 s). Before that, the photon temperature differs by a factor of up to (11/4)^⅓ ≈ 1.4.
4. **Growth factor.** This is the sub-horizon, scale-independent solution for pressureless matter. It ignores baryon–photon coupling before recombination and massive-neutrino suppression, so it is quantitatively meaningful after z ≈ 1000.
5. **Not yet cross-checked against astropy** (`astropy.cosmology.Planck18`); planned for Phase 8.

## Time (`web/src/core/time.ts`)

- `CosmicTime` carries seconds since the Big Bang **and** seconds since J2000.0, each as a double-double.
  - Early-universe quantities read the first; orbits and dates read the second.
  - A single float64 cannot do both: at the present epoch its resolution in "seconds since the Big Bang" is ~64 s.
- **The cosmological present (a = 1) is identified with J2000.0.** Today is ~27 yr later, which changes a by ~2e-9 (z ≈ −2e-9). The HUD shows such values as 0.
- UTC conversion ignores leap seconds and the TT−UTC offset after 2000 (error ≲ 70 s). This is fine for visualization; ephemerides in Phase 10 must use TT/TDB properly.
- Frames are deterministic functions of `CosmicTime`. Wall-clock time is never used for physical state.

## Coordinates and precision (`web/src/frames/`)

- All positions are float64 on the CPU, in nested reference frames with similarity transforms (rotation, uniform scale, translation). The root frame is in metres.
- Rendering computes every frame's camera-space transform in one pass (`CameraSpace`). This is equivalent in precision to composing through the lowest common ancestor. The GPU only receives camera-relative float32 values.
- **Rules:**
  - The camera must live in a *metric* frame (metres per unit = 1).
  - The camera must live in the deepest frame near it. A float64 coordinate of magnitude X has resolution ≈ X·1.1e-16, so a frame origin 8 kpc away cannot resolve centimetre detail.
- **Comoving coordinates:** cosmic-scale layers store comoving positions. Their frame's scale is a(t) × unit, so cosmic expansion is a single time-dependent transform.
- **Shader rule:** view-space coordinates at cosmic scale reach ~1e26 m. Squaring them overflows float32 (max ~3.4e38), so cosmic-scale shaders must avoid squared view-space distances; this is to be handled in Phase 3.
