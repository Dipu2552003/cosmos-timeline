/**
 * Growing cosmic web (Phase 5.3–5.4, provenance: MODELED / PROCEDURAL).
 *
 * Zel'dovich approximation: particle position x = q + D(t)·ψ(q), with q in
 * comoving Mpc, ψ a Gaussian random displacement field (a sum of plane waves)
 * and D(t) the linear growth factor of the reference cosmology. It is a typical
 * universe, not a map of ours. The densest knots light up as stars form, and
 * the earliest ones blow ionized bubbles during reionization.
 */

import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Group,
  Points,
  ShaderMaterial,
} from 'three';
import { createRng, gaussian } from '@/core/random';
import { MEGAPARSEC } from '@/core/units';
import type { Frame } from '@/frames/FrameGraph';
import type { Layer } from '@/layers/Layer';
import { SAFE_MATH_GLSL } from '@/render/StarMaterial';
import { smoothstep } from '@/core/era';

/** Radius of the modelled patch, comoving Mpc. */
export const WEB_RADIUS_MPC = 300;
const CELLS = 72;
const MODES = 96;
/** RMS linear density contrast at D = 1 (tuned for visible filaments). */
const DELTA_RMS = 1.4;
const BUBBLES = 260;

export interface WebField {
  count: number;
  /** Lagrangian position q, comoving Mpc. */
  q: Float32Array;
  /** Displacement ψ at D = 1, comoving Mpc. */
  psi: Float32Array;
  /** Linear density contrast −∇·ψ in units of its RMS. */
  delta: Float32Array;
  /** Density rank, 0 = densest. */
  rank: Float32Array;
}

/** Builds the field a slice at a time, so the page can stay responsive. */
export function* webFieldSteps(seed = 7, cells = CELLS): Generator<void, WebField> {
  const r = createRng(seed);
  const modes = Array.from({ length: MODES }, () => {
    const k = (2 * Math.PI) / (35 * Math.pow(5, r())); // wavelengths 35…175 Mpc
    let x = gaussian(r);
    let y = gaussian(r);
    let z = gaussian(r);
    const n = Math.hypot(x, y, z);
    x /= n;
    y /= n;
    z /= n;
    return { x, y, z, k, amp: Math.pow(k, -1.3), phase: r() * 2 * Math.PI };
  });
  const rms = Math.sqrt(modes.reduce((s, m) => s + (m.amp * m.k) ** 2, 0) / 2);
  const norm = DELTA_RMS / rms;

  const step = (2 * WEB_RADIUS_MPC) / cells;
  const q: number[] = [];
  const psi: number[] = [];
  const delta: number[] = [];
  for (let i = 0; i < cells; i++) {
    yield;
    for (let j = 0; j < cells; j++) {
      for (let k = 0; k < cells; k++) {
        const x = -WEB_RADIUS_MPC + (i + r()) * step;
        const y = -WEB_RADIUS_MPC + (j + r()) * step;
        const z = -WEB_RADIUS_MPC + (k + r()) * step;
        if (x * x + y * y + z * z > WEB_RADIUS_MPC * WEB_RADIUS_MPC) continue;
        let px = 0;
        let py = 0;
        let pz = 0;
        let d = 0;
        for (const m of modes) {
          const arg = m.k * (m.x * x + m.y * y + m.z * z) + m.phase;
          const a = m.amp * norm;
          const s = a * Math.sin(arg);
          px += s * m.x;
          py += s * m.y;
          pz += s * m.z;
          d -= a * m.k * Math.cos(arg);
        }
        q.push(x, y, z);
        psi.push(px, py, pz);
        delta.push(d / DELTA_RMS);
      }
    }
  }
  const count = delta.length;
  const order = Array.from({ length: count }, (_, i) => i).sort((a, b) => delta[b]! - delta[a]!);
  const rank = new Float32Array(count);
  order.forEach((i, n) => (rank[i] = n / count));
  return {
    count,
    q: new Float32Array(q),
    psi: new Float32Array(psi),
    delta: new Float32Array(delta),
    rank,
  };
}

export function buildWebField(seed = 7, cells = CELLS): WebField {
  const steps = webFieldSteps(seed, cells);
  for (;;) {
    const r = steps.next();
    if (r.done) return r.value;
  }
}

/**
 * Colour of the unlit matter in each era. Artistic: matter itself emits nothing;
 * the hues only let the eras be told apart (see SCIENCE_NOTES).
 */
const EPOCH_COLOURS: ReadonlyArray<readonly [number, number, number, number]> = [
  [4e5, 0.42, 0.14, 0.5], // violet: just after the fog
  [1e8, 0.12, 0.2, 0.66], // indigo: dark ages
  [1e9, 0.12, 0.46, 0.62], // teal: cosmic dawn
  [3.3e9, 0.56, 0.2, 0.6], // magenta: cosmic noon
  [1.38e10, 0.46, 0.33, 0.24], // warm: today
];

export function matterColour(years: number, out: Color): Color {
  const t = Math.log(Math.max(years, 1));
  let i = 1;
  while (i < EPOCH_COLOURS.length - 1 && years > EPOCH_COLOURS[i]![0]) i++;
  const [t0, r0, g0, b0] = EPOCH_COLOURS[i - 1]!;
  const [t1, r1, g1, b1] = EPOCH_COLOURS[i]!;
  const f = Math.min(1, Math.max(0, (t - Math.log(t0)) / Math.log(t1 / t0)));
  return out.setRGB(r0 + (r1 - r0) * f, g0 + (g1 - g0) * f, b0 + (b1 - b0) * f);
}

const VERTEX = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec3 psi;
attribute float delta;
attribute float rank;
uniform float uGrowth;
uniform float uLit;
uniform float uFormation;
uniform float uOpacity;
uniform float uPixelRatio;
uniform vec3 uMatter;
varying vec3 vColor;

void main() {
  vec4 mv = modelViewMatrix * vec4(position + uGrowth * psi, 1.0);
  // matter: faint grey-blue; the contrast is exaggerated early so the seeds show
  float dense = clamp(0.5 + 0.35 * delta, 0.0, 1.4);
  vec3 matter = uMatter * (0.15 + dense * dense);
  float lit = smoothstep(0.0, 0.3, (uLit - rank) / max(uLit, 1e-5));
  // young populations are blue-white; they redden as star formation declines
  vec3 star = mix(vec3(1.0, 0.72, 0.45), vec3(0.65, 0.78, 1.0), uFormation) * 1.3;
  vColor = mix(matter * 0.55, star, lit) * uOpacity;
  gl_PointSize = (1.6 + 1.6 * lit) * uPixelRatio;
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}
`;

const BUBBLE_VERTEX = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
${SAFE_MATH_GLSL}
attribute vec3 psi;
uniform float uGrowth;
uniform float uRadius; // metres
uniform float uHalfHeight; // drawing-buffer pixels
uniform float uOpacity;
varying vec3 vColor;

void main() {
  vec4 mv = modelViewMatrix * vec4(position + uGrowth * psi, 1.0);
  float px = 2.0 * uRadius / max(safeLength(mv.xyz), 1e-30) * projectionMatrix[1][1] * uHalfHeight;
  gl_PointSize = min(px, 90.0);
  vColor = vec3(0.22, 0.36, 0.95) * uOpacity;
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}
`;

const FRAGMENT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform float uSoft;
varying vec3 vColor;

void main() {
  #include <logdepthbuf_fragment>
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(p, p);
  if (r2 > 1.0) discard;
  float a = mix(exp(-r2 * 4.0), (1.0 - r2) * (0.25 + 0.75 * r2), uSoft);
  gl_FragColor = vec4(vColor * a, 1.0);
}
`;

function material(vertexShader: string, soft: number): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader,
    fragmentShader: FRAGMENT,
    uniforms: {
      uGrowth: { value: 1 },
      uLit: { value: 0 },
      uFormation: { value: 0 },
      uOpacity: { value: 1 },
      uPixelRatio: { value: 1 },
      uRadius: { value: 0 },
      uMatter: { value: new Color() },
      uHalfHeight: { value: 400 },
      uSoft: { value: soft },
    },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
}

function geometry(field: WebField, indices: number[], geo: BufferGeometry): void {
  const pick = (src: Float32Array, size: number) => {
    const out = new Float32Array(indices.length * size);
    indices.forEach((i, n) => out.set(src.subarray(i * size, (i + 1) * size), n * size));
    return out;
  };
  geo.setAttribute('position', new Float32BufferAttribute(pick(field.q, 3), 3));
  geo.setAttribute('psi', new Float32BufferAttribute(pick(field.psi, 3), 3));
  geo.setAttribute('delta', new Float32BufferAttribute(pick(field.delta, 1), 1));
  geo.setAttribute('rank', new Float32BufferAttribute(pick(field.rank, 1), 1));
}

/**
 * @param comoving frame whose unit is one comoving Mpc (scale = a(t)).
 * @param home frame of our galaxy: seen from inside it today the web is invisible.
 */
export function cosmicWebLayer(comoving: Frame, home: Frame, homeBorn: number): Layer {
  const geo = new BufferGeometry();
  const bubbleGeo = new BufferGeometry();
  let count = 0;
  let budget = 1;
  const draw = () => geo.setDrawRange(0, Math.max(1, Math.floor(count * budget)));
  const fill = (field: WebField) => {
    // random draw order, so a reduced particle budget thins the web evenly
    const rng = createRng(11);
    const all = Array.from({ length: field.count }, (_, i) => i);
    for (let i = all.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [all[i], all[j]] = [all[j]!, all[i]!];
    }
    const densest = all.filter((i) => field.rank[i]! * field.count < BUBBLES);

    geometry(field, all, geo);
    geometry(field, densest, bubbleGeo);
    count = field.count;
    draw();
  };
  const mat = material(VERTEX, 0);
  const bubbleMat = material(BUBBLE_VERTEX, 1);
  const points = new Points(geo, mat);
  const bubbles = new Points(bubbleGeo, bubbleMat);
  points.frustumCulled = bubbles.frustumCulled = false;
  const group = new Group();
  group.add(points, bubbles);

  const lo = Math.log10(0.5);
  const hi = Math.log10(20);
  return {
    id: 'cosmic-web',
    label: 'Cosmic web (Zel’dovich model)',
    provenance: 'modeled',
    frame: comoving,
    object: group,
    timeRange: [0, Infinity],
    scaleRange: [0, Infinity],
    boundingRadius: WEB_RADIUS_MPC,
    load: async (signal) => {
      const steps = webFieldSteps();
      let slice = performance.now();
      for (;;) {
        const r = steps.next();
        if (r.done) return fill(r.value);
        if (performance.now() - slice > 12) {
          await new Promise((done) => setTimeout(done));
          if (signal.aborted) return;
          slice = performance.now();
        }
      }
    },
    update: (ctx, v) => {
      const e = ctx.era;
      // once our galaxy exists, hide the web from inside it (comoving distance)
      const d = ctx.distanceToFrame(home) / (e.scaleFactor * MEGAPARSEC);
      const outside = smoothstep(lo, hi, Math.log10(Math.max(d, 1e-9)));
      const inside = smoothstep(homeBorn * 0.6, homeBorn, e.years);
      const opacity = v * (1 - e.fog) * (1 - inside * (1 - outside * 0.8));
      const u = mat.uniforms;
      u.uGrowth!.value = e.growth;
      matterColour(e.years, u.uMatter!.value as Color);
      u.uLit!.value = e.litFraction;
      u.uFormation!.value = e.starFormation;
      // seen small, thousands of points pile onto each pixel: expose for that
      const halfHeight = ((globalThis.innerHeight || 800) * ctx.pixelRatio) / 2;
      const radius = WEB_RADIUS_MPC * e.scaleFactor * MEGAPARSEC;
      const px = (1.7 * radius * halfHeight) / Math.max(ctx.distanceToFrame(comoving), 1);
      u.uOpacity!.value = opacity * Math.min(1, Math.max(0.05, (px / 700) ** 2));
      u.uPixelRatio!.value = ctx.pixelRatio;
      // bubbles grow as reionization proceeds, then merge into a clear universe
      const bubble = smoothstep(0, 0.15, e.reionized) * (1 - smoothstep(0.6, 1, e.reionized));
      bubbles.visible = bubble > 0;
      const b = bubbleMat.uniforms;
      b.uGrowth!.value = e.growth;
      b.uOpacity!.value = 0.13 * bubble * opacity;
      b.uRadius!.value = (2 + 8 * e.reionized) * e.scaleFactor * MEGAPARSEC;
      b.uHalfHeight!.value = ((globalThis.innerHeight || 800) * ctx.pixelRatio) / 2;
    },
    setQuality: (q) => {
      budget = q.particleFraction;
      draw();
    },
    dispose: () => {
      geo.dispose();
      bubbleGeo.dispose();
      mat.dispose();
      bubbleMat.dispose();
    },
  };
}
