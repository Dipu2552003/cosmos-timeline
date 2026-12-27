# Universe Through Time

An immersive, browser-based 3D explorer of the universe across 13.8 billion years:
fly through space, scrub through cosmic time, and explore real and modelled structure
from the cosmic web down to planets, with every visual labelled as observed, simulated,
modelled, procedural or artistic.

**Status:** Phases 1–5 complete; public preview built, not yet published. See [docs/PROJECT.md](docs/PROJECT.md) for the plan,
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the design, and [docs/SCIENCE_NOTES.md](docs/SCIENCE_NOTES.md)
for the models and their limits.

## Layout

| Path | What |
|---|---|
| `web/` | The app: TypeScript, Vite, Three.js engine, React UI |
| `pipeline/` | Offline Python data pipeline (from Phase 8) |
| `docs/` | Plan, architecture, history, Voyage design, science notes |

## Run

```bash
cd web
npm install
npm run dev      # http://localhost:5180
npm run check    # typecheck + lint + tests + build
```
