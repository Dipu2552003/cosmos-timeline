/**
 * One world: a sunlit globe (with clouds, air or rings where it has them), a dot
 * when it is too small to resolve, and its path around the Sun or its planet.
 */

import {
  AdditiveBlending,
  BackSide,
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  type Matrix4,
  Mesh,
  Points,
  PointsMaterial,
  RingGeometry,
  ShaderMaterial,
  SphereGeometry,
  Color,
  Vector3,
  type Texture,
} from 'three';
import { Mat3d, Vec3d } from '@/core/math64';
import type { Frame } from '@/frames/FrameGraph';
import type { Layer } from '@/layers/Layer';
import type { SolarBody } from './bodiesData';
import {
  bodyAxes,
  ECLIPTIC_TO_GALAXY,
  moonOffset,
  planetPosition,
  type MoonId,
  type PlanetId,
} from './ephemeris';
import { paintRings, RING_INNER, RING_OUTER } from './surfaces';
import { flatTexture, loadSurface, toTexture } from './textures';

/** Frame position relative to its parent (the Sun, or the planet), galaxy axes, metres. */
export function bodyOffset(body: SolarBody, d: number, out = new Vec3d()): Vec3d {
  if (body.parent) moonOffset(body.id as MoonId, d, out);
  else planetPosition(body.id as PlanetId, d, out);
  return ECLIPTIC_TO_GALAXY.applyTo(out, out);
}

const VERTEX = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vNormal;
varying vec3 vLocal;
varying vec3 vView;
varying vec3 vNormalV;
varying vec2 vUv;
void main() {
  vUv = uv;
  vNormal = normal;
  vLocal = position;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vView = mv.xyz;
  vNormalV = normalMatrix * normal;
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}
`;

const HEAD = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform sampler2D uMap;
uniform vec3 uSun;
uniform float uOpacity;
uniform float uRings;
uniform float uRadius;
varying vec3 vNormal;
varying vec3 vLocal;
varying vec3 vView;
varying vec3 vNormalV;
varying vec2 vUv;
`;

const GLOBE_FRAGMENT = /* glsl */ `
${HEAD}
uniform sampler2D uRingMap;
void main() {
  #include <logdepthbuf_fragment>
  vec3 n = normalize(vNormal);
  float mu = dot(n, uSun);
  float day = max(mu, 0.0) * smoothstep(-0.05, 0.15, mu);
  // the rings' shadow on the globe
  if (uRings > 0.0 && abs(uSun.z) > 1e-4) {
    float t = -vLocal.z / uSun.z;
    if (t > 0.0) {
      float r = length(vLocal.xy + uSun.xy * t);
      float u = (r - ${RING_INNER.toFixed(1)}) / ${(RING_OUTER - RING_INNER).toFixed(1)};
      if (u > 0.0 && u < 1.0) day *= 1.0 - 0.8 * texture2D(uRingMap, vec2(u, 0.5)).a;
    }
  }
  vec4 tex = texture2D(uMap, vUv);
  gl_FragColor = vec4(tex.rgb * (day * 1.35 + 0.012), tex.a * uOpacity);
}
`;

const RING_FRAGMENT = /* glsl */ `
${HEAD}
void main() {
  #include <logdepthbuf_fragment>
  float r = length(vLocal.xy);
  float u = (r - ${RING_INNER.toFixed(1)}) / ${(RING_OUTER - RING_INNER).toFixed(1)};
  vec4 tex = texture2D(uMap, vec2(clamp(u, 0.0, 1.0), 0.5));
  // the planet's shadow on the rings
  float along = dot(vLocal, uSun);
  float off = length(vLocal - uSun * along);
  float lit = (along < 0.0 && off < uRadius) ? 0.12 : 1.0;
  gl_FragColor = vec4(tex.rgb * lit * 1.1, tex.a * uOpacity);
}
`;

const AIR_FRAGMENT = /* glsl */ `
${HEAD}
uniform vec3 uColor;
void main() {
  #include <logdepthbuf_fragment>
  // back side of a slightly larger shell: brightest just above the limb
  float rim = abs(dot(normalize(vNormalV), normalize(vView)));
  float day = smoothstep(-0.25, 0.35, dot(normalize(vNormal), uSun));
  gl_FragColor = vec4(uColor * smoothstep(0.0, 0.45, rim) * day * 0.9, uOpacity);
}
`;

const AIR: Partial<Record<string, [number, number]>> = {
  earth: [0x4f8fff, 1.025],
  venus: [0xf2d9a0, 1.02],
  mars: [0xc98a6a, 1.012],
  titan: [0xe09a40, 1.06],
  uranus: [0x9fe0e6, 1.015],
  neptune: [0x5c86ff, 1.015],
};

/** Matrix4 from a float64 rotation. */
function setRotation(target: Matrix4, m: Mat3d): void {
  // prettier-ignore
  target.set(
    m.m00, m.m01, m.m02, 0,
    m.m10, m.m11, m.m12, 0,
    m.m20, m.m21, m.m22, 0,
    0, 0, 0, 1,
  );
}

function material(fragment: string, map: Texture | null, radius: number, extra = {}) {
  return new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: fragment,
    uniforms: {
      uMap: { value: map },
      uSun: { value: new Vector3(1, 0, 0) },
      uOpacity: { value: 1 },
      uRings: { value: 0 },
      uRadius: { value: radius },
      uRingMap: { value: null as Texture | null },
      uColor: { value: new Color() },
    },
    transparent: true,
    ...extra,
  });
}

export function planetLayer(frame: Frame, body: SolarBody, bornYears: number): Layer {
  const R = body.radius;
  const group = new Group();
  const globe = new Group();
  globe.matrixAutoUpdate = false;
  group.add(globe);

  const dotGeo = new BufferGeometry();
  dotGeo.setAttribute('position', new Float32BufferAttribute([0, 0, 0], 3));
  const dotMat = new PointsMaterial({
    color: body.tint,
    size: 3,
    sizeAttenuation: false,
    transparent: true,
    depthWrite: false,
  });
  const dot = new Points(dotGeo, dotMat);
  dot.frustumCulled = false;
  group.add(dot);

  const disposables: { dispose(): void }[] = [dotGeo, dotMat];
  const lit: ShaderMaterial[] = [];
  let built = false;

  // textures and meshes are made the first time the world is seen as a disc
  const build = () => {
    built = true;
    const sphere = new SphereGeometry(1, 128, 64).rotateX(Math.PI / 2); // z = north pole
    const map = flatTexture(body.tint);
    const surface = material(GLOBE_FRAGMENT, map, R, { transparent: false });
    // the shader works in metres for shadows, so scale the geometry, not the mesh
    const ball = sphere.clone().scale(R, R, R);
    globe.add(new Mesh(ball, surface));
    lit.push(surface);
    disposables.push(sphere, ball, map, surface);
    const paint = (id: typeof body.id | 'clouds', mat: ShaderMaterial) => {
      const stop = loadSurface(id, (t) => {
        mat.uniforms.uMap!.value = t;
        disposables.push(t);
      });
      disposables.push({ dispose: stop });
    };
    paint(body.id, surface);

    if (body.id === 'earth') {
      const clouds = flatTexture(0xffffff, 0);
      const mat = material(GLOBE_FRAGMENT, clouds, R, { depthWrite: false });
      const shell = sphere.clone().scale(R * 1.008, R * 1.008, R * 1.008);
      globe.add(new Mesh(shell, mat));
      lit.push(mat);
      disposables.push(clouds, shell, mat);
      paint('clouds', mat);
    }
    const air = AIR[body.id];
    if (air) {
      const mat = material(AIR_FRAGMENT, null, R, {
        side: BackSide,
        blending: AdditiveBlending,
        depthWrite: false,
      });
      (mat.uniforms.uColor!.value as Color).set(air[0]);
      const k = R * air[1];
      const shell = sphere.clone().scale(k, k, k);
      globe.add(new Mesh(shell, mat));
      lit.push(mat);
      disposables.push(shell, mat);
    }
    if (body.id === 'saturn') {
      const map2 = toTexture(paintRings());
      const geo = new RingGeometry(RING_INNER, RING_OUTER, 256, 1);
      const mat = material(RING_FRAGMENT, map2, R, { side: DoubleSide, depthWrite: false });
      globe.add(new Mesh(geo, mat));
      lit.push(mat);
      surface.uniforms.uRings!.value = 1;
      surface.uniforms.uRingMap!.value = map2;
      disposables.push(map2, geo, mat);
    }
  };

  const spin = new Mat3d();
  const toSun = new Vec3d();
  const offset = new Vec3d();
  const moonAxes = (d: number) => {
    // tidally locked: longitude 0 faces the parent
    bodyOffset(body, d, offset);
    const north = bodyOffset(body, d + 0.05, new Vec3d());
    const x = offset.clone().scale(-1 / offset.length());
    const z = new Vec3d(
      offset.y * north.z - offset.z * north.y,
      offset.z * north.x - offset.x * north.z,
      offset.x * north.y - offset.y * north.x,
    );
    z.scale(1 / z.length());
    const y = new Vec3d(z.y * x.z - z.z * x.y, z.z * x.x - z.x * x.z, z.x * x.y - z.y * x.x);
    spin.copy(new Mat3d(x.x, y.x, z.x, x.y, y.y, z.y, x.z, y.z, z.z));
  };

  return {
    id: body.id,
    label: `${body.name} (generated surface)`,
    provenance: 'procedural',
    frame,
    object: group,
    timeRange: [bornYears, Infinity],
    scaleRange: [0, body.parent ? body.orbit * 400 : body.orbit * 100],
    boundingRadius: R,
    update: (ctx, v) => {
      const d = ctx.time.sinceEpochS / 86400;
      const angular = R / Math.max(ctx.distanceToFrame(frame), R);
      const resolved = angular > 0.003;
      if (resolved && !built) build();
      globe.visible = built && resolved;
      dot.visible = !resolved || !built;
      dotMat.opacity = v;
      dotMat.size = 3 * ctx.pixelRatio;
      if (!globe.visible) return;

      if (body.parent) moonAxes(d);
      else spin.multiplyMatrices(ECLIPTIC_TO_GALAXY, bodyAxes(body.id as PlanetId, d));
      setRotation(globe.matrix, spin);
      globe.matrixWorldNeedsUpdate = true;
      // sunlight direction in body axes
      bodyOffset(body, d, toSun);
      if (body.parent) toSun.add(ECLIPTIC_TO_GALAXY.applyTo(planetPosition(body.parent, d)));
      toSun.scale(-1 / toSun.length());
      spin.clone().transpose().applyTo(toSun, toSun);
      for (const m of lit) {
        (m.uniforms.uSun!.value as Vector3).set(toSun.x, toSun.y, toSun.z);
        m.uniforms.uOpacity!.value = v;
      }
    },
    dispose: () => disposables.forEach((x) => x.dispose()),
  };
}
