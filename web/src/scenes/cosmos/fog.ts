/**
 * The early universe (Phase 5.2): a full-screen fog that fills every direction.
 * The colour follows the model temperature; brightness and texture are ARTISTIC.
 * The texture depends only on view direction and cosmic time, never wall clock,
 * so the same time and camera always give the same picture.
 */

import { BufferGeometry, Color, Float32BufferAttribute, Mesh, ShaderMaterial } from 'three';
import { smoothstep } from '@/core/era';
import type { Frame } from '@/frames/FrameGraph';
import type { Layer } from '@/layers/Layer';
import { blackbodyColor } from '@/physics/stars';

const VERTEX = /* glsl */ `
varying vec3 vDir;
void main() {
  gl_Position = vec4(position.xy, 0.0, 1.0);
  // view ray → universe axes (the root frame's model-view is a pure rotation + shift)
  vec3 view = vec3(position.x / projectionMatrix[0][0], position.y / projectionMatrix[1][1], -1.0);
  mat3 r = mat3(modelViewMatrix);
  vDir = vec3(dot(r[0], view), dot(r[1], view), dot(r[2], view));
}
`;

const FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform float uIntensity;
uniform float uPrimordial;
uniform float uPhase;
varying vec3 vDir;

float hash(vec3 p) {
  return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453);
}
float noise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}

void main() {
  vec3 d = normalize(vDir);
  vec3 p = d * 6.0 + uPhase * 0.35;
  float n = 0.6 * noise(p) + 0.3 * noise(p * 2.7) + 0.1 * noise(p * 7.3);
  float fog = 0.94 + 0.12 * n;
  float swirl = noise(d * 3.0 + noise(d * 5.0 + uPhase) * 2.0 + uPhase * 0.6);
  vec3 early = mix(vec3(0.05, 0.02, 0.16), vec3(1.6, 1.1, 2.4), pow(swirl, 4.0));
  vec3 color = mix(uColor * fog, early, uPrimordial);
  gl_FragColor = vec4(color * uIntensity, 1.0);
}
`;

export function fogLayer(root: Frame): Layer {
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const mat = new ShaderMaterial({
    name: 'FogMaterial',
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: {
      uColor: { value: new Color() },
      uIntensity: { value: 0 },
      uPrimordial: { value: 0 },
      uPhase: { value: 0 },
    },
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  // premultiplied "over": opaque fog replaces what is behind, a thin one adds glow
  mat.premultipliedAlpha = true;
  const mesh = new Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return {
    id: 'fog',
    label: 'Primordial plasma and afterglow',
    provenance: 'artistic',
    frame: root,
    object: mesh,
    timeRange: [0, Infinity],
    scaleRange: [0, Infinity],
    update: (ctx) => {
      const e = ctx.era;
      const amount = Math.max(e.fog, 0.55 * e.afterglow);
      mesh.visible = amount > 0.004;
      const t = Math.min(30000, Math.max(1000, e.temperatureK));
      (mat.uniforms.uColor!.value as Color).setRGB(...blackbodyColor(t));
      const hot = smoothstep(3.5, 9, Math.log10(e.temperatureK));
      mat.uniforms.uIntensity!.value = (0.09 + 0.025 * hot) * amount;
      mat.uniforms.uPrimordial!.value = e.primordial;
      mat.uniforms.uPhase!.value = Math.log10(Math.max(e.years, 1e-44));
    },
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}
