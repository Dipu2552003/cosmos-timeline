/**
 * Pure conversions shared by the catalogue build script and the app.
 *
 * No imports: `scripts/build-catalogues.ts` runs this file directly in Node.
 */

const DEG = Math.PI / 180;

/** ICRS (J2000 equatorial) → galactic rotation (Hipparcos, ESA 1997). */
const EQ_TO_GAL = [
  [-0.0548755604, -0.8734370902, -0.4838350155],
  [0.4941094279, -0.44482963, 0.7469822445],
  [-0.867666149, -0.1980763734, 0.4559837762],
] as const;

export type Triple = [number, number, number];

/** Unit vector of galactic coordinates (l, b) from equatorial (ra, dec), degrees. */
export function equatorialToGalactic(raDeg: number, decDeg: number): { l: number; b: number } {
  const ra = raDeg * DEG;
  const dec = decDeg * DEG;
  const v = [Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)];
  const g = EQ_TO_GAL.map((r) => r[0] * v[0]! + r[1] * v[1]! + r[2] * v[2]!);
  const l = Math.atan2(g[1]!, g[0]!) / DEG;
  return { l: (l + 360) % 360, b: Math.asin(Math.max(-1, Math.min(1, g[2]!))) / DEG };
}

/**
 * Offset from the Sun in this project's galaxy-frame axes (the convention of
 * `scenes/sampleTargets.ts`), in the unit of `distance`.
 */
export function galaxyOffset(raDeg: number, decDeg: number, distance: number): Triple {
  const { l, b } = equatorialToGalactic(raDeg, decDeg);
  const x = Math.cos(b * DEG) * Math.cos(l * DEG); // towards the galactic centre
  const y = Math.cos(b * DEG) * Math.sin(l * DEG); // direction of rotation
  const z = Math.sin(b * DEG); // north galactic pole
  return [-x * distance, -z * distance, -y * distance];
}

/** Effective temperature (K) from the B−V colour index (Ballesteros 2012). */
export function temperatureFromColour(bv: number): number {
  const c = Math.max(-0.35, Math.min(2.2, bv));
  return 4600 * (1 / (0.92 * c + 1.7) + 1 / (0.92 * c + 0.62));
}

/** Split one CSV or semicolon line, honouring double quotes. */
export function splitLine(line: string, sep = ','): string[] {
  const out: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!;
    if (quoted) {
      if (c !== '"') field += c;
      else if (line[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === sep) {
      out.push(field);
      field = '';
    } else field += c;
  }
  out.push(field);
  return out;
}

export function parseTable(text: string, sep = ','): Array<Record<string, string>> {
  const lines = text.split(/\r?\n/).filter(Boolean);
  const head = splitLine(lines[0]!, sep);
  return lines.slice(1).map((line) => {
    const cells = splitLine(line, sep);
    return Object.fromEntries(head.map((h, i) => [h, cells[i] ?? '']));
  });
}
