# Universe Through Time — the plan (draft 2)

> **Status (2026-12-26):** draft 2, approved by you. Phases 1–4 are built and committed (`a3f0d2c`); Phase 5 approved (2026-12-26).
> **Now (2026-12-29):** published at https://cosmic-timeline-seven.vercel.app/ as draft 1. Built:
> public preview, Real sky, Galaxy in motion, Deep zoom (HISTORY §22), an early Voyage (§21) and
> the black hole landing page.
> **Next:** ask readers of the LinkedIn post what they want, then choose. Candidates: full Voyage,
> Sandbox, the first three minutes in detail, more real objects, phone layout, sound.

| Document | What's in it |
|---|---|
| this file | Where we're going, where we are, what comes next |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Technical and scientific design (§0–7) |
| [HISTORY.md](HISTORY.md) | Phase definitions, measured results, progress log (§8–18) |
| [VOYAGE.md](VOYAGE.md) | Spaceship, map and fast travel (§8.2) |
| [SCIENCE_NOTES.md](SCIENCE_NOTES.md) | Models, parameters and their limits |

Older code comments that cite `PROJECT.md §n` mean that section number in ARCHITECTURE.md (§0–7) or HISTORY.md (§8–18).

---

## The product in one page

**Promise:** go anywhere, at any time in the universe's history, and always know what is real.

**For:** curious people with no astronomy background, on a laptop or desktop browser. Students and enthusiasts benefit too, but we design for the first group.

**The moment it has to deliver:** you stand beside the Sun, pull back until the Milky Way is a disc, then drag time backwards and watch stars, galaxies and finally light itself disappear into a glowing fog.

**Three rules that settle arguments:**
1. **Time is the identity.** Many projects let you fly through space. Few let you watch the universe change. When the two compete, time wins.
2. **Never show a lie quietly.** Nothing appears before it existed or where it couldn't be. Models, procedural stand-ins and art are labelled on screen.
3. **Always something to look at, never lost.** No empty black screen, and there is always a way back.

**Modes, one engine:** **Timeline** (the product), **Voyage** (experience the same universe from a ship), **Sandbox** (a separate made-up universe with your own bodies). Timeline ships first. Voyage builds on it. Sandbox is a second product and waits until the first is public.

---

## Where we are: an honest review

**Solid**
- Precision across scales, reference frames and the cosmology tables (tested).
- HDR rendering with reversed depth and automatic quality, at 75 fps on the GTX 1060 with 300k stars.
- Orbit, free fly and go-to flights between 12 targets; search, info panel, zoomable timeline.
- 154 passing tests and labelled provenance.

**Weak**

| # | Finding (checked 2026-12-26) | Why it matters |
|---|---|---|
| F1 | **Time barely changes the picture.** At recombination, the moment the CMB is released, the screen is black | The main promise is not there yet |
| F2 | **Markers ignore time.** A "Sun" marker is shown at 372 kyr, about 9 billion years before the Sun formed, and the range readout still measures to the "Milky Way" | Breaks rule 2 |
| F3 | **Nobody else can see it.** No remote, no hosting, so the CI workflow has never run | No feedback from real users |
| F4 | **Phase 4 was recorded more complete than it is** (see below) | Gates only work if "pass" means measured |
| F5 | **The plan grew sideways.** Ship, map and sandbox were added while the time axis, the core, was still unstarted | Risk of a game with no universe history in it |
| F6 | **Small debts:** the build ships fonts from the rejected style boards; one 910 kB script; README says Phase 1; no `DATA_SOURCES.md`; `SCIENCE_NOTES.md` has nothing on stars, the procedural galaxy, sample positions or exposure | Trust and load time |
| F7 | **Phone layout works but is cramped:** telemetry fills the top third and timeline labels read "LO LOG LOG LIN" | Many first visits come from phones |

**Phase 4 corrections (F4).** The approval stands. These items move to the backlog:
- Sgr A* and α Centauri were planned targets; Proxima stands in for α Centauri, and Sgr A* is missing.
- Arrow keys, keyboard zoom and orbit, and pointer lock were planned and are not built.
- No-jitter was measured from 40 AU upwards, not from 1 m.
- Speed consistency was tested at planet and Sun size, not at galaxy size.
- The before/after pixel comparison at frame switches was not done.
- Touch and pinch are untried on a real device.

---

## Roadmap by milestone

Each milestone ends in something a visitor can experience. Sizes are relative (S, M, L).

| Order | Milestone | You can… | Contains (old phases) | Size |
|---|---|---|---|---|
| ✅ | **Foundation** | fly anywhere in a believable sky | 1, 2, 3, 4 | done |
| ✅ | **Time machine** | scrub from the first second to today and *see* it | 5 + the visual core of 6 | L |
| **2** | **Public preview** | send a friend a link; take a 90-second tour | landing page, one guided journey, hosting, load and accessibility work | M |
| **3** | **Real sky** | search real stars and galaxies and go there | 8 + 9 | L |
| **4** | **Voyage** | fly your own ship and jump between stars | 4b ([VOYAGE.md](VOYAGE.md)) | L |
| **5** | **Deep zoom** | go from the cosmic web down to Earth, with planets moving | 7 + 10 | L |
| later | **Sandbox** | build your own system | 13, 14 | XL |

Performance (old phase 11) is no longer a phase: every milestone has to meet the budgets below. Old phase 12 (journeys, sound) is spread across milestones 2 and 4.

**Why time machine before Voyage:** the ship is more fun to build, but it flies through today's sky and leaves F1 and F2 in place. If you'd like an early taste, a small **ship spike** (one placeholder model, chase camera, one jump with effects) can run after milestone 1 to test whether the feel is worth the full mode.

---

## Phase 5, "Time machine" (done)

**Objective:** at every instant on the timeline the 3D view shows what existed then, changes smoothly as you scrub, and says how it knows.

### The key design question: where are you when your destination doesn't exist yet?

Standing by the Sun and rewinding 10 billion years cannot just leave an empty spot. The rule:

- The camera keeps its place in **comoving** coordinates: "the region that will become here".
- When the object you're looking at doesn't exist yet, the view eases out to the scale where something does, and a line says so: *"The Sun has not formed yet. This is the region that will become the Milky Way."*
- Moving time forward again returns you to the view you had.
- Before about 500 Myr the view is a **typical patch** of the universe, labelled "not our sky".

### What you see

| Time | On screen | Label |
|---|---|---|
| < 1 s | Restrained abstract energy field | Artistic |
| 1 s – 380 kyr | Dense glowing fog, colour from the model temperature, denser and brighter further back | Artistic picture, modeled numbers |
| ≈ 372 kyr | The fog clears, evenly in all directions, at about 3000 K (orange) | Modeled |
| 0.4 – 100 Myr | Darkness with a faint density field that grows | Modeled |
| 100 Myr – 1 Gyr | First stars light the densest knots; ionized bubbles spread | Modeled, schematic |
| 1 – 9 Gyr | Cosmic web sharpens, galaxies assemble, the Milky Way takes shape | Modeled + procedural |
| 9.22 Gyr → today | The Sun lights up; today's targets appear | Modeled; targets are Sample |

One correction to draft 1: the familiar patterned CMB sphere is what we see **today**, looking back. At the time itself an observer sees an almost perfectly uniform glow. Showing the sphere is a separate "what we see now" view (backlog).

### Steps

| Step | What |
|---|---|
| 5.0 | **Honest clock:** every layer, target, marker, search result and readout has a lifetime; fixes F2 |
| 5.1 | **EraModel:** one function from time to the visual weights (temperature, ionized fraction, growth D(t), star formation), from `cosmology.ts` and published fits |
| 5.2 | **Fog and release:** plasma, recombination, dark ages |
| 5.3 | **Growing web:** Zel'dovich displacement on the GPU, driven by D(t), replacing the test pattern |
| 5.4 | **Lighting up:** first stars, reionization bubbles, galaxies and the Milky Way forming |
| 5.5 | **Place and time:** the rule above |
| 5.6 | **Playback:** even speed along the track, so the whole history plays in about 90 s; era captions with provenance |
| 5.7 | **Automated screenshots** at 12 set times, run by `npm run check` or CI |

### Acceptance criteria

| # | Criterion | How it is verified |
|---|---|---|
| 5.A | Nothing is shown or offered outside its lifetime | Unit test over every layer and target at sampled times |
| 5.B | All 12 sample times give a non-black view that differs visibly from its neighbours | Automated screenshot comparison |
| 5.C | Same time and camera give the same image, whichever way you got there | Screenshot comparison after scrubbing both ways |
| 5.D | No pops: scrubbing across any era boundary crossfades | Frame-difference limit during a scripted scrub |
| 5.E | Web growth follows D(t) from our cosmology | Unit test |
| 5.F | Every era shows its label and what it is based on | Screenshot review |
| 5.G | 60 fps while playing and scrubbing on the GTX 1060; 30 fps at the low tier | Measured |
| 5.H | Default playback covers the whole history in 75–105 s | Timed |
| 5.I | `npm run check` passes, no console errors | CI + browser |
| 5.J | A first-time viewer can say what they watched, and you're happy with it | You, plus one other person if possible |

**Out of scope:** real catalogues, N-body simulation, nebulae, sound, the ship, solar-system formation in close-up.

**Main risks:** early eras are visually plain by nature (5.J); Zel'dovich breaks down once streams cross, so late structure hands over to procedural galaxies; fog is fill-rate heavy on weak GPUs.

---

## "Galaxy in motion" (approved and built 2026-12-27)

**Objective:** see the Milky Way turn and the Solar System travel round it.

| # | Criterion | Result |
|---|---|---|
| G.A | The Sun takes 210–240 million years a lap, about 21 laps since it formed | Pass (unit test): 223 million, 20.5 laps |
| G.B | Today's positions are unchanged; inner orbits run ahead of outer ones | Pass (unit tests) |
| G.C | An "Orbit" button plays the last billion years, with orbit, trail, lap counter and "Follow the Sun" | Pass (browser) |
| G.D | What is modelled is said on screen | Pass |

**Modelled, not observed:** circular orbits on a flat rotation curve (230 km/s); spiral arms turning
rigidly at 25 km/s per kpc; no radial drift of the Sun. Catalogue stars are now shown only for the
last 5 million years. **Not checked:** phone layout of the panel, frame rate, your judgement of the look.

---

## "Real sky" (approved and built 2026-12-27)

**Objective:** search for real stars, nebulae and galaxies, see them where they are, and go there.

### Steps

| Step | What |
|---|---|
| R.1 | **Pipeline:** scripts that turn the catalogues into small binary files, with `DATA_SOURCES.md` |
| R.2 | **Real stars:** HYG replaces the sample stars and the invented ones near the Sun, with true colour and brightness |
| R.3 | **Deep sky:** OpenNGC galaxies, nebulae and clusters as searchable objects with simple honest shapes |
| R.4 | **Worlds elsewhere:** stars with known planets, listed on their info panel |
| R.5 | **Search and go:** every named object by name or catalogue number; badges say Observed or Procedural |

### Downloads needed (each needs your yes)

| File | From | Size | Licence |
|---|---|---|---|
| `hyg_v44.csv.gz` | codeberg.org/astronexus/hyg | 13.6 MB | CC BY-SA 4.0 |
| `NGC.csv` | github.com/mattiaverga/OpenNGC | 3.9 MB | CC BY-SA 4.0 |
| `addendum.csv` | same | 17 KB | CC BY-SA 4.0 |
| Composite planet table (CSV query, chosen columns) | exoplanetarchive.ipac.caltech.edu | a few MB at most (estimate) | Free to use with acknowledgement |

Share-alike means the data files we build from HYG and OpenNGC carry the same licence and credit.

### Acceptance criteria

| # | Criterion | How it is verified |
|---|---|---|
| R.A | 20 well-known objects lie within 0.1° of their SIMBAD direction and 5% of the catalogue distance | Unit test |
| R.B | Stars with unreliable distances are marked uncertain, not placed confidently | Unit test |
| R.C | Every named star and Messier object is found by search | Unit test |
| R.D | Extra download under 5 MB compressed, loaded after the first picture | Build output and network log |
| R.E | 60 fps on the GTX 1060, 30 fps at the low tier | Measured |
| R.F | `npm run check` passes, no console errors | CI and browser |

**Out of scope:** the large galaxy redshift survey (2MRS; its download page could not be confirmed),
Gaia-scale star counts, photographs of nebulae.

**Result (details in `HISTORY.md` §23):** R.A, R.B, R.C, R.D and R.F pass, with one looser tolerance
for the Pleiades (0.25°). R.E is **partial**: 7–14 ms per frame on the GTX 1060, low tier not measured.

---

## "Deep zoom" (approved and built 2026-12-27)

Moved ahead of Real sky at your request.

**Objective:** keep zooming from the cosmic web until Earth fills the screen, and watch the solar
system move as it does on a chosen date.

### Steps

| Step | What |
|---|---|
| D.1 | **Calendar clock:** real today, a date readout and picker, "Now", play at 1 hour to 1 year per second. The calendar runs from 1800 to 2100 |
| D.2 | **Orbits:** 8 planets from JPL's approximate elements; the Moon from a short lunar theory; Jupiter's four large moons and Titan from mean elements |
| D.3 | **Worlds:** lit globes with day and night, spin and tilt, Saturn's rings, Earth's clouds and atmosphere |
| D.4 | **Seamless zoom:** orbit lines and labels that fade by scale; no jumps between galaxy, stars, solar system and planet |
| D.5 | **Go there:** planets and moons in search, info panel and Voyage |
| D.6 | **Honesty:** outside the dates the orbits are good for, say so. Before the Solar System formed (4.57 billion years ago) there are no planets |

### Acceptance criteria

| # | Criterion | How it is verified |
|---|---|---|
| D.A | Planet directions right to within about 1°, 1800 to 2050 | Unit tests against dated sky events (Horizons not queried: no downloads) |
| D.B | The Moon within 1° of Horizons, 1900 to 2100 | Unit test |
| D.C | The point on Earth under the Sun is within 2° of the true one on sampled dates | Unit test |
| D.D | Zoom from the cosmic web to Earth with no jitter, gaps or popping | Scripted zoom; you watch it |
| D.E | 60 fps on the GTX 1060, 30 fps at the low tier | Measured |
| D.F | First load stays under 2 MB; planet images load only when approached | Build output and network log |
| D.G | `npm run check` passes, no console errors | CI and browser |

**Planet images:** generated in code (your choice). Earth's coastlines are roughly drawn.

**Out of scope:** exoplanets, asteroids and comets, landing or walking, terrain height, gravity
simulation (that belongs to Sandbox).

---

## Now: Milestone 2, "Public preview" (approved 2026-12-26)

**Objective:** a stranger opens a link and, without help, watches the universe's history, moves around in it and understands what is real.

### Steps

| Step | What |
|---|---|
| 2.0 | **Carried over:** scripted frame-difference and screenshot run (Phase 5.B, 5.D, 5.7); make late eras differ more; measure frame rate at 1440 × 900, low tier and live playback |
| 2.1 | **Landing page:** Timeline, plus Voyage and Sandbox marked "coming soon" |
| 2.2 | **Guided journey** "From the first light to you": about 90 s, camera and time scripted together, captions, skippable at any moment |
| 2.3 | **How to move:** on-screen controls hint on first visit, and a visible "Fly" button (today you must know the keys) |
| 2.4 | **Share link** that restores time and place |
| 2.5 | **Phone:** compact readouts, readable timeline, touch tried on a real device |
| 2.6 | **Accessibility:** screen-reader pass, reduced motion, a text description of each era |
| 2.7 | **Loading:** first picture fast, cosmic web built without freezing the page, unused fonts removed |
| 2.8 | **Publish** to Cloudflare Pages or Netlify, then five people try it |

### Acceptance criteria

| # | Criterion | How it is verified |
|---|---|---|
| M2.A | First picture in under 3 s and under 2 MB compressed | Measured on the hosted site |
| M2.B | The journey runs end to end in 75–120 s and can be skipped or interrupted | Timed; browser check |
| M2.C | A first-time visitor moves the camera within 30 s without being told how | Watched test |
| M2.D | A shared link opens at the same time and place | Automated test |
| M2.E | No overlap or sideways scroll at 375 px; touch orbit and pinch work on a real phone | Screenshots; you, on your phone |
| M2.F | Keyboard and screen reader can start, skip and follow the journey | Manual pass |
| M2.G | 60 fps on the GTX 1060, 30 fps at the low tier | Measured |
| M2.H | `npm run check` passes, no console errors | CI + browser |
| M2.I | Three of five testers can say what they saw and what was modelled | Short questions |

**Out of scope:** real catalogues, the spaceship, sound.

**Needed from you:** a Cloudflare or Netlify account (you create it and sign in), your go-ahead before anything is published, a real phone for M2.E, and five testers. The automated run in 2.0 needs Playwright and a test-browser download.

---

## Budgets (every milestone)

| | Target |
|---|---|
| First picture on broadband | under 3 s |
| Initial download | under 2 MB compressed |
| Frame rate | 60 fps mid-range GPU, 30 fps integrated laptop |
| Interface cost | under 1 ms per frame |
| Definition of "pass" | measured as written; otherwise "partial" with what's missing |

## Choices that change later work

- **Data pipeline language:** draft 1 says Python, which isn't on this machine. **Recommended:** TypeScript on Node, one language for everything; add an astropy cross-check when Python is available.
- **Data licences:** HYG and OpenNGC are share-alike. List them in `DATA_SOURCES.md` before shipping any of their data.
- **Voyage art:** the ship model needs a budget or an accepted CC0 base. Not needed before milestone 4.

## Backlog

Phase 4 items listed under F4 · overlapping marker labels · remove board fonts from the build · split the script bundle · update `SCIENCE_NOTES.md`, add `DATA_SOURCES.md` · "what we see now" CMB and light-cone view · cross-check cosmology against astropy.

---

## Decisions (approved 2026-12-26)

| Question | Decision |
|---|---|
| Build the time machine before Voyage? | **Yes** |
| Audience: general public first? | **Yes** |
| Publish a public preview after milestone 1? | **Yes**, early feedback beats more features |
| Data pipeline in TypeScript instead of Python? | **Yes** |
| Ship style, when we get there? | Heavy and industrial, third person only at first, no fuel, start at the Sun |

## Landing page: black hole

**Objective.** The opening page is a designed front door: a live black hole behind the
title and the ways in.

**Acceptance criteria.**
- B.A Light paths follow the Schwarzschild geodesic; shadow edge, weak-field bending,
  orbital speed and frequency shift are unit-tested against known values.
- B.B Choosing a way in works by mouse, touch and keyboard; hovering one turns the view.
- B.C Says on screen what is simulated and what is adjusted.
- B.D Usable on a phone; a still picture under reduced motion; plain dark page without WebGL 2.

**Result (2026-12-29).** Built. 75 frames per second at 1440×810 on a GTX 1060.
The 3D universe behind the page is drawn rarely while the page is open.
Added after first review: polar jets, a star torn apart (on a click, and by itself now and
then), lens flare, slow camera drift, and a fall into the hole on choosing a way in.
Mouse: drag swings round the hole and it keeps turning when let go, the wheel zooms, a
click drops a star there, and the pointer is its own small lens with an animated cursor.
Drawn at full resolution up to 2560×1440.
Still 75 frames per second at 1440×810.
Not tried: a real phone, a screen reader, a hosted load.
