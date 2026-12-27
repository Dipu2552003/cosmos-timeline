/**
 * Shaders for stars (Phase 3).
 *
 * Cosmic-scale safety (criterion 3.F): view-space coordinates reach ~1e26 m,
 * and squaring them overflows float32 (max ~3.4e38). `safeLength` /
 * `safeNormalize` divide by the largest component first, so they work from
 * millimetres to the edge of the observable universe. Never call `length()` or
 * `normalize()` on raw view-space positions in this project.
 *
 * Star brightness is physical up to an exposure: apparent magnitude from the
 * absolute magnitude and the true camera distance, then flux relative to an
 * exposure limit `uMagLimit` (like a camera's exposure). Size grows slowly with
 * flux and the colour carries the HDR intensity, so only bright stars bloom.
 */

import { AdditiveBlending, Color, ShaderMaterial } from 'three';

export const SAFE_MATH_GLSL = /* glsl */ `
float safeLength(vec3 v) {
  vec3 a = abs(v);
  float m = max(max(a.x, a.y), a.z);
  return m > 0.0 ? m * length(v / m) : 0.0;
}
vec3 safeNormalize(vec3 v) {
  vec3 a = abs(v);
  float m = max(max(a.x, a.y), a.z);
  return m > 0.0 ? normalize(v / m) : vec3(0.0, 0.0, 1.0);
}
`;

/** 1 parsec in metres (IAU). */
const PARSEC_GLSL = '3.0856775814913673e16';

const STAR_VERTEX = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
${SAFE_MATH_GLSL}
attribute float absMag;
attribute vec3 color;
uniform float uMagLimit;
uniform float uPixelRatio;
uniform float uMinFlux;
uniform float uMaxSize;
uniform float uBrightness;
uniform float uOpacity;
uniform vec3 uTint;
varying vec3 vColor;

void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float distPc = max(safeLength(mv.xyz) / ${PARSEC_GLSL}, 1e-24); // ≈ 3e-8 m: only guards log2(0)
  // m = M + 5 log10(d / 10 pc); flux relative to the exposure limit = 10^(-0.4 (m - limit))
  float appMag = absMag + 5.0 * log2(distPc) * 0.30102999 - 5.0;
  float flux = exp2(-0.4 * (appMag - uMagLimit) * 3.3219281);
  float size = clamp(1.6 * pow(flux, 0.22), 1.25, uMaxSize);
  gl_PointSize = size * uPixelRatio;
  vColor = color * clamp(flux, uMinFlux, 64.0) * uBrightness * uOpacity * uTint;
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}
`;

const STAR_FRAGMENT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
varying vec3 vColor;

void main() {
  #include <logdepthbuf_fragment>
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(p, p);
  if (r2 > 1.0) discard;
  // point-spread function: sharp Gaussian core + faint wide halo
  float psf = exp(-r2 * 9.0) + 0.05 * exp(-r2 * 2.5) * (1.0 - r2);
  gl_FragColor = vec4(vColor * psf, 1.0);
}
`;

export interface StarMaterialOptions {
  magLimit?: number;
  minFlux?: number;
  maxSize?: number;
  brightness?: number;
}

export function createStarMaterial(opts: StarMaterialOptions = {}): ShaderMaterial {
  return new ShaderMaterial({
    name: 'StarMaterial',
    vertexShader: STAR_VERTEX,
    fragmentShader: STAR_FRAGMENT,
    uniforms: {
      uMagLimit: { value: opts.magLimit ?? 6.5 },
      uPixelRatio: { value: 1 },
      uMinFlux: { value: opts.minFlux ?? 0 },
      uMaxSize: { value: opts.maxSize ?? 14 },
      uBrightness: { value: opts.brightness ?? 1 },
      uOpacity: { value: 1 },
      uTint: { value: new Color(1, 1, 1) },
    },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
}

const SUN_VERTEX = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vNormalV;
varying vec3 vViewPos;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vViewPos = mv.xyz;
  vNormalV = normalMatrix * normal;
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}
`;

const SUN_FRAGMENT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
${SAFE_MATH_GLSL}
uniform vec3 uColor;
uniform float uIntensity;
uniform float uLimb;
varying vec3 vNormalV;
varying vec3 vViewPos;
void main() {
  #include <logdepthbuf_fragment>
  float mu = max(dot(safeNormalize(vNormalV), -safeNormalize(vViewPos)), 0.0);
  // quadratic solar limb-darkening law I(mu) = 1 - a(1-mu) - b(1-mu)^2 at 550 nm
  // (a ≈ 0.47, b ≈ 0.23; scaled by uLimb / 0.6). Per channel, blue darkens more
  // than red (×0.75 / 1 / 1.25 for R / G / B), so the limb looks warmer.
  vec3 k = (uLimb / 0.6) * vec3(0.75, 1.0, 1.25);
  float x = 1.0 - mu;
  vec3 limb = clamp(1.0 - k * (0.47 * x + 0.23 * x * x), 0.0, 1.0);
  gl_FragColor = vec4(uColor * uIntensity * limb, 1.0);
}
`;

/** Emissive stellar surface with per-channel limb darkening (u ≈ 0.6 for the Sun at 550 nm). */
export function createStarSurfaceMaterial(
  color: [number, number, number],
  intensity = 24,
  limb = 0.6,
) {
  return new ShaderMaterial({
    name: 'StarSurfaceMaterial',
    vertexShader: SUN_VERTEX,
    fragmentShader: SUN_FRAGMENT,
    uniforms: {
      uColor: { value: new Color(...color) },
      uIntensity: { value: intensity },
      uLimb: { value: limb },
    },
  });
}
