/**
 * Hull surfaces made in code: plating with seams, wear and small lit strips.
 * DataTextures, so no image files and no DOM canvas.
 */

import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RepeatWrapping,
  SRGBColorSpace,
} from 'three';
import { createRng } from '@/core/random';

export interface Plating {
  /** Paint: near white, tinted by the material colour. */
  map: DataTexture;
  /** Height: seams sunk, plates at slightly different levels. */
  bump: DataTexture;
  /** Roughness (read from the green channel). */
  roughness: DataTexture;
  /** Small lit windows and status strips on black. */
  lights: DataTexture;
}

function texture(data: Uint8Array, w: number, h: number, colour: boolean): DataTexture {
  const t = new DataTexture(data, w, h);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  if (colour) t.colorSpace = SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

export function plating(seed: number, w = 1024, h = 1024): Plating {
  const r = createRng(seed);
  const paint = new Float32Array(w * h).fill(0.8);
  const height = new Float32Array(w * h).fill(0.5);
  const rough = new Float32Array(w * h).fill(0.55);
  const lights = new Uint8Array(w * h * 4);
  for (let i = 3; i < lights.length; i += 4) lights[i] = 255;

  const rect = (x0: number, y0: number, x1: number, y1: number, f: (i: number) => void) => {
    for (let y = Math.max(0, y0); y < Math.min(h, y1); y++) {
      for (let x = Math.max(0, x0); x < Math.min(w, x1); x++) f(y * w + x);
    }
  };
  // split the sheet into plates, big ones first
  const split = (x0: number, y0: number, x1: number, y1: number, depth: number) => {
    const wide = x1 - x0 > y1 - y0;
    const size = wide ? x1 - x0 : y1 - y0;
    if (depth < 7 && size > 40 && (depth < 4 || r() < 0.65)) {
      const cut = Math.round(size * (0.3 + 0.4 * r()));
      if (wide) {
        split(x0, y0, x0 + cut, y1, depth + 1);
        split(x0 + cut, y0, x1, y1, depth + 1);
      } else {
        split(x0, y0, x1, y0 + cut, depth + 1);
        split(x0, y0 + cut, x1, y1, depth + 1);
      }
      return;
    }
    const shade = r() < 0.08 ? 0.5 + 0.1 * r() : 0.74 + 0.2 * r();
    const level = 0.45 + 0.2 * r();
    const gloss = 0.38 + 0.35 * r();
    rect(x0, y0, x1, y1, (i) => {
      paint[i] = shade;
      height[i] = level;
      rough[i] = gloss;
    });
    const seam = (i: number) => {
      paint[i] = 0.34;
      height[i] = 0.1;
      rough[i] = 0.85;
    };
    rect(x0, y0, x1, y0 + 2, seam);
    rect(x0, y0, x0 + 2, y1, seam);
    // fasteners along the edges of some plates
    if (r() < 0.3) {
      for (let x = x0 + 8; x < x1 - 6; x += 14) {
        rect(x, y0 + 6, x + 3, y0 + 9, (i) => (height[i] = 0.8));
      }
    }
    // recessed hatches and vents
    if (r() < 0.14 && x1 - x0 > 30 && y1 - y0 > 30) {
      for (let y = y0 + 10; y < y1 - 10; y += 7) {
        rect(x0 + 10, y, x1 - 10, y + 3, (i) => {
          paint[i] = 0.3;
          height[i] = 0.15;
        });
      }
    }
    if (r() < 0.1) {
      const lx = x0 + 6 + Math.floor(r() * Math.max(1, x1 - x0 - 40));
      const ly = y0 + 6 + Math.floor(r() * Math.max(1, y1 - y0 - 12));
      const warm = r() < 0.25;
      const n = 1 + Math.floor(r() * 4);
      for (let k = 0; k < n; k++) {
        rect(lx + k * 9, ly, lx + k * 9 + 5, ly + 3, (i) => {
          lights.set(warm ? [255, 190, 110] : [110, 215, 255], i * 4);
        });
      }
    }
  };
  split(0, 0, w, h, 0);

  // grime: soft blotches and streaks running down
  for (let k = 0; k < 260; k++) {
    const cx = Math.floor(r() * w);
    const cy = Math.floor(r() * h);
    const rx = 4 + r() * 22;
    const ry = rx * (1 + r() * 5);
    const dark = 0.05 + 0.12 * r();
    rect(cx - rx, cy - ry, cx + rx, cy + ry, (i) => {
      const d = Math.hypot(((i % w) - cx) / rx, (Math.floor(i / w) - cy) / ry);
      if (d < 1) paint[i] = paint[i]! * (1 - dark * (1 - d));
    });
  }

  const rgba = (src: Float32Array) => {
    const out = new Uint8Array(w * h * 4);
    for (let i = 0; i < src.length; i++) {
      const v = Math.round(Math.min(1, Math.max(0, src[i]! + (r() - 0.5) * 0.025)) * 255);
      out.set([v, v, v, 255], i * 4);
    }
    return out;
  };
  return {
    map: texture(rgba(paint), w, h, true),
    bump: texture(rgba(height), w, h, false),
    roughness: texture(rgba(rough), w, h, false),
    lights: texture(lights, w, h, true),
  };
}
