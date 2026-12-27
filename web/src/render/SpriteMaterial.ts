/** Soft additive sprites with a size in metres (galaxy glow and nebulae). */

import { AdditiveBlending, ShaderMaterial } from 'three';
import { SAFE_MATH_GLSL } from './StarMaterial';

const VERTEX = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
${SAFE_MATH_GLSL}
attribute vec3 color;
attribute float radius;
uniform float uSize;
uniform float uHalfHeight; // drawing-buffer pixels
uniform float uIntensity;
varying vec3 vColor;

void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float px = 2.0 * radius * uSize / max(safeLength(mv.xyz), 1e-30) * projectionMatrix[1][1] * uHalfHeight;
  gl_PointSize = clamp(px, 1.0, 220.0);
  // below a pixel the sprite dims instead of shrinking
  vColor = color * uIntensity * min(px * px, 1.0);
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}
`;

const FRAGMENT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
varying vec3 vColor;

void main() {
  #include <logdepthbuf_fragment>
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(p, p);
  if (r2 > 1.0) discard;
  gl_FragColor = vec4(vColor * exp(-r2 * 3.5) * (1.0 - r2), 1.0);
}
`;

export function createSpriteMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    name: 'SpriteMaterial',
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: {
      uSize: { value: 1 },
      uHalfHeight: { value: 400 },
      uIntensity: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
}
