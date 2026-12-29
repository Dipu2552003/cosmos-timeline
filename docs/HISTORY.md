# History: phase definitions, results and progress log

> Moved unchanged from draft 1 of PROJECT.md (section numbers kept). §8–12 are the draft-1 roadmap and are superseded by [PROJECT.md](PROJECT.md); §8.2 is in [VOYAGE.md](VOYAGE.md). Append new progress-log rows at the end of this file.

---

## 8. Development roadmap

Your requested feature order is: scope/style → navigation → timeline → expansion & galaxy formation → catalogues → search. The roadmap keeps that order and moves **coordinate architecture into Phase 1**, because navigation (feature 2) cannot be built correctly without it.

Every phase ends with: a review, a bug check, a performance check (fps on a reference machine), a vision check, and an update to this document.

| # | Phase | Objective | Acceptance criteria (summary) |
|---|---|---|---|
| **1** | Foundation | Repo, tooling, frame graph, float64 math, units, cosmology tables, Layer contract | `t↔z↔a` matches astropy within 1e-4 relative; camera at 10²⁶ m and at 1 m shows no jitter in a test scene; CI green |
| **2** | Visual design | Design system, UI mockups, timeline/search/panel designs | Approved static mockup; tokens (colour, type, spacing) in code |
| **3** | Core 3D environment | Renderer, HDR/post pipeline, starfield, quality governor | 60 fps with 100k stars on reference GPU; adaptive DPR works |
| **4** | Navigation | Orbit, free fly, go-to, log-zoom, scale-aware speed, frame re-parenting | Fly Sun → Milky Way → Local Group in under 10 s with no pops, jitter or clipping |
| **5** | Timeline | Canonical time, piecewise track, controls, EraModel, era crossfades | Scrub, jump, play, reverse all deterministic; HUD shows t/z/T correctly |
| **6** | Cosmic evolution | Plasma → recombination/CMB → dark ages → Zel'dovich web → first stars → galaxies, with a(t) expansion | Continuous visual from 1 s to 13.8 Gyr; every layer has a provenance tag |
| **7** | Multi-scale | Galaxy impostor → procedural galaxy → Milky Way stars → solar system → planet transitions | Seamless zoom from cosmic web to Earth |
| **8** | Astronomical data | Pipeline: HYG, 2MRS/Cosmicflows, OpenNGC, NASA Exoplanet Archive, JPL elements; LOD tiles | Real objects in correct positions (spot-checked against SIMBAD); initial load under ~10 MB |
| **9** | Interaction | Picking, search palette, info panel, go-to, aliases | "M31", "Andromeda" and "NGC 224" all find the same object; panel shows only sourced fields |
| **10** | Physics | Kepler orbits with date control; exoplanet orbits where elements exist; stellar colour/age; `SimulationSystem` hook; Rust→WASM vs WebGPU gravity prototype (§6.1) | Planet positions within ~1° of JPL Horizons for ±100 yr |
| **11** | Optimization | Profiling, streaming, workers, WebGPU evaluation, mobile/low-end path | Reference low-end laptop ≥ 30 fps; no long tasks > 100 ms during flight |
| **12** | Immersive experience | Guided journeys, narration hooks, ambient sound, light-cone mode, discovery missions | User-tested journeys |
| **4b** | Voyage mode (§8.1, design in §8.2) | Third-person spaceship travel through the same universe: chase camera, ship flight, surroundings map, fast travel with a warp sequence, discovery log | Fly the ship from the Sun to Betelgeuse with map + fast travel in under 30 s of play, no precision or depth artefacts on the ship at any scale; details in §8.2 |
| **13** | Sandbox prototype (§8.1) | Rust→WASM N-body core + minimal "add a body, watch orbits" screen | Defined later; must prove body count and fps on the reference GPU before the full Sandbox |
| **14** | Sandbox mode (§8.1) | Build-your-own systems: composition, mass thresholds (brown dwarf / star / black hole), collisions, Roche break-up, time controls | Defined after 13 |

### 8.1 Product modes (idea, 2026-12-16 — agreed to include in the plan)

The landing page offers **three modes** sharing one engine (frames, float64 coordinates, renderer, star physics, quality governor, cosmology):

1. **Timeline** — the current product: watch the universe evolve and learn; scientifically labelled (observed / modelled / procedural).
2. **Voyage** — move through the *same* universe as a character (ship or probe, first person): scale-aware speed so planet → galaxy feels continuous, approach or click objects to learn about them, optional goals ("visit the first stars", "find a black hole"). Mostly navigation (Phase 4) + interaction (Phase 9) + controls; roughly +30–40 % on top of those phases.
3. **Sandbox ("build your own")** — a separate simulated world, not the real universe: create planets from chosen elements/composition, stars, and black holes, with real physics where possible:
   - **Gravity:** N-body with a symplectic/high-order integrator (leapfrog, Hermite) so orbits don't drift; runs in the §6.1 compute tier (Rust→WebAssembly in workers, WebGPU later). Realistic target: a few thousand bodies exact; more only with approximations (Barnes–Hut / GPU).
   - **Mass thresholds:** ~13 M_Jup deuterium burning (brown dwarf); ~0.08 M☉ hydrogen fusion (star ignites); stellar remnant above ~2–3 M☉ → black hole. Planet radius/type from composition via mass–radius relations.
   - **Events:** collisions and mergers, tidal break-up inside the Roche limit, adjustable time rate.
   - **Honesty:** gravity and thresholds are real physics; fluid processes (stellar interiors, collision splashes) are approximated and labelled as such.
   - **New work:** build UI (elements, mass slider, placement), physics engine, rendering for planet surfaces, accretion disks and black-hole lensing.

**Decisions:** the Sandbox stays a separate world (made-up bodies must not mix into the labelled real universe); a later bridge may let a user place their system in the galaxy as a clearly labelled visitor. The landing page itself is small and can come early, with unfinished modes shown as "coming soon".

**Order:** finish the core (Phase 3, then 4) → Voyage (4b) alongside navigation/interaction → Sandbox as its own track, starting with the physics prototype (13) to prove performance before the full mode (14).

---

## 9. Realistic MVP definition

**MVP = Phases 1–6 plus a thin slice of 7–9.**

**In:**
- A 3D universe you can fly through with orbit, free fly and go-to, from a ~500 Mpc cosmic patch down to the solar system.
- The timeline from the first second to today, with epoch markers, play/pause/speed/reverse and the live t / z / T readout.
- Expansion (a(t)) applied to all cosmic-scale layers; plasma → recombination → CMB sphere → dark ages → Zel'dovich cosmic web → first stars → galaxies forming at nodes.
- Present-day data: about 120k nearby stars (HYG), about 45k nearby galaxies (2MRS), Messier/NGC highlights, Sun + 8 planets with Kepler orbits.
- Search and jump-to for those objects; info panel with provenance and sources.
- One reference quality tier plus an automatic "low" tier.

**Out (post-MVP):** exoplanet system rendering, Gaia-scale star streaming, IllustrisTNG snapshots, N-body, WebGPU, guided journeys, audio, mobile-optimized controls, light-cone mode, localization.

**Rough effort:** 2–4 months for one experienced developer working with an AI pair. Phase 6 (cosmic evolution visuals) and Phase 7 (scale transitions) carry most of the schedule risk.

---

## 10. Technical risks and limitations

| Risk | Impact | Mitigation |
|---|---|---|
| Precision / jitter across scales | Breaks immersion | Frame graph + camera-relative float64 from day 1; automated jitter test scene |
| Visible seams between scale representations | Breaks the "one universe" feeling | Pixel-size-driven crossfades; design transitions per pair of scales; dedicated Phase 7 |
| Real-data vs modeled-past mismatch (§3.4) | Scientific dishonesty if hidden | Provenance badges, "representative region" labelling, SCIENCE_NOTES.md |
| Data volume / load time | Bounce rate | Prioritized LOD tiles, progressive loading, first frame under 3 s with procedural fallback |
| GPU/driver variance, weak laptops | Low fps, crashes | Quality governor (DPR, particle budget, post-fx tiers); WebGL2 baseline |
| Scope creep (the vision is huge) | Never ships | Strict phase gates; MVP list above is the contract |
| Licensing (HYG and OpenNGC are CC BY-SA; some datasets require attribution or registration) | Legal/credit issues | DATA_SOURCES.md with licence per dataset; credits screen; share-alike obligations only on derived data files |
| Incorrect science shown confidently | Credibility | Numbers come from astropy and the pipeline, unit-tested; no invented values; "unknown" shown as unknown |
| Early-universe visuals are inherently non-visual | Could feel fake | Labelled "artistic"; tie every visual parameter to a real modeled quantity (temperature, density, ionized fraction) |
| Performance of procedural galaxies close-up | fps drops | Impostors + bounded particle budgets; GPU-side generation |
| Mobile input and performance | Poor experience on phones | Mobile is a "works, simplified" target in the MVP, polished later |

**Known permanent limitations (stated publicly in-app):**
- We cannot show the true past of specific real galaxies, only modeled histories.
- Positions are present-day comoving, not what the sky literally shows (until light-cone mode exists).
- The early universe has no observable structure before the CMB. Those visuals are representations of physical state, not pictures.
- Star catalogues are complete only near the Sun. The rest of the Milky Way is procedural, guided by galactic structure models.

---

## 11. Existing tools and data to build on

**Reference projects (study, don't copy):** OpenSpace (AMNH/NASA), Gaia Sky (ESA/ARI), Celestia, SpaceEngine, NASA Eyes, Stellarium Web, Chrome Experiments "100,000 Stars", Cosmic Data Stories, the IllustrisTNG explorer.

**Datasets (MVP marked ★):**
- ★ **HYG v4** stars (~120k, merged Hipparcos/Yale/Gliese; CC BY-SA)
- ★ **2MASS Redshift Survey (2MRS)**, ~44k galaxies, near-full sky
- ★ **OpenNGC**, NGC/IC/Messier objects (CC BY-SA)
- ★ **JPL** approximate planetary elements (Standish), Sun/planet physical data
- ★ **Planck 2018** cosmological parameters and the CMB temperature map (healpix)
- **Cosmicflows-4** (redshift-independent distances, ~56k galaxies)
- **Gaia DR3** (subset; DR4 expected Dec 2026)
- **NASA Exoplanet Archive** (~6,000+ confirmed planets)
- **IllustrisTNG / Millennium** simulation catalogues (registration required)
- **SIMBAD / NED / Sesame** for name resolution and cross-checks (offline build-time use)

These will be verified one by one (licence, current version, size) at the start of Phase 8 and recorded in `DATA_SOURCES.md`.

---

## 12. Open decisions (need your input)

1. **Tech stack sign-off:** plain Three.js engine + React UI (recommended) vs. React Three Fiber everywhere.
2. **Target hardware:** desktop-first with mobile "works but simplified" (recommended), or mobile parity from the start?
3. **Hosting / data budget:** fully static (recommended) — is a CDN for ~100–500 MB of tiles acceptable later?
4. **Language and audience:** English only for now? General public vs. students vs. enthusiasts (this affects info-panel depth).
5. **Repository:** new git repo in `universe-through-time/` (recommended), and should it go to GitHub?

---

## 13. Phase 1 — Foundation: objective and acceptance criteria

**Objective:** a working, tested skeleton that every later phase builds on: tooling, units, float64 math, the reference cosmology, the frame graph with camera-relative rendering, the Layer contract, the cosmic clock, and a precision test scene.

**Defaults taken for the open decisions (§12), changeable later:** plain Three.js engine + React UI; desktop-first; fully static hosting; English, general public; local git repo only (no GitHub push).

| # | Criterion | How it is verified |
|---|---|---|
| 1.1 | Vite + TypeScript (strict) + React + Three.js project with ESLint, Prettier, Vitest and a CI workflow; `npm run check` (typecheck + lint + test + build) passes | Run `npm run check` |
| 1.2 | Units module (m, AU, ly, pc, kpc, Mpc, s, yr, Gyr) and float64 vector/matrix math | Unit tests |
| 1.3 | Reference cosmology (flat ΛCDM, Planck 2018, with radiation): `t ↔ a ↔ z`, H(a), T(a), growth factor D(a) | Present age = 13.787 Gyr ± 0.01; matter+Λ integrator matches the closed-form solution to 1e-6 relative; recombination (z ≈ 1090) lands at ~370–380 kyr; `t → a → t` round-trip to 1e-9 relative |
| 1.4 | Frame graph: nested frames (translation, rotation, scale, any of them time-dependent); relative transforms computed through the lowest common ancestor | Unit test: a 1 m object inside a frame placed 10²⁶ m from the root, viewed from 3 m away, has a camera-relative float32 position error < 1 µm |
| 1.5 | Floating-origin rendering: the Three.js camera always sits at the origin; frames are positioned relative to the camera each frame | Browser test scene: jump between cosmic (10²⁵ m), galactic, solar-system and 1 m scales; orbiting at each shows no visible jitter or depth artefacts |
| 1.6 | Layer contract + registry; visibility driven by cosmic time and camera scale | Unit tests + an example layer in the test scene |
| 1.7 | Cosmic clock (play, pause, rate, reverse, seek) in a shared store; a React dev HUD shows t, z, a, T, active frame, camera distance and fps | Visible in the test scene |

**Deferred:** cross-checking against astropy needs Python, which isn't on the dev machine. It moves to Phase 8, together with the Python data pipeline.

---

## 14. Phase 1 — results and review

**Result: all acceptance criteria met** (1.4 and 1.5 measured both in unit tests and live in the browser).

| # | Result |
|---|---|
| 1.1 | `web/`: Vite 8, TypeScript 6.0 (strict, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`), React 19, Three.js r187, Zustand 5, Vitest 5, ESLint 10 + typescript-eslint, Prettier. `npm run check` passes. CI workflow in `.github/workflows/ci.yml`. TypeScript 7 was skipped because typescript-eslint does not support it yet. |
| 1.2 | `core/units.ts` (IAU definitions, distance/time formatting), `core/math64.ts` (`Vec3d`, `Mat3d`, `Similarity`) |
| 1.3 | `core/cosmology.ts`: age **13.786 Gyr** (Planck: 13.787 ± 0.020); recombination (z = 1090) at 372 kyr; equality at z = 3403 / ~50 kyr; matches closed-form matter+Λ **and** radiation+matter solutions to < 1e-6; growth factor matches the Heath integral (no radiation) to 1e-5 and the exact Mészáros solution (with radiation) to 1e-4 |
| 1.4 | `frames/FrameGraph.ts`, `frames/CameraSpace.ts`: a 1 m object ~1e26 m from the root, camera in a **sibling** frame 3 m away: float64 composition **exact** (verified against exactly representable values), float32 GPU error < 1 µm (live: 0.10 µm, 4.8e-8 relative) |
| 1.5 | `engine/Engine.ts`: camera at the origin; one O(N) allocation-free camera-space pass per frame; logarithmic depth buffer. Precision lab renders 1 m / km / AU / kpc / Gpc at 75 fps, 0.2 ms CPU per frame |
| 1.6 | `layers/Layer.ts`, `layers/LayerRegistry.ts`: provenance tags; time fades in years (open-ended ranges); distance fades to the layer's bounding sphere; load states with cancellation; per-layer error isolation |
| 1.7 | `state/store.ts`: clock on `CosmicTime` (rate in s/s, from real time to 1 Gyr/s; play, pause, reverse, seek); verified live: reversing at 1 s/s moves the UTC date back 5 s in 5 s |

### 14.1 Foundation review (after first implementation)

An own review and an independent review were run on the Phase 1 code. Everything below was fixed and is covered by tests (53 tests, `npm run check` green).

| # | Finding | Severity | Fix |
|---|---|---|---|
| R1 | Time was one float64 in years since the Big Bang: ~60 s resolution today, so a 1 s/s clock **never advanced** (orbits impossible) | bug | `CosmicTime`: two coordinates (since Big Bang / since J2000), each a double-double; `FrameContext.time` |
| R2 | The precision acceptance test was tautological (camera frame = object frame), and its "truth" came from the same pipeline | bug | Rewritten with exact power-of-two values and 90° rotations; camera in sibling and parent frames; random-graph check of `CameraSpace` against LCA composition |
| R3 | Distances were in camera-frame units (wrong if the camera sat in a scaled frame) | bug | Camera frames must be metric (enforced); `CameraSpace` reports metres and metres-per-unit |
| R4 | Scene shared across React StrictMode remounts; engine disposed layers it then reused; `load` ran twice, could reject unhandled, and `update` ran before load | bug | Scene built per engine instance and owned by it; registry load states (`loading`/`ready`/`failed`) with `AbortSignal` |
| R5 | Per-frame cost was O(frames × depth) with allocations; no way to remove frames or layers | risk | `CameraSpace` single pass, allocation-free `Similarity.multiply`; `FrameGraph.remove` (recursive) with events; `Engine.addLayer/removeLayer` |
| R6 | Time fades in log-years: 3.8 Gyr fades at late times, and a range ending at "today" was invisible today | bug | Fades are fractions of the boundary time; `Infinity` = open-ended |
| R7 | Growth factor ignored radiation (~20% wrong at z ≈ 1000) | physics | RK4 integration of the growth ODE with radiation, Mészáros initial conditions |
| R8 | Ωγh² hard-coded (2.469e-5 vs 2.4730e-5) | physics | Computed from σ, c, G |
| R9 | One exception in the frame loop stopped rendering for good; NaN time could cause it | risk | try/catch per frame with on-screen error; finite-value guards in the store and `CosmicTime` |
| R10 | Cosmology fixed at import time | risk | Cosmology and "present" injected through `createAppStore` |
| R11 | Layer visibility used distance to the frame origin, which is wrong for extended content | design | `boundingRadius` per layer |
| R12 | No WebGL failure path; WebGL contexts leaked on remount | robustness | WebGL 2 detection with a readable error; context-loss state; `forceContextLoss()` on dispose |
| R13 | Nits: `applyTo` mutated its input by default, fps biased by clamped dt, `OrbitRig.set` unclamped, `fmt(999.9)`, silent growth extrapolation, `Math.random` nonce | nit | All fixed; deterministic RNG moved to `core/random.ts` |

### 14.2 Decisions recorded in the review

- **Depth buffer:** keep the logarithmic depth buffer for now. Three r187 supports a reversed-Z depth buffer (`reversedDepthBuffer`, needs `EXT_clip_control`). That avoids log depth's per-fragment depth writes, which disable early-Z and cost fill rate on dense particles, but it only pays off with a float depth attachment. **Decide in Phase 3** together with the HDR render-target pipeline, with log depth as the fallback.
- **Frames are deterministic functions of `CosmicTime`.** Wall-clock time is available to layers only, for decoration.
- **Camera frames are metric** (metres per unit = 1). Scaled frames such as the comoving frame hold content, never the camera.
- **Unit safety** uses naming conventions and value types rather than branded numbers (§6).
- **Store hot path:** `time` changes every frame while playing; only small components may subscribe to it.

### 14.3 What later phases will need from this foundation (forecast)

| Later need | Foundation piece now in place | Still to build (in its phase) |
|---|---|---|
| Streaming thousands of galaxies/stars as frames (7–8) | O(N) camera space, frame/layer removal, events, load cancellation | Visibility-based lazy frame evaluation; spatial index; tile manager |
| Orbits at human time scales (10) | Drift-free `CosmicTime.sinceEpochS` | Ephemeris module (Kepler/VSOP87) |
| Seamless scale transitions (4, 7) | Metric camera frames, `rotationBetween`/`transformPoint` for re-parenting | Auto re-parenting by `influenceRadius`; go-to paths |
| Cosmic-scale shaders (3, 6) | Comoving frame scale = a(t) | Rescaled render pass or overflow-safe shaders; reversed-Z decision |
| Swappable model / science view (5, 12) | Injected cosmology | UI for parameters |
| Fixed-step simulations, e.g. N-body (10) | Deterministic time and frame loop | A fixed-step "simulation system" hook in the engine (not added now: no consumer yet) |

**Review notes, bugs found and fixed during the phase:**
- Two frame-graph tests had wrong expectations, not wrong code. A 3 m offset added to a value 8 kpc from the origin is below float64 resolution (~3e4 m). This confirms the design rule: **the camera must always sit in the deepest frame near it** (enforced by auto re-parenting in Phase 4).
- The distance formatter picked parsecs for nearby stars; it now uses light years up to 1000 ly.
- The HUD showed z = −2e-15 today (rounding); it now snaps to 0. The precision readout now also shows the error relative to the viewing distance, which is what matters on screen.

**Performance:** ~75 fps in the in-app browser pane with ~60k + ~70k points, five frames, lighting and log depth. No profiling yet (Phase 3/11).

**Known limitations and technical debt carried forward:**
- The `OrbitRig` is a Phase 1 stand-in: no free fly, no smooth go-to, no automatic frame re-parenting (Phase 4).
- The "precision lab" scene is a test pattern, not content. It will be replaced.
- **Shader rule:** at cosmic scale, view-space coordinates reach ~1e26 m. Squaring them in a shader overflows float32 (max ~3.4e38); for example, Three's built-in point-light attenuation computes `length()`. Cosmic-scale layers must use unlit or custom shaders that avoid squared view-space distances, or render in a rescaled pass (to be solved in Phase 3).
- The cosmology is not yet cross-checked against astropy (Python is not installed). The internal checks (closed-form solutions, known epoch values) are strong, but the astropy check stays on the Phase 8 list.
- The playback rate is linear (seconds per second). The piecewise/log timeline track is Phase 5.
- The `Engine` itself has no automated test (it needs WebGL). Its math (`CameraSpace`) is unit-tested; the rendering is verified manually in the browser. Headless visual tests (Playwright) come later.

---

## 15. Phase 2 — Visual design: objective and acceptance criteria

> Status: **complete — approved by you on 2026-12-06** (see §15.5). Step 2.1 decision (2026-11-30): **Direction B, "Telemetry"** — a precise scientific instrument: Red Hat Display + Red Hat Mono, ice-blue on void black, amber signal for "now" and primary actions, bracketed/cut-corner panels, a dense ruler timeline. Direction A ("Atlas") is kept only as an archived board.

**Objective:** define and build the visual language and the interface layer of the app: design tokens, the main-screen layout, and the real UI components (timeline, search palette, info panel, HUD readouts, cinema mode), shown over the live 3D view and driven by mock data where the engine doesn't provide data yet. The result should feel like "the universe is the interface", and it must be approved by you before later phases wire it up.

**Approach:** build **real, reusable React components** rather than a throwaway HTML mockup. They read from and write to the existing store, so Phases 5 and 9 connect them to the engine instead of rebuilding them. Where data doesn't exist yet (search results, object details), components take typed mock data whose shape is the contract for Phase 8/9.

### 15.1 Steps

| Step | What | Gate |
|---|---|---|
| 2.0 | Housekeeping: `.gitattributes` (LF line endings); self-hosted fonts via `@fontsource` (no external font CDN, works offline) | — |
| 2.1 | **Two visual directions** as static style boards over the same 3D backdrop (for example "Observatory": warm-white accent, serif display type; "Instrument": cool, technical, all sans + mono) | **You pick one** |
| 2.2 | Design tokens in code: colour, type scale, spacing, radii, blur, elevation, motion durations/easings, z-layers (CSS custom properties + a typed TS export) | — |
| 2.3 | Layout shell: full-screen viewport; HUD regions (top-left identity + scale readout, top-right search trigger, bottom timeline, right info panel); auto-hide; breakpoints for 1440 / 1024 / 768 / 375 px | — |
| 2.4 | **Timeline component:** segmented track (§5.2: 8% / 12% / 20% / 60%) with a tested pure `time ↔ track position` mapping, epoch markers (§15.3), play/pause/reverse/speed, live readout `t · z · T`, hover/drag/playing states. It scrubs the real store time. | — |
| 2.5 | **Search palette** (`/` or `Ctrl+K`): empty, typing, grouped results, no-results and keyboard-navigation states, with mock results | — |
| 2.6 | **Info panel:** name, type, provenance badge, key facts, sources; loading and partial-data states; typed `ObjectInfo` schema with mock objects | — |
| 2.7 | **Cinema mode + shortcuts:** UI fades after inactivity; a keyboard map; the Phase 1 dev HUD stays available behind a toggle (backtick key) | — |
| 2.8 | **Design gallery page** (`?view=gallery`) showing every component in every state, for review | **You approve the design** |

### 15.2 Acceptance criteria

| # | Criterion | How it is verified |
|---|---|---|
| 2.A | One visual direction chosen by you; tokens implemented; component styles use tokens only (no raw colour literals outside the token file) | Review + a lint/grep check in `npm run check` |
| 2.B | Text and essential UI contrast ≥ 4.5:1 (WCAG AA) against the panel and darkest-backdrop colours | Unit test computing contrast from the tokens |
| 2.C | Timeline mapping is monotonic and round-trips `time → position → time` within display precision across all segments; segment boundaries are visibly marked | Unit tests + gallery |
| 2.D | Every component exists in all listed states on the gallery page | Gallery review |
| 2.E | Fully keyboard-operable (timeline, search, panel, cinema toggle); focus visible; ARIA labels; `prefers-reduced-motion` respected | Manual keyboard pass + checklist |
| 2.F | No horizontal overflow and nothing overlapping at 1440 / 1024 / 768 / 375 px widths | Browser screenshots at each width |
| 2.G | The UI costs < 1 ms CPU per frame while time is playing (only the readout re-renders) and leaves fps unchanged | Engine `frameMs`/fps before vs after, recorded here |
| 2.H | `npm run check` passes; no console errors | CI command + browser console |
| 2.I | You approve the final design on the gallery page and the live main screen | Your sign-off |

### 15.3 Epoch markers (content for the timeline)

Times derive from our cosmology where they are model-defined. Observationally uncertain milestones are shown as ranges and labelled as such.

| Marker | Time after the Big Bang | Basis |
|---|---|---|
| Inflation (by convention) | ~10⁻³⁶ – 10⁻³² s | Model (not simulated; artistic) |
| Electroweak transition | ~10⁻¹² s | Standard model of particle physics |
| Quark–hadron transition | ~10⁻⁵ s | QCD |
| Neutrino decoupling | ~1 s | Standard cosmology |
| Big Bang nucleosynthesis | ~3 – 20 min | Standard cosmology |
| Matter–radiation equality | ~50 kyr (z ≈ 3400) | Our cosmology |
| Recombination / CMB | ~372 kyr (z ≈ 1090) | Our cosmology + Planck |
| Dark ages | 0.37 – ~100 Myr | Model |
| First stars | ~100 – 250 Myr (uncertain) | Models; JWST constraints evolving |
| Reionization | ~0.3 – 1 Gyr (z ≈ 15 → 6) | Observations (CMB, quasars, JWST) |
| Cosmic noon (peak star formation) | ~3.3 Gyr (z ≈ 2) | Madau & Dickinson 2014 |
| Solar System forms | 4.568 Gyr ago (≈ 9.22 Gyr) | Meteorite dating |
| Today | 13.79 Gyr | — |

### 15.4 Out of scope for Phase 2

- Real search over catalogues (Phase 8/9).
- Era visual states driven by the timeline, the zoomable timeline and speed semantics (Phase 5).
- Camera fly-to from search or the panel (Phase 4/9).
- New 3D visuals (Phase 3 onwards). The backdrop stays the precision lab, or a neutral starfield if you prefer.

**Rough effort:** 1–2 weeks of work at the pace of Phase 1. Most of the risk is in the design iterations at the two gates (2.1 and 2.8), not in the engineering.

---

### 15.5 Phase 2 — results and review

**Result:** approved by you on 2026-12-06 after reviewing the gallery (`?view=gallery`) and the live main view.

| # | Criterion | Result |
|---|---|---|
| 2.A | Direction chosen; tokens only | Met. Telemetry; `npm run lint:tokens` blocks raw colours in `src/ui`; a test fails on any undefined `var(--…)` |
| 2.B | Contrast ≥ 4.5:1 | Met. All text tokens on the void, on panels, and on panels over a bright backdrop (tokens.test.ts) |
| 2.C | Timeline mapping | Met. Monotonic and round-trip tests; adaptive ticks tested at every zoom from ×1 to ×10¹³ |
| 2.D | All components in all states | Met. Gallery |
| 2.E | Keyboard, focus, ARIA, reduced motion | **Partly.** Every key path verified by automation; `prefers-reduced-motion` honoured; **a manual screen-reader pass is still open** (carried forward) |
| 2.F | No overflow at 1440/1024/768/375 | Met |
| 2.G | UI < 1 ms/frame while playing | Met. +0.08–0.10 ms (0.07 ms zoomed) |
| 2.H | Check passes, no console errors | Met. 110 tests |
| 2.I | Your approval | Met. 2026-12-06 |

**Delivered beyond the plan (on request):** a zoomable timeline (part of Phase 5, pulled forward) and a search preview pane. Also recorded: the compute architecture decision (§6.1).

**Bugs found by testing and fixed during the phase:**
- CSS variables silently undefined (camelCase vs kebab-case).
- Epoch buttons hidden from assistive tech inside `role="slider"`.
- First timeline draft cost 1.1 ms/frame.
- Colliding tick labels.
- Duplicate labels at mid zoom.
- Manual panning undone by follow-playhead.
- Loose search matches outranking relevant ones.
- Hero readout overflowing at 10⁻³⁶ s.
- Timeline label rules keyed to viewport rather than timeline width (now container queries).

**Decisions recorded:**
- Real components plus a gallery instead of static mockups.
- Sample objects always flagged "Sample data".
- Catalogue values are shown "as observed today", with a note when viewing the past.
- Shortcuts are defined once (`ui/shortcuts.ts`).
- Per-viewer preferences use browser storage with safe fallback.

**Carried forward:**
- Manual screen-reader pass (NVDA/VoiceOver) — before public release.
- Two-finger pinch-to-zoom on touch screens (−/+ buttons work).
- Manual check that hovering a panel keeps the auto-hidden UI awake.
- Even-speed playback (Phase 5).
- Camera fly-to (Phase 4).
- Production bundle > 500 kB, mostly Three.js (Phase 11 code-splitting).
- Sample objects replaced by catalogues (Phase 8).

---

## 16. Phase 3 — Core 3D environment: objective and acceptance criteria

> Status: **complete — approved by you on 2026-12-16** (results in §16.4).

**Objective:** replace the Phase 1 test patterns with a rendering pipeline and a starfield that look like space. This means physically motivated star colours and brightness, HDR with bloom and filmic tone mapping, a settled depth-buffer strategy for 10⁻³ m … 10²⁷ m, shaders that are safe at cosmic distances, and an automatic quality governor so it stays smooth on weaker hardware. This is the visual foundation every later phase draws on.

**Reference machine:** this development PC (NVIDIA GeForce GTX 1060 6GB, a 2016 mid-range GPU) at 1440 × 900 in the browser pane. A "low tier" is simulated by forcing the lowest quality settings.

### 16.1 Steps

| Step | What |
|---|---|
| 3.0 | **Render pipeline:** half-float HDR render target → bloom → filmic tone mapping (AgX) → output with dithering. Pipeline stages can be switched in the dev panel for comparison |
| 3.1 | **Depth strategy decision:** measure reversed-Z with a float depth attachment (needs `EXT_clip_control`) against the current logarithmic depth buffer on a z-fighting test and a fill-rate test. Keep the winner with the other as fallback; record it (§14.2 follow-up) |
| 3.2 | **Cosmic-scale shader safety:** a shared shader chunk for camera-relative distance and brightness that never squares view-space coordinates (float32 overflows at ~1e19 m squared); a test scene from 1 m to 10²⁷ m |
| 3.3 | **Star renderer** (instanced point sprites): colour from temperature via the blackbody → sRGB curve; brightness from luminosity and distance (inverse-square, magnitudes); a point-spread sprite that stays sharp (no blobs); near stars as spheres with limb darkening |
| 3.4 | **Procedural galaxy starfield** (labelled *Procedural*): ~100k–1M stars in an exponential disk + bulge with spiral density, and a realistic distribution of stellar types and temperatures. It's a placeholder until the real catalogues in Phase 8 and is replaced, not extended, then |
| 3.5 | **Quality governor:** watches frame time; adjusts pixel ratio, bloom resolution and particle budget in tiers (low/medium/high) with hysteresis; manual override in the help/settings overlay |
| 3.6 | **New default scene:** the main view shows a sun-like star inside the procedural galaxy, with the cosmic web far behind. The precision lab moves to `?view=dev` only |
| 3.7 | **Review:** performance numbers, screenshots in the gallery, your visual sign-off |

### 16.2 Acceptance criteria

| # | Criterion | How it is verified |
|---|---|---|
| 3.A | HDR → bloom → AgX tone mapping → sRGB output, no visible banding in dark gradients | Visual check + toggles in the dev panel |
| 3.B | Depth decision made from measurements; no z-fighting or clipping for objects from 1 mm to 10²⁷ m | Test scene and recorded numbers |
| 3.C | Star colours match the blackbody curve (e.g. 3,000 K orange, 5,800 K near-white, 10,000 K blue-white) within a stated tolerance; 5 magnitudes = ×100 in flux | Unit tests against reference values |
| 3.D | ≥ 60 fps with ≥ 100k stars at high tier on the reference machine; ≥ 30 fps at low tier | Measured in the browser, recorded here |
| 3.E | The governor lowers quality within ~2 s of sustained frame time > 20 ms and raises it again with hysteresis (no oscillation) | Unit tests on simulated frame-time series + live check |
| 3.F | Star/point shaders valid at camera distances from 1 m to 10²⁷ m (no NaN, flicker or vanishing) | Test scene sweep |
| 3.G | It looks like space: sharp stars, natural colours, no cartoon glow | Your visual sign-off on screenshots and the live view |
| 3.H | `npm run check` passes; no console errors; UI frame budget from Phase 2 still holds | CI command + browser |

### 16.3 Out of scope for Phase 3

- Navigation and fly-to (Phase 4).
- Timeline-driven era visuals (Phase 6).
- Real catalogues (Phase 8).
- WebGPU (Phase 11).
- Nebulae and volumetric effects (Phase 6–7).

**Rough effort:** 1–2 weeks. The main risks are visual taste (3.G) and performance on the 2016 GPU with bloom at full resolution (3.D). The governor exists to handle the second.

### 16.4 Results (2026-12-16)

All measured on the reference GTX 1060 (ANGLE / Direct3D 11) at 1440 × 900. The gallery (`?view=gallery#phase3`) carries the same checklist with links to every live view.

| # | Result |
|---|---|
| 3.A | Met. HDR half-float target (MSAA ×4 at high), excess-only capped bloom, AgX, sRGB + interleaved-gradient dither; toggles in the dev panel. Bug fixed on the way: the whole frame was sRGB-encoded twice (RenderPass clears with a clear value computed for the screen); the background now lives on the scene and measures (2, 3, 8) as designed. |
| 3.B | Met. **Depth lab** (`?view=depth`): three nested sphere pairs (green outside red) with radius gaps ε = 10⁻³ / 10⁻⁴ / 10⁻⁵ (relative depth gaps ≈ ε/7), self-similar from r = 1 mm to 10²⁷ m. Red pixels leaking through, per gap: **reversed-Z 0 / 0 / 14–32** at every scale (≈ 0.07 % of the sphere, at grazing rims only, scale-independent); **log depth 0 / 4 / 56–93**, and **0 / 132 / 4716 (15 %) at 1 mm** near the near plane. **Decision: reversed-Z with a 32-bit float depth texture**; log depth stays as the automatic fallback where `EXT_clip_control` is missing (`?depth=log` forces it). Fill-rate comparison was not possible: both modes are vsync-locked at 75 Hz on this GPU; reversed-Z also avoids per-fragment depth writes, keeping early-Z. |
| 3.C | Met. `stars.test.ts`: illuminant A and D65 chromaticities within 0.004, colour ordering, LUT within 1 %, magnitude identities (Sun from 1 AU ≈ −26.74). |
| 3.D | Met. 300 000 stars: 75 fps vsync-locked at **both** high and low tiers (p50 13.3 ms, p95 13.4 ms). A genuinely slower machine has not been measured (carried into Phase 11). |
| 3.E | Met. 9 unit tests (step down, cooldown, clamps, hysteresis, vsync-locked displays step up, no step-up when GPU-bound, exponential back-off, warm-up, spikes). Live: auto holds high after load. Manual override (Auto/High/Medium/Low) in the help overlay, remembered per viewer; verified it applies instantly (canvas 1440 → 1080 px at low) and survives a reload. |
| 3.F | Met. Depth-lab star with distance-tracking exposure: identical peak brightness from 1 mm to 10²⁷ m, no NaN or vanishing. Bug fixed: a distance clamp of 10⁻¹² pc (~31 km) made stars closer than that far too faint; now 10⁻²⁴ pc. |
| 3.G | **Met — approved by you on 2026-12-16.** Sun glare tuned by measured profile (glare at 2 R: 174 → 104; at 6 R: 51 → 3). |
| 3.H | Met. `npm run check` green, 131 tests; no console errors in main, dev, depth and gallery views. |

**Carried forward:** low-tier fps on a slower machine (Phase 11); the cosmic-web test pattern still blooms slightly at the "Cosmic web" preset (replaced in Phase 6).

---

## 17. Phase 4 — Navigation: objective and acceptance criteria

> Status: **complete — approved by you on 2026-12-19 (results in §17.4).**

**Objective:** replace the Phase 1 orbit camera with real navigation that feels the same at every scale: orbit any object, fly freely with speed that adapts to where you are, and **go to** any target with a smooth cinematic flight that crosses frames (star system → galaxy → Local Group) without pops, jitter or clipping. This turns on the features Phase 2 left waiting (search Enter and the info panel's "Fly to"), and it is the base that Voyage mode (§8.1, phase 4b) builds on.

**Reference machine:** as in Phase 3 (GTX 1060, 1440 × 900).

### 17.1 Steps

| Step | What |
|---|---|
| 4.0 | **Navigation core:** a camera *pose* (frame, float64 position, orientation) owned by the engine, plus pluggable *controllers* (orbit, free fly, transition) that read input intents and update the pose. Input is a separate layer (pointer, wheel, trackpad pinch, touch, keyboard → intents), so Voyage can add a ship controller later without touching input or rendering. Replaces `OrbitRig`. Pure, time-driven logic so it can be unit-tested |
| 4.1 | **Navigation targets:** a structured record per target (frame, float64 position in its parent, physical radius, influence radius), separate from the display facts in `content/objects.ts`. Targets for this phase: the Sun, a few nearby stars (α Centauri, Sirius, Betelgeuse), the galactic centre (Sgr A*), the LMC, M31 and M33, inside a new **Local Group** frame. Positions from rounded RA/Dec/distance, labelled **Sample** until Phase 8 brings catalogues. Each target gets a simple marker (point + name, fading by distance) so you can see where you are going |
| 4.2 | **Orbit mode, upgraded:** orbit the focused object; logarithmic zoom with inertia; minimum distance from the object's radius so the camera can never enter a star or planet; trackpad pinch and touch (one finger orbit, two fingers pinch/rotate); keyboard zoom and orbit |
| 4.3 | **Free fly:** WASD/QE (or arrows) to move, mouse drag to look (optional pointer lock), Shift for boost. **Scale-aware speed:** `speed ≈ k · distance to the nearest surface`, so approaching the Sun and approaching a galaxy take similar time. Smooth acceleration; never passes through a surface |
| 4.4 | **Automatic re-parenting:** the camera moves into the deepest frame whose influence radius contains it (and back out), so its coordinates always stay small and metric. Position and orientation must be continuous across the switch (float64, exact composition) |
| 4.5 | **Go-to flights:** path planned in log-distance space: zoom out to a scale that sees both ends, move across, zoom in (the "smooth zooming and panning" path of van Wijk & Nuij, 2003). Duration grows with the log of the distance ratio, within about 1.5–6 s; re-parents during flight; arrives framed by the target's radius. Any user input interrupts it instantly. With reduced motion on, a short fade replaces the flight. A "back" history returns to previous views |
| 4.6 | **UI wiring:** search Enter and the info panel's "Fly to" start a flight; telemetry shows the current frame, range and speed; new shortcuts (fly mode, back, reset view) appear in the help overlay automatically; the dev panel shows controller state and re-parent events |
| 4.7 | **Review:** measured flight tests, gallery update, your sign-off on how it feels |

### 17.2 Acceptance criteria

| # | Criterion | How it is verified |
|---|---|---|
| 4.A | Go-to chain **Sun → Milky Way overview → M31 (Local Group)** completes in **under 10 s** in total, with no pops, jitter or clipping | Scripted flight in the browser; per-frame log of camera pose and target screen position |
| 4.B | **No jitter:** a target held still on screen moves less than 0.5 px between frames at any scale from 1 m to 10²⁶ m | Scripted check at several scales |
| 4.C | **Re-parenting is seamless:** camera world position is continuous to better than 10⁻⁹ relative across a frame switch, and the rendered image does not jump | Unit tests + pixel comparison before/after a switch |
| 4.D | **Scale-aware speed:** in free fly, the time to go from 10× to 2× an object's radius is the same within a factor of 2 for objects from planet size (10⁷ m) to galaxy size (10²¹ m) | Unit tests on the speed model + live check |
| 4.E | **Never inside a surface:** orbit, fly and go-to keep the camera outside every target's radius; the near plane never cuts visible geometry | Unit tests + scripted approach to the Sun |
| 4.F | **Go-to behaviour:** duration within 1.5–6 s and growing with the log of the distance ratio; interruptible within one frame by any input; reduced motion respected; back history works | Unit tests on the path planner + browser check |
| 4.G | **Input coverage:** mouse, trackpad (pinch), touch and keyboard all work, are listed in the help overlay, and don't conflict with timeline or search keys | Browser check (touch emulated) |
| 4.H | **UI integration:** search Enter and "Fly to" work for every target in 4.1; telemetry shows frame, range and speed | Browser check |
| 4.I | **Performance:** navigation adds under 0.3 ms CPU per frame; frame rate holds during flights at the high tier | Measured |
| 4.J | `npm run check` passes; no console errors | CI command + browser |
| 4.K | It feels right: smooth, predictable, never lost | Your sign-off |

### 17.3 Out of scope for Phase 4

- Real catalogues and their positions (Phase 8); targets here are a small labelled sample.
- Representation changes by scale, such as galaxy point → impostor → particles (Phase 7); markers stand in until then.
- Moving orbits (Phase 10); targets are fixed in their frames for now.
- Voyage's ship, cockpit and goals (phase 4b), gamepad and VR.
- Authored guided journeys (Phase 12) and shareable view links (Phase 9).

**Decisions taken by default** (say if you want otherwise): free fly uses mouse drag to look, with pointer lock optional; orbit stays the default mode; a go-to switches to orbit around the target on arrival.

**Rough effort:** 1.5–2.5 weeks. The main risks are the feel of go-to flights across 15+ orders of magnitude (4.A, 4.K) and touch gestures on real devices (only emulated here).

### 17.4 Results (2026-12-16)

| # | Result | Status |
|---|---|---|
| 4.A | Browser, scripted: Sun → Milky Way 3.48 s, → M31 1.63 s (5.1 s total). Unit test: no frame moves more than 25 % of the view scale | pass |
| 4.B | Markers moved 0 px over 60 idle frames at 40 AU, 600 pc, galaxy, Local Group and cosmic scale (idle orbit is bit-identical) | pass |
| 4.C | Position and view direction continuous to < 10⁻⁹ / 10⁻¹² across frame switches (`pose.test.ts`); the Sun → galaxy flight switches frames 4 times | pass |
| 4.D | Same approach time (10r → 2r) for a 10⁷ m planet and the Sun, within ×2; speed = k · distance to the nearest surface | pass |
| 4.E | Orbit zoom, full-boost fly-in and go-to stay outside 1.02 R; near plane = 10⁻⁴ × reference distance | pass |
| 4.F | Duration 1.5–6 s, grows with path length; input interrupts in the same frame without a jump; reduced motion jumps with a 0.4 s fade; back history (20 views) | pass |
| 4.G | Mouse drag, wheel, WASD/QE/Shift and F/B/H verified; help overlay has a Navigate group; trackpad pinch and touch implemented but **not tried on a real device** | partial |
| 4.H | 12 targets via search Enter, the info panel's "Fly to" and clickable markers; telemetry shows range (with target), speed and mode | pass |
| 4.I | Navigation 0.04 ms CPU per frame (browser) | pass |
| 4.J | `npm run check` passes, 154 tests; no console errors | pass |
| 4.K | Your sign-off | pass — approved 2026-12-19 |

**How it works (for later phases).** `src/nav/`: `Navigation` owns the pose and three controllers (orbit, fly, flight); `pose.ts` re-parents into the deepest frame whose influence sphere contains the camera; `zoomPan.ts` is the van Wijk–Nuij path in a numerically stable form. A flight is computed in its start frame for the first half and in its end frame for the second, so both ends stay precise. Mid-flight the view tilts down (up to 0.5 rad), so the camera arcs over the line instead of backing through the start object. `input.ts` turns DOM events into intents; Voyage (4b) can add a ship controller on the same pose.

**Design changes made during the phase.**
- The default scene gained a Local Group frame and 12 sample targets (`scenes/sampleTargets.ts`, rounded SIMBAD/NED positions, labelled Sample) with procedural stand-ins: M31, M33 and LMC galaxies, Pleiades and Orion clusters, and modeled stars for Proxima, Sirius and Betelgeuse. Virgo and Laniakea are markers only.
- Exposure: everything inside a galaxy now shares that galaxy's distance-based exposure (stand-ins with their own exposure glared from far away).
- Known nits: overlapping marker labels (e.g. Milky Way / LMC from the Local Group view); Earth and Jupiter have no position until orbits (Phase 10).

---

## 18. Progress log

| Date | Phase | Notes |
|---|---|---|
| 2026-11-28 | 0 | Planning document written. |
| 2026-11-28 | 1 | Foundation implemented and verified (§13–14). Local git repo initialised; nothing committed yet. |
| 2026-11-28 | 1 | Foundation review (own + independent): 13 findings fixed (§14.1), decisions and forecast recorded (§14.2–14.3). 53 tests. |
| 2026-11-30 | 2 | 2.0–2.1: housekeeping, timeline mapping, epoch content, two style boards. **Direction B "Telemetry" chosen.** |
| 2026-11-30 | 2 | 2.2–2.3: design tokens (`ui/theme/tokens.ts` → CSS variables), WCAG contrast tests (2.B) assuming a blurred bright-starfield backdrop of rgb(70, 78, 90) behind panels, token-only colour check in `npm run check` (2.A), main-screen shell with live telemetry, current epoch and breakpoints; no overflow at 1440/1024/768/375 px. Dev panel on the backtick key; `?view=dev` keeps the Phase 1 view. 73 tests. |
| 2026-12-02 | 2 | 2.4: timeline component (`ui/timeline/`): segmented ruler, 7 labelled key epochs (jump buttons in two rows) + minor epoch ticks, uncertain ranges hatched, live playhead with flag, hover readout, drag scrubbing (pauses and resumes playback), keyboard (arrows, Shift = fine, PageUp/Down, Home/End), play/pause/reverse/rate (real time … 1 Gyr/s). **2.G measured:** playback adds 0.08–0.10 ms main-thread time per frame (paused 0.27 ms → playing 0.35 ms; first version cost 1.1 ms and was fixed by throttling text readouts to 20 Hz and moving the playhead imperatively). Fixes found while testing: token generator emitted camelCase CSS variables (`--c-lineStrong`) so `var(--c-line-strong)` silently resolved to nothing — now kebab-case, and a test fails on any undefined `var(--…)`; epoch buttons were inside `role="slider"` (hidden from assistive tech) — slider is now a sibling element; tick labels collided below 1280 px — primary/secondary labels with spacing tests. 79 tests. |
| 2026-12-02 | 2 | 2.4b (requested): **zoomable timeline** — wheel/pinch zoom around the cursor, Shift+wheel or horizontal scroll to pan, −/+/Fit buttons, keys + − 0; zoom from ×1 to ×10¹³ (≈ 0.8-day window; track positions near the present resolve ~1 min, see `view.ts`). Adaptive ticks (`viewTicks.ts`): log decades with 2×/5×/1–9× fill-ins, linear nice steps with "anchor + offsets" labels when more than 3 decimals would be needed, and UTC calendar years → months → days → hours near the present; flag and hover switch to UTC date-time there. Overview strip while zoomed (where you are; click/drag to pan). The view follows the playhead when time moves (playback, jumps, keys) but respects manual panning. Playback while zoomed adds 0.07 ms/frame. 92 tests. Part of Phase 5's "zoomable timeline" is therefore done; even-speed playback is still Phase 5. |
| 2026-12-03 | — | Compute architecture decided (§6.1): three tiers — analytic/precomputed; in-browser WebGPU + Rust→WebAssembly; offline native Rust. No live simulation server. Hosting must support COOP/COEP headers (Cloudflare Pages / Netlify, not GitHub Pages). |
| 2026-12-03 | 2 | 2.5: **search palette** (`ui/search/`, `search/search.ts`). Opens with `/`, Ctrl/⌘+K or the top-bar button. Accessible combobox in a modal dialog: ↑/↓, Enter, Esc, focus trapped and restored. States: suggestions, grouped results with match highlighting, no-results hint, live result count. Index covers all 13 epochs (with aliases such as CMB, BBN, Pop III) and 14 **sample** objects (`content/objects.ts`, rounded textbook values flagged "Sample data" until Phase 8). The `ObjectInfo` schema is shared with the upcoming info panel. Epoch results jump the timeline; objects set `store.selectedId` (a temporary readout shows it until 2.6). Loose subsequence matching is a typo fallback only. 101 tests. |
| 2026-12-04 | 2 | 2.5b (requested): **search preview pane** — the palette becomes two-pane on wide screens; the highlighted result is previewed before opening. Epochs: time (from/until for ranges), z, CMB temperature, scale factor (from the reference cosmology), position on a mini timeline, provenance/uncertainty, basis. Objects: type, aliases, up to 4 key facts (uncertain values marked ±), summary, sources, sample flag. States what Enter does today; camera fly-to waits for Phase 4 navigation. Hidden below 760 px. |
| 2026-12-04 | 2 | 2.6: **info panel** (`ui/panel/InfoPanel.tsx`). Opens on selection (search; picking in Phase 9), closes with × or Esc. Shows name, aliases, provenance and type chips, sample flag, all facts with uncertain values marked ±, **partial-data placeholders** for expected but missing fields ("not in catalogue", per kind in `content/objectCatalog.ts`), summary, sources, and a disabled "Fly to" stating it arrives in Phase 4. **Time honesty:** when the timeline is not at the present, a note says the values describe the object as observed today. States: loading (skeleton), ready, error (not found); async catalogue API with a synchronous cache path for Phase 8. Focus moves to the panel heading on selection. Bottom sheet below 960 px. Replaces the temporary selection readout. 105 tests. Loading/error states will be shown in the 2.8 gallery (sample data is always in memory). |
| 2026-12-04 | 2 | 2.7: **cinema mode and shortcuts.** Shortcuts are defined once (`ui/shortcuts.ts`) and drive both the global handler and the `?` help overlay: Space play/pause, R reverse, [ ] slower/faster, T focus timeline, / or Ctrl+K search, Esc close (search → help → cinema → panel), C cinema, ? help, ` dev panel; keys never fire while typing, and a focused button keeps Space. **Auto-hide:** the interface fades after 5 s without activity (cursor hidden too) unless a dialog is open or the pointer rests on the top bar, telemetry, panel or timeline; any input restores it; per-viewer on/off in the help overlay (localStorage, safe when unavailable). **Cinema mode (C):** hides all chrome and makes it `inert` until C/Esc; a hint appears briefly. Verified in browser; hover keep-awake relies on CSS `:hover` and was not automatable (manual check). 110 tests. |
| 2026-12-06 | 2 | 2.8: **design gallery** at `?view=gallery` (no 3D engine): acceptance checklist, foundations (colour tokens with computed contrast ratios, type scale), and every component in its states using the real components with isolated stores — top bar (paused/playing), telemetry (today, recombination, first stars, 10⁻³⁶ s), timeline (full, playing reversed, zoomed at cosmic noon, zoomed near today), search (suggestions, grouped results, alias match, no results), info panel (ready, partial data, uncertain + time note, loading, error), shortcuts overlay, cinema hint, and a live 375 px phone frame. **Found and fixed via the gallery:** the hero time overflowed at 10⁻³⁶ s (long values now shrink); timeline label hiding used viewport media queries, now **container queries** on the timeline's own width; zoomed tick spacing now follows the ruler's measured pixel width. Components gained embedding props (`initialView`, `initialQuery`, `embedded`). 110 tests. Awaiting the design sign-off (criterion 2.I). |
| 2026-12-06 | 2 | **Phase 2 approved** by you. Results and review in §15.5 (screen-reader pass carried forward). |
| 2026-12-06 | 3 | Phase 3 (Core 3D environment) defined in §16, awaiting approval. |
| 2026-12-15 | 3 | 3.0–3.5 implemented. **HDR pipeline** (`render/Pipeline.ts`): half-float target with 32-bit float depth, MSAA ×4 at high tier, UnrealBloom (threshold 1.0), AgX tone mapping, sRGB output with dither; bloom and tone mapping toggles in the dev panel. **Depth:** renderer requests reversed-Z with log depth as fallback; the GTX 1060 (ANGLE/D3D11) gets **reversed-Z**; `?depth=log` forces the fallback, which renders the same scene with unchanged floating-origin precision (0.10 µm at the probe). **Stars** (`physics/stars.ts`, `render/StarMaterial.ts`): blackbody colours (CIE fit, tested against illuminant A and D65 chromaticities), apparent magnitude per vertex from absolute magnitude and distance, flux-scaled PSF sprites, float32-safe length maths. **Default scene** `scenes/milkyWay.ts`: 300 000-star procedural spiral galaxy (bulge + 4 arms, young stars in arms), limb-darkened Sun at 8.2 kpc with a point → disc hand-over, the cosmic-web test pattern faded out inside 0.5 Mpc of the galaxy; presets Sun, Solar neighbourhood, Local stars, Galaxy, Cosmic web (`?preset=`). **Quality governor** (`engine/quality.ts`): high/medium/low tiers (pixel ratio, MSAA, bloom, particle fraction), auto mode by default. **Measured on GTX 1060, 1440×900:** high and low both hold the display's 75 Hz vsync with 300k stars (p50 13.3 ms, p95 13.4 ms) — 3.D met with headroom. **Bugs found and fixed:** (1) the whole frame was sRGB-encoded twice — RenderPass clears the HDR target with autoClear off using a clear value computed for the screen; the background now lives on the scene so it is linearised per target (background measured (2, 3, 8) as designed); (2) the governor could never step back up on a vsync-locked display (frame intervals can't beat the refresh period) and treated load-time shader compiles as slowness — it now counts "at the best interval seen" as headroom, ignores 3 s of warm-up and the seconds after a tab returns, and backs off exponentially instead of flapping. 131 tests. **Not yet done:** formal depth sweep 1 mm → 10²⁷ m, low-tier fps on a slower machine, gallery update, visual sign-off. |
| 2026-12-16 | 3 | **Sun glow tuned** (requested). Measured the glare profile around the Sun preset (brightness 0–255 at multiples of the disc radius R) instead of judging by eye. Before: 174 at 2 R, 132 at 3 R, 51 at 6 R — a frame-wide fog. Causes: (1) the stock bloom high-pass passes a pixel's *whole* value once over the threshold, so a large disc poured its full radiance into every blur level; (2) the bloom "radius" blends each mip weight towards 1.2 − w, lifting the widest level from 0.05 to ~0.43. Fixes in `render/Pipeline.ts`: bloom takes only the energy above the threshold, capped at 2 per pixel (`BLOOM_EXCESS_CAP`); radius 0 with explicit mip weights 1 / 0.7 / 0.4 / 0.2 / 0.08 (`BLOOM_MIP_WEIGHTS`). After: 104 at 2 R, 54 at 3 R, 23 at 4 R, 3 at 6 R — a contained corona on a dark sky. Star halos and the galaxy are unchanged in character; the cosmic-web haze is gone. Sun surface: quadratic solar limb-darkening law (a 0.47, b 0.23) per channel (blue darkens more → warmer limb), intensity 3.2. The disc still reads nearly white to the rim because AgX maps everything above ~1.5 to white — consistent with ordinary photographs of the Sun. Dev-server note: Vite's watcher on this Windows drive sometimes misses a second quick write to the same file; touch the file if a change doesn't appear. |
| 2026-12-16 | — | **Product modes added to the plan (§8.1):** landing page with Timeline (current), Voyage (character travel through the same universe, phase 4b) and Sandbox (build-your-own systems with N-body gravity and real mass thresholds; prototype phase 13, full mode phase 14). Sandbox stays a separate world. Core phases continue first. |
| 2026-12-16 | 3 | 3.1/3.2/3.5/3.7 completed: **depth lab** (`?view=depth`) sweep 1 mm → 10²⁷ m — reversed-Z 0 leaks at 10⁻⁴ relative gaps at every scale, log depth leaks and fails near the near plane → reversed-Z chosen (§16.4); star shader verified across the same range after fixing a 31 km distance clamp; quality override in the help overlay (persisted); gallery Phase 3 section with checklist and live-view links; dev-only `__uttRenderFrame` hook so sweeps run without animation frames. 131 tests. Awaiting visual sign-off (3.G). |
| 2026-12-16 | 3 | **Phase 3 approved** by you. Results in §16.4; carried forward: low-tier fps on a slower machine (Phase 11), cosmic-web test-pattern bloom (replaced in Phase 6). |
| 2026-12-16 | 4 | Phase 4 (Navigation) defined in §17, awaiting approval. Progress log renumbered to §18. |
| 2026-12-16 | 4 | Phase 4 approved and **implemented**: navigation core (`src/nav/`), orbit with inertia, scale-aware free fly, automatic re-parenting, van Wijk–Nuij go-to flights with back history, 12 sample targets with markers, search / "Fly to" / telemetry wiring. Results in §17.4; 154 tests. Awaiting your sign-off on feel (4.K). |
| 2026-12-19 | 4b | **Voyage design** added (§8.2): third-person ship with chase camera, local flight, surroundings map (mini + full 3D, by level), fast travel with charge/jump/transit/exit effects reusing the Phase 4 flight planner, discovery log; honesty rules for FTL; steps 4b.1–4b.5, draft criteria and placement right after Phase 4. Roadmap row 4b updated. |
| 2026-12-19 | 4 | **Phase 4 approved** by you. Carried forward: touch/pinch on a real device (4.G), overlapping marker labels. |
| 2026-12-26 | — | **Plan rewritten as draft 2** (PROJECT.md): honest review of the build (F1–F7), milestones by visitor experience, Phase 5 "Time machine" defined; draft-1 sections moved to ARCHITECTURE.md, HISTORY.md and VOYAGE.md. **Approved** by you the same day, with its recommended decisions. |
| 2026-12-26 | 5 | Phase 5 "Time machine" implemented; results in §19. 164 tests. **Approved** by you; partial and unmeasured criteria (5.B, 5.D, 5.E, 5.G, automated screenshots) carried forward. |

---

## 19. Phase 5 — Time machine: results (2026-12-26)

Definition: PROJECT.md, "Next: Phase 5". Measured in the in-app browser on the GTX 1060, 1024 × 768 canvas, by rendering frames on demand (`__uttRenderFrame`).

| # | Result | Status |
|---|---|---|
| 5.A | Targets, markers, range readout, flights, info panel and search preview follow each object's birth (`content/lifetimes.ts`); unit test over every target and object | pass |
| 5.B | 12 sampled times were non-black. From inside the Milky Way, 10 Gyr and today look nearly the same | partial |
| 5.C | Same time gave a pixel-identical image after scrubbing away and back | pass |
| 5.D | No scripted frame-difference scrub yet | not measured |
| 5.E | Web positions are q + D(t)·ψ with D from our cosmology (shader); growth tested as monotonic, the shader itself is not unit-tested | partial |
| 5.F | Every era has a caption with a provenance chip (unit test; spot-checked on screen) | pass |
| 5.G | 7.5–9.8 ms per frame including GPU sync at 1024 × 768; not measured at 1440 × 900, at the low tier, or during live playback | partial |
| 5.H | Full story covers the whole history in 90 s (unit test) | pass |
| 5.I | `npm run check` passes; no console errors | pass |
| 5.J | Your sign-off | pass, approved 2026-12-26 |

**Not done:** step 5.7's automated screenshot run. It needs Playwright and a browser download; until then the sweep is manual.

## 20. Milestone 2 results (2026-12-26, before publishing)

Built: landing page, 89 s guided journey with skip, movement hint and Fly button, share links
(in the URL fragment), phone layout fixes, lazy-loaded review views, cosmic web built in slices,
smaller and puffier young galaxies. Checked in the in-app browser on a GTX 1060.

| # | Result | Status |
|---|---|---|
| M2.A | Build: script 257 kB + styles 7 kB compressed, main fonts about 53 kB. Load time needs a host | partial |
| M2.B | Journey 89 s; Skip, Escape, camera input and timeline input end it (Skip/Escape checked) | pass |
| M2.C | Hint and Fly button shown; the 30 s claim needs testers | not measured |
| M2.D | Encode/decode unit-tested; restoring time and place checked by script in the browser, not in an automated test | partial |
| M2.E | 375 px emulation: no sideways scroll, journey bar and caption clear of readouts. No real phone yet | partial |
| M2.F | Keyboard starts and skips the journey; chapters and captions are status regions. No screen reader tried | partial |
| M2.G | 1440 × 900, GPU sync: 2.3–3.0 ms per frame high, 0.8–1.0 ms low. Not real display fps, no low-end device | partial |
| M2.H | `npm run check` passes (169 tests); no console errors | pass |
| M2.I | Five testers | not started |

Carried Phase 5 items: mean pixel difference (0–255) from outside, "cosmic" view: 10 Gyr/today 12.6,
5 Gyr/today 22.4, 1/5 Gyr 20.5. From the "galaxy" view only 0.8, 0.9 and 1.3, so late eras still look
alike from close in. Automated screenshots (5.7) still need the Playwright download.

Fixed while testing: share links to distant views lost the place (`+` in the number), and the
journey asked to fly to the Sun before it existed.

### Visual polish before sharing (2026-12-26)

Galaxy glow, dust lanes and star-forming regions; a colour per era; web exposure fixed (it burnt to
white seen from outside); slow camera drift; opening screen with the galaxy clear; the journey now
ends on the tilted galaxy, not an edge-on streak. `npm run check` passes (171 tests). 4.3 ms per
frame for the galaxy view at 1157 × 889 with GPU sync (GTX 1060). Not rechecked: phone layout with
the new opening screen on a real device, low-end speed, real display frame rate.

### Post-ready (2026-12-26)

Source maps off, icon, description and link-preview tags with a 1200 × 630 image, `?record` mode
(journey without controls), and short windows no longer let the timeline cover the readouts. A full
image address for link previews needs `SITE_URL` at build time, once the site exists.

## 21. Voyage, small version (2026-12-27)

Brought forward before the public preview, at your request. An original ship built from code, chase
view, free flight, boost travel to the 12 sample targets, radar, distances as light-travel time,
`?voyage` address and a button on the opening screen. Ship and travel are labelled fiction.
Checked: boost Sun → Betelgeuse, flight keys, Escape, 375 px layout; 3.3 ms per frame with GPU sync
at 1157 × 889 (GTX 1060); 172 tests pass.

Not built from [VOYAGE.md](VOYAGE.md): hold-to-charge, full 3D map, discovery log, star-coloured
lighting on the ship, inertia and roll. Touch devices can look and boost but not free-fly.

### Two ships (2026-12-27)

Pick "Atlas hauler" or "Pilgrim sphere" in Voyage (remembered). Plating, wear and window textures
are generated in code; reflections, self-shadows, bloom and anti-aliasing added. Both are original
designs; the sphere takes its general idea from a reference image you sent. 4.3 ms per frame with
GPU sync at 1157 × 889 (GTX 1060). Film-level detail would need artist-made models.

## 22. Deep zoom (2026-12-27)

Built: JPL approximate elements for the 8 planets, a short lunar series, mean orbits for Io, Europa,
Ganymede, Callisto and Titan; globes with day and night, spin and tilt, clouds, air, Saturn's rings and
shadows; orbit lines; a calendar (1800–2100) with play speeds; planets and moons in search, markers,
go-to (arrives on the day side) and Voyage. Surfaces are painted in a worker.

| Criterion | Result |
|---|---|
| D.A planets | Pass on sky events: Venus and Mercury transits, two Mars oppositions, the 2020 conjunction, Neptune's discovery. Not compared with Horizons |
| D.B Moon | Pass on three solar eclipses (within 1°) |
| D.C Sun overhead point | Pass (within 2°, three dates) |
| D.D zoom without jitter or popping | For you to watch |
| D.E frame rate | 4.0 ms per frame near Earth, GTX 1060, GPU sync. Low tier and low-end devices not measured |
| D.F first load | 287 kB script gzip plus a 6 kB worker; no images |
| D.G check | 188 tests pass, no console errors |

Limits: surfaces are invented apart from roughly placed coastlines, lunar seas and the Great Red Spot;
other moons' positions along their orbits are approximate; the first close view of Saturn costs one
frame of about 0.16 s; not tried on a real phone.

---

## 23. Real sky (2026-12-27)

**Built:** `npm run data` turns HYG, OpenNGC and the NASA planet table into `stars.bin` (109,389
stars) and `objects.json` (17,462 searchable objects, 15,598 with a position). Real stars are points
with their own near-naked-eye exposure; deep-sky objects are faint dots; going to any object makes its
frame and a generated shape. Sirius, Proxima and Betelgeuse moved to their catalogue positions.

**Found and fixed while testing:**
- The default layer fade (a tenth of cosmic time) left recent layers almost invisible.
- With the galaxy's exposure, 109,000 real stars filled the screen white.
- Invisible glow sprites of the galaxy cost about 30 ms a frame in the Sun view.
- A shared link to a catalogue object loaded the catalogue layers twice.

**Measured** (GTX 1060, 1157 × 889, GPU sync): 7–14 ms per frame at Earth, Sun, local stars, galaxy,
Orion and M13. Search 20–45 ms per keystroke. Data 2.2 MB gzipped, fetched after start.

**Not done or not checked:** low tier and real phone; only 22 objects compared with literature, typed
from memory rather than queried from SIMBAD; Messier galaxy distances typed by hand; most non-Messier
nebulae and many galaxies have no distance and are searchable only; procedural stars are now cleared
within 200 pc of the Sun; no 2MRS.
