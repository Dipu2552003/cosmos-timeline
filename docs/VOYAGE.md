# Voyage mode design

> Moved from draft 1 of PROJECT.md §8.2. Where it sits in the order is set in [PROJECT.md](PROJECT.md).

---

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
