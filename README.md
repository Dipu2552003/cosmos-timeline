# Universe Through Time

An immersive, browser-based 3D explorer of the universe across 13.8 billion years:
fly through space, scrub through cosmic time, and explore real and modelled structure
from the cosmic web down to planets, with every visual labelled as observed, simulated,
modelled, procedural or artistic.

**Status:** Phase 1 (Foundation) complete. See [docs/PROJECT.md](docs/PROJECT.md) for the
architecture, roadmap, decisions and progress, and [docs/SCIENCE_NOTES.md](docs/SCIENCE_NOTES.md)
for the models and their limits.

## Layout

| Path | What |
|---|---|
| `web/` | The app: TypeScript, Vite, Three.js engine, React UI |
| `pipeline/` | Offline Python data pipeline (from Phase 8) |
| `docs/` | Project document, science notes, data sources |

## Run

```bash
cd web
npm install
npm run dev      # http://localhost:5180
npm run check    # typecheck + lint + tests + build
```
