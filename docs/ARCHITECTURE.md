# Architecture and design reference

> Moved unchanged from draft 1 of PROJECT.md (section numbers kept, because code comments cite them). The current plan is [PROJECT.md](PROJECT.md).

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
