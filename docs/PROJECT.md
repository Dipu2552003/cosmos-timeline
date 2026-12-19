# Universe Through Time — Project Document

> Status: **Phases 1 (Foundation), 2 (Visual design), 3 (Core 3D environment) and 4 (Navigation) complete and approved. Next: Voyage 4b.1–4b.2 (§8.2) or Phase 5, to be defined.**
> This is the living project document. It records architecture, decisions, progress, open tasks and known limitations, and is updated at the end of every phase.

---

## 0. Summary verdict

**Feasible, with the right scope.** A browser can render a seamless multi-scale universe with a working cosmic timeline at 60 fps on a mid-range GPU. Gaia Sky, OpenSpace, Celestia and SpaceEngine already prove that multi-scale rendering works; WebGL2 and WebGPU are fast enough to do it in a browser.

**What makes this project different is the time axis.** Almost every existing explorer shows the universe *as it is now*. Few let you scrub from recombination to today and watch structure grow. That is this project's identity, and it is where most of the scientific care has to go.

**The two hardest problems are not graphics:**
1. **Scale continuity.** The same camera has to move from Gpc to km (about 23 orders of magnitude) without jitter, clipping or a visible "loading a different world" seam.
2. **Honest time travel.** Real catalogues tell us where galaxies are *now* (or rather, on our past light cone). They do not tell us what the Milky Way's neighbourhood looked like 10 Gyr ago. The past has to be shown with models, and every model has to be labelled as one.

Everything below is designed around those two problems.

---

## 1. Technical feasibility assessment

| Capability | Feasible in browser? | How | Main constraint |
|---|---|---|---|
| Free 6-DoF flight over ~23 orders of magnitude | Yes | Hierarchical reference frames, camera-relative (floating-origin) rendering, logarithmic depth | Float32 GPU precision (see §4) |
| ~100k–2M stars on screen | Yes | Instanced point sprites, octree LOD, worker-decoded binary tiles | Download size, fill rate |
| Full Gaia DR3 (1.8 B sources) | **No** (not directly) | Pre-built LOD tiles of a curated subset, streamed by view | Bandwidth and storage; only a few million are worth shipping |
| Cosmic web that *evolves* with time | Yes, approximately | Zel'dovich approximation on the GPU: `x = q + D(t)·ψ(q)` from a precomputed displacement field | Valid in the linear and quasi-linear regime only; documented |
| Full N-body cosmological simulation in browser | **No** | Use the approximation above, or snapshots from published simulations (IllustrisTNG / Millennium) | Compute, and data volume for snapshots |
| Cosmic expansion a(t), z(t), T(t) | Yes, exact for the chosen model | Integrate the Friedmann equation (ΛCDM, Planck 2018) offline, then lookup tables | Model dependence, which we disclose |
| Galaxies appearing and evolving over time | Yes, as a model | Per-galaxy formation epoch and morphology evolution, driven procedurally from statistics | Not tracking real individual histories, which nobody can |
| Solar-system orbits at any date | Yes | Keplerian elements with secular rates (JPL), or VSOP87 | Accuracy degrades outside roughly ±3000 yr; earlier deep time is shown schematically |
| Exoplanet systems | Yes, partially | NASA Exoplanet Archive elements; Kepler orbits | Many orbits are incomplete (no inclination or Ω); we must not invent them |
| Search across ~200k named objects | Yes | Offline-built index, client-side fuzzy search in a worker | Alias handling (M31 = NGC 224 = Andromeda) |
| WebGPU compute | Partially | Available in Chromium, Safari 26+ and recent Firefox; needs a WebGL2 fallback | Feature parity and driver variance |

**Overall:** the MVP (§9) is a realistic 2–4 month solo effort. The full vision (all 12 phases) is a multi-year project, comparable in scope to a small Gaia Sky. Scope discipline is the main success factor.

---

## 2. Proposed system architecture

### 2.1 High-level shape

```
┌───────────────────────────────────────────────────────────────────────┐
│ Offline data pipeline (Python)                                        │
│  catalogues → clean/merge → transform coords → LOD octree tiles →     │
│  search index → cosmology tables → displacement fields → manifests    │
└───────────────────────────────┬───────────────────────────────────────┘
                                │ static files (binary + JSON), CDN
┌───────────────────────────────▼───────────────────────────────────────┐
│ Browser app (TypeScript)                                              │
│                                                                       │
│  ┌──────────── UI layer (React, DOM) ─────────────┐                   │
│  │ Timeline · Search palette · Info panel · HUD   │                   │
│  └───────────────▲──────────────────┬────────────┘                   │
│                  │ subscribe         │ actions                        │
│  ┌───────────────┴──────────────────▼────────────┐                   │
│  │ App state store (time, selection, camera goal, │                   │
│  │ quality, layer toggles)                        │                   │
│  └───────────────▲──────────────────┬────────────┘                   │
│                  │                   │                                │
│  ┌───────────────┴──────────────────▼──────────────────────────────┐ │
│  │ Engine (framework-agnostic TS, imperative)                       │ │
│  │  Clock/Time ─► Cosmology model ─► Frame graph (scale frames)     │ │
│  │  Camera + Navigation ─► Floating origin                          │ │
│  │  Layer registry: CMB · Plasma · CosmicWeb · Galaxies · MilkyWay  │ │
│  │                  · Stars · SolarSystem · Planets · …             │ │
│  │  Data manager (tile streaming, workers, cache, LRU eviction)     │ │
│  │  Object registry (IDs, picking, metadata lookup)                 │ │
│  │  Render pipeline (HDR → bloom → tonemap) · Quality governor      │ │
│  └──────────────────────────────────────────────────────────────────┘ │
└───────────────────────────────────────────────────────────────────────┘
```

**Key principle:** the engine owns the frame loop and all float64 math. React only renders DOM chrome. They talk through a small store. This keeps per-frame code free of React reconciliation and lets the engine be tested headlessly.

### 2.2 The Layer contract (main extensibility point)

Every visual system (CMB, cosmic web, a galaxy, the stars, a planet) is a **Layer**:

```ts
interface Layer {
  id: string;
  provenance: 'observed' | 'simulated' | 'modeled' | 'procedural' | 'artistic';
  scaleRange: [minMeters: number, maxMeters: number]; // camera distance where it matters
  timeRange:  [tStartYr: number, tEndYr: number];      // cosmic time where it exists
  frame: FrameId;                                      // which reference frame owns it
  load(ctx): Promise<void>;                            // lazy, streamed
  visibility(ctx): number;                             // 0..1 from time and scale, drives crossfades
  update(ctx: FrameContext): void;                     // time, camera, quality
  dispose(): void;
}
```

Crossfading by `visibility(time, scale)` is what makes eras and scales blend instead of hard-cutting. Adding a new era or object class means adding a Layer, without touching the core.

### 2.3 Module / folder structure (proposed)

```
universe-through-time/
  docs/                 PROJECT.md (this file), DATA_SOURCES.md, SCIENCE_NOTES.md
  pipeline/             Python data processing (uv/poetry, astropy, numpy, pandas)
    sources/            download scripts (no raw data committed)
    build/              tile + index builders
    tests/              cross-checks against astropy reference values
  web/
    src/
      core/             units, float64 vectors, time, cosmology tables
      engine/           renderer, passes, post-fx, quality governor
      frames/           reference-frame graph, floating origin
      camera/           controls (orbit, fly, go-to), transitions
      layers/           one folder per layer
      sim/              zeldovich, kepler, stellar colour/evolution
      data/             loaders, tile streaming, web workers
      catalog/          object registry, search, picking
      state/            store
      ui/               React components (timeline, search, panel, HUD)
    public/data/        pipeline output (or served from a CDN)
```

---

## 3. Scientific representation strategy

### 3.1 Provenance is a first-class concept

Every layer and every info-panel field carries one of these tags, shown as a small, quiet badge:

| Tag | Meaning | Example |
|---|---|---|
| **Observed** | Measured positions or properties from a catalogue | HYG star position, 2MRS galaxy redshift |
| **Simulated** | Output of a published scientific simulation | IllustrisTNG snapshot |
| **Modeled** | Our computation from an accepted physical model | a(t) from ΛCDM, Zel'dovich web, Kepler orbit |
| **Procedural** | Statistically plausible generated content | Spiral-arm stars of a galaxy that has no resolved data |
| **Artistic** | Representation of something not directly visualisable | Quark-gluon plasma, inflation |

### 3.2 Reference cosmology

- Flat ΛCDM, **Planck 2018** (TT,TE,EE+lowE+lensing+BAO): H₀ = 67.66, Ωm = 0.3111, ΩΛ = 0.6889, plus radiation. Age is about 13.79 Gyr.
- Precompute `t ↔ a ↔ z`, the growth factor D(a), CMB temperature T = 2.7255·(1+z) K, and the Hubble rate H(a) in the pipeline with `astropy.cosmology.Planck18`. Ship them as lookup tables and validate in unit tests.
- The model is swappable, and its parameters are shown in an "About the science" view.

### 3.3 What is shown in each era

| Era (cosmic time) | What the user sees | Provenance |
|---|---|---|
| Inflation, < 10⁻³² s | Abstract field-and-expansion visual, explicitly symbolic | Artistic |
| Quark/hadron/nucleosynthesis, 10⁻⁶ s – 20 min | Hot dense plasma, colour driven by modeled temperature; H/He fractions shown | Artistic + Modeled numbers |
| Photon-baryon plasma → **recombination** (~380 kyr, z ≈ 1090) | Opaque glowing fog that clears; the CMB "last scattering surface" appears as a sphere around the viewer | Modeled; CMB pattern from Planck maps = Observed |
| Dark Ages (0.38 – ~100 Myr) | Near-black, faint density field beginning to clump | Modeled (Zel'dovich) |
| Cosmic Dawn / first stars (~100–400 Myr) | First point sources igniting in densest nodes | Modeled + Procedural |
| Reionization (z ≈ 6–10) | Ionized bubbles growing and merging | Modeled (schematic) |
| Galaxy assembly (1–10 Gyr) | Cosmic web sharpening, galaxies forming at nodes and filaments | Modeled + Procedural (or Simulated with TNG later) |
| Solar system formation (−4.57 Gyr) | Disk → Sun → planets | Modeled (schematic) |
| Present day | Real catalogues: local galaxies, Milky Way stars, solar system, exoplanets | **Observed** |

### 3.4 The "two universes" problem, and the honest solution

Our observed local universe (real galaxies around us) and the evolving early universe cannot be one continuous, data-true object.
- Real catalogues give **present-day positions** (comoving). We can rewind their *spacing* exactly with a(t), because comoving coordinates times a(t) gives physical distance. We cannot rewind their *histories*.
- **Approach:** in the past, real galaxies keep their comoving positions (peculiar motions ignored), are scaled by a(t), and their appearance is modeled: younger, bluer, smaller, more irregular, then fading out before a model-based formation time. They are labelled "modeled history of an observed object".
- At very early times (before ~500 Myr) the view switches to a **representative patch** of universe driven by Zel'dovich, explicitly labelled "a typical region, not our sky".
- Later improvement: constrained simulations of the local universe (e.g. CLUES / SIBELIUS-type results), if data access allows, to link the two honestly.

### 3.5 Light-travel and look-back time

Catalogues are snapshots on our **past light cone**: a galaxy 1 Gly away is seen as it was 1 Gyr ago. The MVP normalizes everything to "present-day comoving positions", which is the standard choice for 3D atlases, and the "About the science" view explains it. A future "what you would actually see" mode can render the light cone itself. That is a uniquely educational feature this project could own.

---

## 4. Coordinate and multi-scale navigation strategy

### 4.1 The precision problem

GPU float32 has about 7 significant digits. With one global coordinate system in metres, an object at 10²⁶ m (the observable universe) has a precision step of about 10¹⁹ m, larger than the solar system. A naive single coordinate system therefore cannot work.

### 4.2 Solution: frame graph + float64 CPU + camera-relative GPU

1. **Frame graph.** A tree of reference frames, each with its own natural unit and origin:
   `Universe (comoving Mpc) → Local Group → Milky Way (galactic, kpc/pc) → Star system (AU, heliocentric/barycentric) → Planet (km, body-fixed)`.
   Each object lives in exactly one frame. Frame-to-parent transforms are float64 and may be time-dependent (orbits, expansion).
2. **Float64 on the CPU.** All positions are stored and composed in JS `Number` (float64, about 15–16 digits), which is enough for any single frame.
3. **Camera-relative rendering (floating origin).** Each frame, compute every visible object's position *relative to the camera* in float64, then hand float32 to the GPU. Precision is best exactly where the user is looking. For large instanced sets (stars, galaxies), upload positions relative to a tile origin, and pass the tile-to-camera offset as a float64-derived uniform per tile.
4. **Depth.** Logarithmic depth buffer (or reversed-Z with a float depth buffer). Near/far planes are set per active scale, plus layered rendering passes for extreme ratios (draw the distant background, clear depth, draw the near scale).
5. **Comoving vs physical.** Cosmic-scale layers store comoving coordinates and multiply by a(t) at render time, so expansion is a single uniform.

### 4.3 Navigation model

| Mode | Input | Behaviour |
|---|---|---|
| **Orbit** (default when something is selected) | drag / wheel / pinch | Orbit the focus object; zoom is *logarithmic* in distance |
| **Free fly** | WASD/QE + mouse, gamepad later | Speed scales with distance to the nearest significant object, so it feels the same at every scale |
| **Go-to** | search, click, journey | Cinematic transition: path interpolated in **log-distance space**, eased, re-parented between frames during flight |

**Scale-aware speed:** `speed ≈ k · distanceToNearestRelevantSurface`. Crossing from 1 Mpc to 1 AU then takes seconds, not hours, and never overshoots.

**Representation changes (LOD by meaning, not just triangles):** a galaxy is a point → a textured impostor → a procedural particle galaxy (billions of stars suggested by about 10⁵ particles plus a density texture) → the real star catalogue blended in near the Sun. A star is a point sprite → a limb-darkened sphere with corona → a surface shader. Crossfades are driven by projected size in pixels, so the user never sees a pop.

---

## 5. Timeline architecture

### 5.1 Canonical time

- `CosmicTime` (`web/src/core/time.ts`) is the single source of truth. It carries **two coordinates advanced together**: seconds since the Big Bang (precise early on) and seconds since J2000.0 (precise near the present). Each is a double-double, so many small steps accumulate without drift. a, z, T, H and the era weights derive from the first; orbits and calendar dates from the second.
- The cosmological present (a = 1) is identified with J2000.0. The timeline runs from 10⁻³⁶ s to "now" (the load time).
- Because every visual state is a **function of t** (not integrated step by step), scrubbing, jumping and time reversal are trivial and deterministic. Systems that do need integration (local N-body later) use cached keyframes.

### 5.2 The 53-orders-of-magnitude problem

From 10⁻³⁶ s to 13.8 Gyr is about 53 orders of magnitude. A linear slider would give the first 380,000 years 0.003% of its width. Solution: a **piecewise track** with honest labelling.

| Track segment | Time span | Scale | Track width (initial) |
|---|---|---|---|
| The first second | 10⁻³⁶ s → 1 s | log | 8% |
| Primordial plasma | 1 s → 380 kyr | log | 12% |
| Dark ages → cosmic dawn | 380 kyr → 1 Gyr | log | 20% |
| Galaxies → today | 1 Gyr → 13.8 Gyr | linear | 60% |

Segment boundaries are visibly marked, so the user is never misled about proportions. An optional "true proportions" toggle shows how tiny the early universe really is, which is itself a memorable moment.

**Zoomable timeline:** near the present the user can zoom the track (Gyr → Myr → kyr → years → days), like a video editor. This unlocks orbital motion at human time scales without a second UI.

### 5.3 Controls

Drag / scrub · click an epoch marker to jump (eased) · play / pause · speed (in *track units per second*, so playback feels even across segments, with an optional "years per second" readout) · reverse · step to next/previous epoch · keyboard shortcuts.

### 5.4 Era state

An `EraModel` maps `t` to a set of weights (`cmbOpacity`, `plasmaHeat`, `webContrast`, `starFormationRate`, `reionizedFraction`, …), computed from the cosmology tables and published fits (e.g. Madau & Dickinson 2014 cosmic star-formation history). Layers read these weights. **Nothing is a prerecorded animation.**

---

## 6. Technology stack, with reasoning

| Concern | Choice | Why | Rejected / deferred |
|---|---|---|---|
| Language | **TypeScript** (strict) | Large codebase, many coordinate types. Units are carried by **naming convention** (`timeYears`, `sinceEpochS`, `distance` = metres unless suffixed) and value types (`CosmicTime`, `Similarity`); branded number types were judged too costly in ergonomics (decision in Phase 1 review) | — |
| Build | **Vite** | Fast, simple, good worker and GLSL support | Next.js: SSR adds nothing to a GPU app |
| 3D engine | **Three.js** (plain, imperative) | Mature, huge ecosystem, instancing/points/post-processing, clean WebGL2 path, WebGPU path available | **React Three Fiber**: great for declarative scenes, but this engine needs exact control over frame order, multi-pass rendering, frame graph and float64 math. R3F mostly adds indirection. Babylon.js: viable but no decisive advantage |
| Renderer backend | **WebGL2 first**, WebGPU evaluated in Phase 11 | WebGL2 is universal and stable; WebGPU (Three's `WebGPURenderer` + TSL) brings compute shaders, useful for particles and Zel'dovich later | Starting on WebGPU-only would exclude users and adds driver risk |
| Shaders | **GLSL** via `vite-plugin-glsl` | Direct control; migrate hot paths to TSL if/when WebGPU is adopted | — |
| UI | **React** + a tiny store (**Zustand**) | The UI is small but stateful (timeline, search, panels); React is familiar and well supported; Zustand works outside React, so the engine can read and write it | Vue/Svelte/Solid would also work; React chosen for ecosystem |
| Animation / easing | **GSAP**, or a small custom tween | Camera transitions and UI motion | — |
| Search | **MiniSearch** (in a worker) over a prebuilt alias index | Fuzzy + prefix search, tiny, fast; supports a few hundred thousand names | Server search: unnecessary for MVP |
| Data format | Binary `Float32Array`/`Uint16Array` tiles + JSON manifests; optional Draco/meshopt compression for meshes | Zero-parse loading, streamable | CSV/JSON for bulk data: too slow and too big |
| Data pipeline | **Python** (astropy, numpy, pandas, astroquery, healpy) | Astronomy's own tooling; correct coordinate transforms and cosmology | A runtime backend: **not needed**. The app is static, so hosting is cheap and simple |
| Simulation compute | **WebGPU compute** (many-body) + **Rust → WebAssembly** in Web Workers (float64, tree/precision work) in the browser; **native Rust** (or established codes) offline | See §6.1 | A live simulation server (C++/Rust): cost per user, latency on every scrub; C++/Emscripten for our own kernels |
| Hosting | Static host + CDN that can send COOP/COEP headers: **Cloudflare Pages or Netlify** (+ R2/object storage for large data) | No server to run; COOP/COEP enable `SharedArrayBuffer` for multi-threaded WebAssembly (§6.1) | GitHub Pages: cannot set those headers |
| Testing | **Vitest** (math, cosmology, frames), **Playwright** (smoke + visual snapshots) | Scientific numbers must be verified against astropy reference outputs | — |

### 6.1 Compute architecture (decision, 2026-12-03)

Heavy physics, such as gravity between many bodies, does **not** run on a live server. Every user scrubs time independently, so a server would need one simulation per user. That gives cost growing with the user count, network delay on every scrub, and less raw throughput than the user's own GPU. Computation is split into three tiers:

| Tier | What | Technology | Scale (order of magnitude, to be measured) |
|---|---|---|---|
| **1 — Analytic / precomputed** (most of what users see) | Expansion a(t), cosmic web growth (Zel'dovich), Kepler orbits, catalogue positions | TypeScript + GPU shaders | Unlimited (formula per object) |
| **2 — Live, in the browser** | Gravity between many bodies, collisions, clusters | **WebGPU compute shaders** for many-body forces (float32); **Rust → WebAssembly** in Web Workers for tree building, high-precision (float64) integration and anything that maps poorly to the GPU | Direct summation ~10⁵ bodies; tree (Barnes–Hut) ~10⁶ |
| **3 — Offline** | Large simulations, data processing, tiles | **Native Rust** (same crates as tier 2) or established codes (e.g. GADGET-4, SWIFT); Python for catalogues | Unbounded; results ship as static data |

- **Rust over C++** for our own kernels: one codebase compiles to WebAssembly (browser) and native (offline runs), mature tooling (`wasm-bindgen`, `wasm-pack`), memory safety.
- **Float64 matters:** WebGPU has no 64-bit floats, so precise orbit integration belongs in Rust/WebAssembly, while bulk many-body forces belong on the GPU.
- **Time travel with integrated simulations:** they are not cheaply reversible, so they store keyframes while running (§5.1), and long or large runs are pre-baked in tier 3.
- **Hosting consequence:** multi-threaded WebAssembly needs `SharedArrayBuffer`, which needs the COOP/COEP response headers, so the host must allow custom headers (Cloudflare Pages / Netlify, not GitHub Pages).

**Follow-ups (not now):**
- Phase 10: add a fixed-step `SimulationSystem` hook to the engine (deferred in §14.3), able to run in a worker.
- Phase 10/11 prototype: one gravity kernel as Rust → WebAssembly vs WebGPU on the same scene, measured on the reference machine, to replace the estimates above with numbers.

---

## 7. Visual design direction

**Mood:** a quiet, dark observatory. The universe is the interface; UI is a whisper on top of it.

- **Rendering look:** HDR pipeline → physically motivated star colours (B–V → temperature → blackbody RGB) → bloom tuned per scale → filmic tone mapping (AgX/ACES) → subtle film grain and vignette. Stars are sharp points with diffraction only on the brightest few, never cartoon glows. Galaxies use dust lanes and colour gradients (old yellow cores, young blue arms).
- **Colour:** near-black blue (#05070C), neutral greys, one warm-white accent for focus and selection. Era tints come from the physics (CMB orange-red, reionization UV-blue), not from a brand palette.
- **Typography:** a refined grotesque for UI (Inter / Neue Montreal-style), a monospace for numbers and coordinates (JetBrains Mono / IBM Plex Mono), with tabular numerals throughout. Large, light-weight era titles that fade in and out with the time state.
- **Layout:**
  - **Bottom:** the timeline, a thin luminous line with epoch ticks that expands on hover/drag. Current-time readout (e.g. `t = 1.21 Gyr · z = 5.3 · T = 17.2 K`).
  - **Top-left:** wordmark plus a quiet scale readout (`viewing ~ 40 Mpc`).
  - **Top-right / `/` or `Ctrl+K`:** a search palette, command-palette style.
  - **Right edge:** the info panel slides in on selection, translucent with background blur, with provenance badges and sources at the bottom.
  - **Hidden by default:** layer toggles, quality, about. Everything auto-hides after a few seconds of inactivity ("cinema mode").
- **Motion:** every camera move eased, nothing instant; UI transitions 200–400 ms; time-driven changes are continuous, never stepped.
- **Accessibility:** keyboard-complete, reduced-motion mode, readable contrast on HUD text, text alternatives for each era.

A clickable visual design mockup (static HTML) is the first deliverable of Phase 2, before any engine work on UI.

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

### 8.2 Voyage mode design: spaceship, map and fast travel (idea, 2026-12-19)

**The experience.** You see your own ship from behind, third person, the way films like *Interstellar* and *Dune* frame their craft: big, heavy and quiet against an enormous sky. The ship is our **own original design** in that grounded, industrial spirit, not a copy of any film's ship. You fly it around a star or a nebula. A map shows what is around you. You pick a destination, press and hold **Engage**, and the ship charges, jumps and drops out close to the object, which you can then explore and scan.

**1. Ship and camera**
- **Chase camera:** behind and slightly above the ship, on a spring so it lags a little in turns and boosts. Mouse orbits the camera around the ship; it eases back behind when you let go. Optional cockpit view (first person) as a later extra.
- **Ship:** one original model (glTF, roughly 30–60k triangles, PBR materials), engine glow, running lights, small thruster puffs when turning. Lit by the nearest star: a directional light from its direction in its blackbody colour, so the ship is warm near Betelgeuse and blue-white near Sirius, and almost black in deep space (rim light only).
- **Scale and precision:** the ship is about 100 m and the camera about 300 m from it, while the scene spans 10²⁶ m. This is exactly what the Phase 3–4 foundation handles: the ship is a float64 pose in the frame graph and is re-parented like the camera, and reversed-Z depth keeps a 100 m hull and stars light-years away in one image without artefacts.

**2. Flying (local)**
- Arcade-Newtonian handling: thrust with W/S, strafe A/D, up and down with Q/E, roll with Z/C, mouse to steer, Shift to boost. The ship has inertia and gentle automatic damping, so it feels heavy but never gets out of control.
- Speed is scale-aware, as in Phase 4 free fly: it follows the distance to the nearest object, so crossing a solar system and crossing a nebula both take seconds. The HUD shows the speed honestly: below c it is shown as a fraction of c; above it, the HUD says "travel mode" (see Honesty).
- You cannot enter stars or planets (Phase 4 surface rule); a proximity warning and auto-brake near surfaces.

**3. Surroundings map**
- **Mini-map** in a HUD corner: a holographic disc with nearby objects (stars, nebulae, clusters, planets when Phase 10 has them) as icons with names and distances, oriented to the ship's heading.
- **Full map (M):** a 3D holographic map you can rotate and zoom, in levels: *system* (AU), *neighbourhood* (≈50 ly), *galaxy* (kpc, the spiral seen from above with "you are here"), *Local Group* (Mpc). Each level has a reference grid in the galactic plane and height lines from objects to the grid, so 3D positions are readable.
- Click an object → card with its type, distance, real light-travel time and a **Set course** button. Filters: stars, clusters, nebulae, galaxies, visited, unvisited.
- Data: works with the 12 Phase 4 sample targets first; becomes rich when Phase 8 catalogues land (thousands of real stars, deep-sky objects, galaxies).

**4. Fast travel (the jump)**
- **Charge, about 2 s:** hold **Engage** (button or J). The HUD counts down, the engine glow rises, the ship turns onto its heading and the camera pulls slightly back. Releasing early cancels the jump.
- **Jump:** the field of view widens (55° → about 75°), stars stretch into streaks along the direction of travel (star shader gets a velocity uniform), a light tunnel / radial blur post pass, and a chromatic edge shimmer. Low bass rumble and a whoosh once sound exists (Phase 12).
- **Transit, 3–8 s:** reuses the Phase 4 flight planner (the zoom/pan path), so the time grows with the log of the distance and the camera stays steady around the ship while the universe moves past. The destination's marker grows in the centre.
- **Exit:** a flash and bloom pulse, the streaks snap back to points, the field of view returns, and the ship coasts to a stop at a safe viewing distance from the target, then shows its info card ("Arrived: Betelgeuse, red supergiant, 548 ly from the Sun").
- **Reduced motion:** a short fade instead of streaks and FOV changes (as Phase 4 go-to). There is also a setting to turn the effects down.

**5. Discovery and light goals**
- **Discovery log:** every visited object goes into a log (codex) with its info panel facts; the map marks visited objects.
- **Scan:** fly close and hold X (or click the object) for a short scan that unlocks the full card and, for stars, a spectrum strip (blackbody colour, temperature).
- Optional missions from Phase 12, such as "visit three star types" or "find the nearest black hole". No fuel or grind by default; maybe an optional "realistic" setting later.

**Honesty.** Faster-than-light travel is fiction, and the mode says so: the HUD labels the jump as a travel mode, and each arrival shows the real light-travel time and how long a trip at 0.1 c would take. Positions, colours and data stay as labelled in the rest of the product. A later option could show what relativistic speed really looks like (aberration bunching stars forward, Doppler colour shift) as a teaching moment.

**How it fits the code.** The ship is a fourth controller on the Phase 4 `Navigation` pose (designed for this: input → intents → controller → pose). The chase camera is a second pose derived from the ship's with a spring. The jump is the existing flight planner with effect hooks driven by its progress (0 → 1). New render pieces: ship model with star lighting, star streak shader, tunnel/blur post pass, a map view (a second lightweight scene drawn in an overlay).

**Steps.**

| Step | What | Depends on |
|---|---|---|
| 4b.1 | Ship model, chase camera, local flight, star lighting | Phase 4 |
| 4b.2 | Fast travel: charge → jump → transit → exit with effects and reduced-motion variant | 4b.1, Phase 4 flight planner |
| 4b.3 | Mini-map and full 3D map with levels, cards and Set course | 4b.1; full richness after Phase 8 |
| 4b.4 | Discovery log and scan | Phase 9 interaction |
| 4b.5 | Landing page with Timeline / Voyage / Sandbox ("coming soon") | Any time |

**Draft acceptance criteria (finalised when 4b is defined).** Ship renders without depth or precision artefacts from 10 m to 10²⁶ m from it; 60 fps at the high tier with ship + effects; Sun → Betelgeuse via map and fast travel in under 30 s of play; jump abort works at any point; reduced motion respected; map positions match the scene; the jump is labelled as fiction and shows real light-travel time.

**Where it goes in the order.** Start 4b.1 + 4b.2 right after Phase 4 is approved, using the 12 sample targets: it proves the ship and the jump early, and it is the most "game-like" part to show people. Build 4b.3 (map) in two passes, a simple version now and the full one after Phase 8 brings catalogues. 4b.4 follows Phase 9. Rough effort: 3–4 weeks for 4b.1–4b.3, mostly on feel and effects.

**Open questions for you.** (a) Ship style: sleek or heavy/industrial? (b) Cockpit view as well, or third person only? (c) Fuel or no fuel? (d) Should Voyage start where the Timeline camera is, or at a fixed "home" (the Sun)?

**Risks.** The ship model is the biggest quality risk (needs an artist, a commissioned model or a carefully chosen CC0 base we modify into an original design). Others: motion sickness from FOV changes (setting + reduced motion), and lighting, since the renderer so far has only self-luminous objects.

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
