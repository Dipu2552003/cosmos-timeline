# Data pipeline (Python)

Offline processing of astronomical catalogues into static binary tiles and search indexes
for the web app. Starts in Phase 8 (see `../docs/PROJECT.md`).

Planned tooling: Python 3.12+, `uv`, astropy, numpy, pandas, astroquery, healpy.
Raw downloads go in `raw/` (git-ignored); outputs are written to `../web/public/data/`.
