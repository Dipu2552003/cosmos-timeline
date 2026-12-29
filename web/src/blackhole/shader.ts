/**
 * The black hole, one light path per pixel. The steps and constants are those of
 * `physics.ts`, where they are tested.
 *
 * Simulated: the light paths, the shadow, the disk's orbital speeds, Doppler and
 * gravitational frequency shift, and its temperature profile.
 * Adjusted for the eye: colours and brightness (a real disk glows mostly in X-rays),
 * the clumps in the gas, the background stars and the glow.
 * Illustrative: the two polar jets and the star being torn apart. Both are seen
 * through the simulated light paths, but their motion is drawn, not solved.
 */
import { DISK_OUTER, HORIZON, ISCO, PHOTON_SPHERE, STEP } from './physics';

const f = (v: number) => v.toFixed(5);

export const VERTEX = `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

export const scene = (maxSteps: number) => `#version 300 es
precision highp float;
uniform vec2 uRes;
uniform vec2 uCentre;   // where the hole sits, in pixels
uniform float uScale;   // pixels per unit of tan(angle)
uniform vec3 uCam;      // camera position, units of r_s
uniform float uTime;
uniform vec4 uStar;     // torn star: head radius, start angle, brightness, tail length
out vec4 color;

float hash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.11, 0.17, 0.13));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float noise(vec3 p) {
  vec3 i = floor(p), u = fract(p);
  u = u * u * (3.0 - 2.0 * u);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), u.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), u.x), u.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), u.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), u.x), u.y), u.z);
}
float fbm(vec3 p) {
  return 0.55 * noise(p) + 0.3 * noise(p * 2.13) + 0.15 * noise(p * 4.37);
}

// background sky, looked up in the direction the light came from
vec3 sky(vec3 d) {
  vec3 c = vec3(0.0);
  for (int i = 0; i < 2; i++) {
    float cells = i == 0 ? 90.0 : 220.0;
    vec3 p = d * cells;
    vec3 id = floor(p);
    float h = hash(id);
    if (h > 0.978) {
      vec3 centre = id + 0.3 + 0.4 * vec3(hash(id + 1.7), hash(id + 4.1), hash(id + 9.3));
      float dist = length(p - normalize(centre) * cells);
      float mag = pow(hash(id + 2.2), 6.0);
      vec3 tint = mix(vec3(1.0, 0.78, 0.55), vec3(0.65, 0.78, 1.0), hash(id + 5.5));
      c += tint * (0.04 + 0.7 * mag) * smoothstep(0.3, 0.0, dist);
    }
  }
  // a faint band of unresolved stars
  vec3 n = normalize(vec3(0.35, 0.9, -0.25));
  float band = exp(-pow(dot(d, n) * 4.0, 2.0));
  float cloud = fbm(d * 7.0);
  c += band * cloud * cloud * vec3(0.024, 0.022, 0.030);
  return c;
}

// colour of a glowing body; t = 1 is white-hot
vec3 glow(float t) {
  vec3 c = mix(vec3(0.55, 0.07, 0.01), vec3(1.0, 0.36, 0.05), smoothstep(0.2, 0.55, t));
  c = mix(c, vec3(1.0, 0.72, 0.38), smoothstep(0.55, 0.9, t));
  c = mix(c, vec3(1.0, 0.95, 0.88), smoothstep(0.9, 1.2, t));
  return mix(c, vec3(0.75, 0.84, 1.0), smoothstep(1.25, 1.7, t));
}

float temperature(float r) {
  float x = ${f((49 / 36) * ISCO)};
  float peak = pow(x, -0.75) * pow(1.0 - sqrt(${f(ISCO)} / x), 0.25);
  return pow(r, -0.75) * pow(max(1.0 - sqrt(${f(ISCO)} / r), 0.0), 0.25) / peak;
}

// gas clumps carried round at the orbital rate; two copies cross-fade so the
// shear never winds them into nothing
float clumps(vec3 p, float r) {
  float rate = sqrt(0.5 / (r * r * r)) * 9.0;
  float total = 0.0;
  for (int i = 0; i < 2; i++) {
    float phase = fract(uTime / 14.0 + 0.5 * float(i));
    float a = -rate * phase * 14.0;
    float cs = cos(a), sn = sin(a);
    vec2 q = mat2(cs, sn, -sn, cs) * p.xz;
    vec2 dir = q / r;
    float n = fbm(vec3(dir * 3.2, r * 1.9) + float(i) * 11.0);
    float fine = fbm(vec3(dir * 9.0, r * 5.5) + float(i) * 23.0);
    float thread = noise(vec3(dir * 24.0, r * 14.0) + float(i) * 37.0);
    total += (1.0 - abs(2.0 * phase - 1.0)) * (0.55 * n + 0.28 * fine + 0.17 * thread);
  }
  return total;
}

// light from the star and its trail at a point of the disk plane
float stream(vec3 p, float r) {
  float behind = r - uStar.x;
  if (uStar.z <= 0.0 || behind < -1.0 || behind > uStar.w) return 0.0;
  // the path the head has followed: it winds faster the closer it gets
  float path = uStar.y + 30.0 * (inversesqrt(r) - inversesqrt(11.5));
  float off = mod(atan(p.x, p.z) - path + 3.14159265, 6.2831853) - 3.14159265;
  float side = off * r;
  float width = 0.22 + 0.13 * max(behind, 0.0);
  float knots = 0.45 + 1.1 * noise(vec3(r * 3.5, side * 2.0, uTime * 1.5));
  float trail = behind < 0.0 ? 0.0 : exp(-side * side / (width * width)) * (1.0 - behind / uStar.w) * knots;
  float head = exp(-(behind * behind + side * side) / 0.22) * 3.0;
  return (trail + head) * uStar.z;
}

void main() {
  vec2 q = (gl_FragCoord.xy - uCentre) / uScale;
  float dither = fract(sin(dot(gl_FragCoord.xy, vec2(41.3, 289.1))) * 17311.7);
  float r0 = length(uCam);
  vec3 forward = -uCam / r0;
  vec3 right = normalize(cross(forward, vec3(0.0, 1.0, 0.0)));
  vec3 up = cross(right, forward);
  vec3 d = normalize(forward + q.x * right + q.y * up);

  // the path as seen by an observer at rest at r0
  vec3 radial = uCam / r0;
  float dr = dot(d, radial);
  vec3 v = d - dr * radial + dr * sqrt(1.0 - ${f(HORIZON)} / r0) * radial;
  vec3 x = uCam;
  vec3 am = cross(x, v);
  float h2 = dot(am, am);
  float energy = sqrt(max(dot(v, v) - h2 / (r0 * r0 * r0), 1e-4));
  // angular momentum about the disk axis of the photon travelling toward us
  float lambda = -am.y / energy;

  vec3 sum = vec3(0.0);
  float through = 1.0;
  bool escaped = false;
  float r = r0;
  for (int i = 0; i < ${maxSteps}; i++) {
    float dl = clamp(${f(STEP.factor)} * (r - ${f(HORIZON)}), ${f(STEP.min)}, ${f(STEP.max)});
    float r2 = r * r;
    v += 0.5 * dl * (-1.5 * h2 / (r2 * r2 * r)) * x;
    vec3 next = x + dl * v;
    float nr = length(next);
    float nr2 = nr * nr;
    v += 0.5 * dl * (-1.5 * h2 / (nr2 * nr2 * nr)) * next;

    if (x.y * next.y < 0.0) {
      vec3 hit = mix(x, next, x.y / (x.y - next.y));
      float rd = length(hit);
      if (rd > 1.6 && rd < ${f(DISK_OUTER)}) {
        float torn = stream(hit, rd);
        if (torn > 0.001) {
          float boost = clamp(sqrt(1.0 - ${f(PHOTON_SPHERE)} / rd) / (1.0 - sqrt(0.5 / (rd * rd * rd)) * lambda), 0.3, 1.8);
          sum += through * torn * boost * boost * vec3(0.9, 1.6, 3.2);
        }
      }
      if (rd > ${f(ISCO)} && rd < ${f(DISK_OUTER)}) {
        float omega = sqrt(0.5 / (rd * rd * rd));
        float g = sqrt(1.0 - ${f(PHOTON_SPHERE)} / rd) / (1.0 - omega * lambda)
                  / sqrt(1.0 - ${f(HORIZON)} / r0);
        float t = temperature(rd) * g;
        float gas = clumps(hit, rd);
        float edge = smoothstep(${f(ISCO)}, ${f(ISCO + 0.35)}, rd) * (1.0 - smoothstep(${f(DISK_OUTER * 0.55)}, ${f(DISK_OUTER)}, rd));
        float density = edge * smoothstep(0.25, 0.8, gas);
        float power = pow(t, 3.2) * (0.35 + 1.9 * gas * gas);
        float alpha = clamp(edge * (0.3 + 0.75 * density), 0.0, 0.94);
        sum += through * alpha * glow(t) * power * 1.45;
        through *= 1.0 - alpha;
      }
    }

    // the jets: thin glowing gas thrown out along the axis at 0.6 of light speed
    vec3 s = mix(x, next, dither);
    float height = abs(s.y);
    if (height > 1.6 && height < 26.0) {
      float w = 0.22 + 0.085 * height;
      float core = dot(s.xz, s.xz) / (w * w);
      if (core < 5.0) {
        float flow = fbm(vec3(s.x * 2.2, height * 0.8 - uTime * 2.4 + 9.0 * step(s.y, 0.0), s.z * 2.2));
        float toward = dot(-normalize(v), vec3(0.0, sign(s.y), 0.0));
        float beam = 0.8 / (1.0 - 0.6 * toward);
        float light = exp(-core) * (0.1 + 3.2 * flow * flow * flow) * exp(-height / 9.0) * smoothstep(1.6, 4.0, height);
        sum += through * vec3(0.22, 0.42, 1.0) * light * beam * beam * min(dl, 1.2) * 0.7;
      }
    }

    x = next;
    r = nr;
    if (r < ${f(HORIZON)} || through < 0.02) break;
    if (r > max(r0, ${f(DISK_OUTER + 2)}) && dot(x, v) > 0.0) { escaped = true; break; }
  }
  if (escaped) sum += through * sky(normalize(v));
  color = vec4(sum, 1.0);
}`;

/** Separable blur used for the glow around bright gas. */
export const BLUR = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform vec2 uTarget;  // size of the target
uniform vec2 uStep;    // one tap, in texture coordinates
uniform float uCut;    // only light brighter than this glows
out vec4 color;
void main() {
  vec2 uv = gl_FragCoord.xy / uTarget;
  float w[5] = float[](0.227, 0.194, 0.121, 0.054, 0.016);
  vec3 sum = max(texture(uTex, uv).rgb - uCut, 0.0) * w[0];
  for (int i = 1; i < 5; i++) {
    sum += max(texture(uTex, uv + uStep * float(i)).rgb - uCut, 0.0) * w[i];
    sum += max(texture(uTex, uv - uStep * float(i)).rgb - uCut, 0.0) * w[i];
  }
  color = vec4(sum, 1.0);
}`;

export const COMPOSITE = `#version 300 es
precision highp float;
uniform sampler2D uScene;
uniform sampler2D uNear;
uniform sampler2D uWide;
uniform vec2 uTarget;
uniform float uShade;  // how much to darken the side the words are on
uniform sampler2D uStreak;
uniform vec2 uCentreUv; // where the hole sits
uniform float uFade;    // to black, at the end of the dive
uniform vec3 uLens;     // the pointer: position (0…1) and strength, in pixels
out vec4 color;
void main() {
  // the pointer is a little point lens: what you see at θ comes from θ − θE²/θ
  vec2 away = gl_FragCoord.xy - uLens.xy * uTarget;
  float bend = uLens.z * uLens.z / max(dot(away, away), 36.0);
  vec2 uv = (gl_FragCoord.xy - away * bend * step(0.5, uLens.z)) / uTarget;
  // the lens splits colours a little toward the edges
  vec2 fringe = (uv - uCentreUv) * 0.0018;
  vec3 c = vec3(texture(uScene, uv + fringe).r, texture(uScene, uv).g, texture(uScene, uv - fringe).b);
  c += 0.38 * texture(uNear, uv).rgb + 0.55 * texture(uWide, uv).rgb;
  // the horizontal flare of a cinema lens
  c += texture(uStreak, uv).rgb * vec3(0.35, 0.5, 1.0) * 1.3;
  // filmic curve
  c *= 0.78 * (1.0 - uShade * (1.0 - smoothstep(0.12, 0.46, uv.x)));
  c = clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0);
  c = pow(c, vec3(1.0 / 2.2));
  // grain hides banding in the dark
  c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 160.0;
  color = vec4(c * (1.0 - uFade), 1.0);
}`;
