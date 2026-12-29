# Data sources

Downloaded 2026-12-27 into `data-raw/` (not committed), then turned into
`web/public/data/` with `npm run data` (in `web/`).

| Data | Source | Licence |
|---|---|---|
| Stars: `hyg_v44.csv.gz` | HYG database v4.4, David Nash — https://codeberg.org/astronexus/hyg | CC BY-SA 4.0 |
| Galaxies, nebulae, clusters: `NGC.csv`, `addendum.csv` | OpenNGC, Mattia Verga — https://github.com/mattiaverga/OpenNGC | CC BY-SA 4.0 |
| Planets (`pscomppars`, chosen columns) | NASA Exoplanet Archive — https://exoplanetarchive.ipac.caltech.edu | Used with acknowledgement |

**Licence of the built files:** `web/public/data/stars.bin` and `objects.json` are adapted from HYG
and OpenNGC and are shared under **CC BY-SA 4.0** with the credit above. The code is not affected.

**Acknowledgement:** This research has made use of the NASA Exoplanet Archive, which is operated by
the California Institute of Technology, under contract with the National Aeronautics and Space
Administration under the Exoplanet Exploration Program.

## Planet query

```
https://exoplanetarchive.ipac.caltech.edu/TAP/sync?query=select+pl_name,hostname,hd_name,hip_name,ra,dec,sy_dist,disc_year,discoverymethod,pl_orbper,pl_rade,pl_bmasse+from+pscomppars&format=csv
```

## What we change

- Positions are converted to galactic axes around the Sun. Stars without a usable distance are not
  placed; distances beyond 300 pc from parallax are marked uncertain.
- Planet hosts are joined to HYG stars by HIP or HD number.
- OpenNGC gives no distances. We use, in this order: a hand-typed literature value
  (`web/scripts/reference-distances.ts`, always marked uncertain), parallax (not for galaxies), or for
  galaxies receding faster than 1000 km/s the redshift with H₀ = 70 (marked uncertain). Everything
  else is searchable but not placed.
- Star colour temperature comes from B−V (Ballesteros 2012); the radius of a disc seen close up is
  estimated from brightness and temperature.
- Shapes of galaxies, nebulae and clusters are generated. Their orientation is not modelled.
