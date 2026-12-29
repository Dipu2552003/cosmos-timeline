/** Draws the black hole into its own canvas with plain WebGL 2. */

import { BLUR, COMPOSITE, VERTEX, scene } from './shader';

export interface View {
  /** Degrees above the disk plane. */
  elevation: number;
  /** Camera distance in Schwarzschild radii. */
  distance: number;
}

export interface BlackHole {
  /** Where the camera drifts to. */
  aim(view: View): void;
  /** Turn the camera by dragging: degrees sideways and up or down. */
  orbit(sideways: number, vertical: number): void;
  /** Let go of a drag: keep turning for a while, degrees per second. */
  fling(sideways: number): void;
  /** Move closer (factor below 1) or further away. */
  zoom(factor: number): void;
  /** Bend the picture around the pointer, canvas CSS pixels; null to stop. */
  lens(at: { x: number; y: number } | null): void;
  /** Pointer position, −1…1 across the page: the camera leans with it. */
  lean(x: number, y: number): void;
  /** Drop a star in, to be torn apart, near a point of the canvas if given. */
  feed(at?: { x: number; y: number }): void;
  /** Fall toward the hole and fade out. Returns how long it takes, ms. */
  dive(): number;
  dispose(): void;
}

interface Target {
  fb: WebGLFramebuffer;
  tex: WebGLTexture;
  w: number;
  h: number;
}

const MAX_PIXELS = 3.7e6; // 2560×1440 drawn sharp
const DRIFT = 0.025; // radians a second
const DIVE_MS = 1500;
/** The torn star: where it starts and how long it lasts. */
const STAR = { radius: 11.5, fall: 1.15, life: 9, every: 13 };

/** Returns null where WebGL 2 is missing: the page then stays plain dark. */
export function createBlackHole(
  canvas: HTMLCanvasElement,
  start: View,
  onView?: (elevation: number) => void,
): BlackHole | null {
  const gl = canvas.getContext('webgl2', { antialias: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  const float = !!gl.getExtension('EXT_color_buffer_float');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const compile = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS))
      console.error('[blackhole]', gl.getShaderInfoLog(s));
    return s;
  };
  const program = (fragment: string) => {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fragment));
    gl.linkProgram(p);
    const names = new Map<string, WebGLUniformLocation | null>();
    const at = (n: string) => {
      if (!names.has(n)) names.set(n, gl.getUniformLocation(p, n));
      return names.get(n)!;
    };
    return { p, at };
  };
  const trace = program(scene(matchMedia('(pointer: coarse)').matches ? 140 : 240));
  const blur = program(BLUR);
  const composite = program(COMPOSITE);

  const target = (w: number, h: number): Target => {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, float ? gl.RGBA16F : gl.RGBA8, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { fb, tex, w, h };
  };

  let targets: Target[] = [];
  let quality = 1;
  const free = () => {
    for (const t of targets) {
      gl.deleteFramebuffer(t.fb);
      gl.deleteTexture(t.tex);
    }
    targets = [];
  };
  const resize = () => {
    const cw = Math.max(1, canvas.clientWidth);
    const ch = Math.max(1, canvas.clientHeight);
    const scale = Math.min(devicePixelRatio, Math.sqrt(MAX_PIXELS / (cw * ch))) * quality;
    const w = Math.max(2, Math.round(cw * scale));
    const h = Math.max(2, Math.round(ch * scale));
    if (targets[0]?.w === w && targets[0].h === h) return;
    canvas.width = w;
    canvas.height = h;
    free();
    const half = [Math.max(1, w >> 2), Math.max(1, h >> 2)] as const;
    const wide = [Math.max(1, w >> 3), Math.max(1, h >> 3)] as const;
    targets = [
      target(w, h),
      target(...half),
      target(...half),
      target(...wide),
      target(...wide),
      target(...wide),
      target(...wide),
    ];
  };

  let goal = start;
  let elevation = start.elevation + 7;
  let distance = start.distance * 1.25; // eases in on arrival
  let tilt = 0;
  let spin = DRIFT;
  let zoomGoal = 1;
  let zoom = 1;
  let held = 0; // seconds since the last drag
  let lensAt: { x: number; y: number } | null = null;
  let lensSize = 0;
  // where the hole was last drawn, and how high the camera sat
  const drawn = { x: 0, y: 0, el: 0 };
  const born = performance.now();
  let raf = 0;
  let last = performance.now();
  let clock = 20;
  let slow = 0;
  let frames = 0;
  let azimuth = 0;
  let pointer = { x: 0, y: 0 };
  const leaning = { x: 0, y: 0 };
  let star: { born: number; angle: number } | null = null;
  let nextStar = clock + 2.5;
  let dived: number | null = null;

  const pass = (to: Target | null, w: number, h: number) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, to?.fb ?? null);
    gl.viewport(0, 0, w, h);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  const bind = (unit: number, t: Target) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
  };

  const draw = () => {
    resize();
    const [full, nearA, nearB, wideA, wideB, flareA, flareB] = targets as [
      Target,
      Target,
      Target,
      Target,
      Target,
      Target,
      Target,
    ];
    const { w, h } = full;
    const wide = canvas.clientWidth >= 900;
    const fall = dived === null ? 0 : Math.min(1, (performance.now() - dived) / DIVE_MS);
    const plunge = fall ** 3;
    const degrees = Math.max(-85, Math.min(85, elevation + tilt - leaning.y * 4));
    const el = (degrees * (1 - plunge * 0.8) * Math.PI) / 180;
    const az = azimuth + leaning.x * 0.12;
    const reach = distance * zoom * (1 - plunge) + 1.7 * plunge;
    // right of the words on a wide screen, above them on a tall one; centred as we fall in
    const cx = (wide ? 0.66 : 0.5) * (1 - plunge) + 0.5 * plunge;
    const cy = (wide ? 0.52 : 0.72) * (1 - plunge) + 0.5 * plunge;

    drawn.x = cx * canvas.clientWidth;
    drawn.y = (1 - cy) * canvas.clientHeight;
    drawn.el = el;

    gl.useProgram(trace.p);
    gl.uniform2f(trace.at('uRes'), w, h);
    gl.uniform2f(trace.at('uCentre'), w * cx, h * cy);
    gl.uniform1f(trace.at('uScale'), wide ? Math.min(h * 1.25, w * 0.82) : w * 1.15);
    gl.uniform3f(
      trace.at('uCam'),
      reach * Math.cos(el) * Math.sin(az),
      reach * Math.sin(el),
      reach * Math.cos(el) * Math.cos(az),
    );
    const age = star ? clock - star.born : STAR.life;
    const glow = Math.min(1, age / 0.6) * Math.min(1, (STAR.life - age) / 2.5);
    gl.uniform4f(
      trace.at('uStar'),
      Math.max(1.8, STAR.radius - age * STAR.fall),
      star?.angle ?? 0,
      Math.max(0, glow),
      Math.min(6.5, age * 1.6),
    );
    gl.uniform1f(trace.at('uTime'), clock);
    pass(full, w, h);

    gl.useProgram(blur.p);
    gl.uniform1i(blur.at('uTex'), 0);
    const soften = (from: Target, a: Target, b: Target, cut: number) => {
      bind(0, from);
      gl.uniform2f(blur.at('uTarget'), a.w, a.h);
      gl.uniform2f(blur.at('uStep'), 1.5 / a.w, 0);
      gl.uniform1f(blur.at('uCut'), cut);
      pass(a, a.w, a.h);
      bind(0, a);
      gl.uniform2f(blur.at('uStep'), 0, 1.5 / a.h);
      gl.uniform1f(blur.at('uCut'), 0);
      pass(b, b.w, b.h);
    };
    soften(full, nearA, nearB, float ? 0.55 : 0.4);
    soften(nearB, wideA, wideB, 0);
    // two long sideways passes make the lens flare
    const smear = (from: Target, to: Target, step: number, cut: number) => {
      bind(0, from);
      gl.uniform2f(blur.at('uTarget'), to.w, to.h);
      gl.uniform2f(blur.at('uStep'), step / to.w, 0);
      gl.uniform1f(blur.at('uCut'), cut);
      pass(to, to.w, to.h);
    };
    smear(nearB, flareA, 3, 0.5);
    smear(flareA, flareB, 9, 0);

    gl.useProgram(composite.p);
    bind(0, full);
    bind(1, nearB);
    bind(2, wideB);
    gl.uniform1i(composite.at('uScene'), 0);
    gl.uniform1i(composite.at('uNear'), 1);
    gl.uniform1i(composite.at('uWide'), 2);
    gl.uniform2f(composite.at('uTarget'), w, h);
    gl.uniform1f(
      composite.at('uShade'),
      wide ? Math.min(0.92, 0.7 + Math.max(0, 1 - zoom) * 0.8) * (1 - plunge) : 0,
    );
    bind(3, flareB);
    gl.uniform1i(composite.at('uStreak'), 3);
    gl.uniform2f(composite.at('uCentreUv'), cx, cy);
    gl.uniform1f(composite.at('uFade'), Math.max(0, (fall - 0.6) / 0.4));
    const px = w / Math.max(1, canvas.clientWidth);
    gl.uniform3f(
      composite.at('uLens'),
      lensAt ? lensAt.x / canvas.clientWidth : 0,
      lensAt ? 1 - lensAt.y / canvas.clientHeight : 0,
      lensSize * px * (1 - plunge),
    );
    pass(null, w, h);
    gl.activeTexture(gl.TEXTURE0);
  };

  const drop = (angle = azimuth - 2.2 + Math.random() * 1.2) => {
    star = { born: clock, angle };
    nextStar = clock + STAR.every;
  };

  const frame = (now: number) => {
    const real = (now - last) / 1000;
    last = now;
    const dt = Math.min(0.1, real);
    const ease = still ? 1 : 1 - Math.exp(-dt * 1.6);
    elevation += (goal.elevation - elevation) * ease;
    distance += (goal.distance - distance) * ease;
    if (!still) {
      clock += dt;
      // a flung view slows down to its usual slow drift
      held += dt;
      if (held > 0.1) spin += (DRIFT - spin) * (1 - Math.exp(-dt * 1.2));
      if (held > 0.1) azimuth += dt * spin;
      zoom += (zoomGoal - zoom) * (1 - Math.exp(-dt * 6));
      lensSize += ((lensAt ? 24 : 0) - lensSize) * (1 - Math.exp(-dt * 8));
      leaning.x += (pointer.x - leaning.x) * ease;
      leaning.y += (pointer.y - leaning.y) * ease;
      // now and then a star wanders too close, on the near side where it can be seen
      if (clock >= nextStar) drop();
    }
    draw();
    onView?.(Math.max(-85, Math.min(85, elevation + tilt)));
    if (still) return;
    // trade sharpness for smoothness on slower machines, and take it back when
    // there is room; the first seconds are busy with loading and do not count
    if (real < 0.5 && now - born > 4000) {
      frames++;
      if (real > 1 / 40) slow++;
      if (frames >= 90) {
        if (slow > 45) quality = Math.max(0.6, quality * 0.85);
        else if (slow < 5) quality = Math.min(1, quality * 1.1);
        frames = slow = 0;
      }
    }
    raf = requestAnimationFrame(frame);
  };
  const redraw = () => {
    if (!still) return;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(frame);
  };
  addEventListener('resize', redraw);
  raf = requestAnimationFrame(frame);

  return {
    aim(view) {
      goal = view;
      redraw();
    },
    orbit(sideways, vertical) {
      azimuth += (sideways * Math.PI) / 180;
      tilt = Math.max(-goal.elevation - 85, Math.min(85 - goal.elevation, tilt + vertical));
      held = 0;
      spin = 0;
      redraw();
    },
    fling(sideways) {
      spin = Math.max(-2, Math.min(2, (sideways * Math.PI) / 180));
    },
    zoom(factor) {
      zoomGoal = Math.max(0.7, Math.min(1.9, zoomGoal * factor));
      if (still) zoom = zoomGoal;
      redraw();
    },
    lens(at) {
      lensAt = still ? null : at;
    },
    lean(x, y) {
      pointer = { x, y };
    },
    feed(at) {
      if (still) return;
      if (!at) return drop();
      // the direction in the disk plane under the pointer (ignoring the bending)
      // seen from below, the near side of the disk is the upper one
      const slant = Math.sin(drawn.el);
      const towardViewer =
        (at.y - drawn.y) / (Math.sign(slant || 1) * Math.max(0.2, Math.abs(slant)));
      drop(azimuth + Math.atan2(at.x - drawn.x, towardViewer));
    },
    dive() {
      if (still) return 0;
      dived = performance.now();
      return DIVE_MS;
    },
    dispose() {
      cancelAnimationFrame(raf);
      removeEventListener('resize', redraw);
      free();
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
