/**
 * Engine: owns the frame loop, the renderer, the scene definition it is given and
 * all float64 scene composition.
 *
 * Floating origin: the Three.js camera always sits at the origin. Every frame,
 * `CameraSpace` computes each frame's float64 transform into camera space (metres);
 * each frame that has content gets a render group whose matrix is that transform.
 * Only small camera-relative values ever reach the GPU as float32.
 *
 * Frame loop order: clock → frame transforms → camera → camera space → layers →
 * render → stats. An exception in one frame is caught and reported; the loop goes on.
 */

import {
  ACESFilmicToneMapping,
  Group,
  Matrix4,
  PerspectiveCamera,
  Quaternion,
  Scene,
  SRGBColorSpace,
  WebGLRenderer,
} from 'three';
import { Similarity, Vec3d } from '@/core/math64';
import type { Frame, FrameContext, FrameGraph } from '@/frames/FrameGraph';
import { CameraSpace } from '@/frames/CameraSpace';
import { measurePrecision } from '@/frames/precision';
import type { Layer, LayerContext } from '@/layers/Layer';
import { LayerRegistry } from '@/layers/LayerRegistry';
import { OrbitRig } from '@/camera/OrbitRig';
import type { AppStore } from '@/state/store';

export interface ViewPreset {
  id: string;
  label: string;
  /** Must be a metric frame (metres per unit = 1). */
  frame: string;
  distance: number;
  yaw?: number;
  pitch?: number;
}

export interface SceneDefinition {
  graph: FrameGraph;
  layers: Layer[];
  presets: readonly ViewPreset[];
  initialPreset: string;
  /** Point used for the live precision readout. */
  precisionProbe?: { frame: string; point: Vec3d };
}

export class EngineInitError extends Error {}

const STATS_INTERVAL = 0.25; // seconds
const MAX_DT = 0.1; // seconds; clamps simulation steps after tab switches / hitches

export class Engine {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera: PerspectiveCamera;
  private readonly rig: OrbitRig;
  private readonly registry = new LayerRegistry();
  private readonly cameraSpace = new CameraSpace();
  private readonly groups = new Map<Frame, Group>();
  private readonly layerFrames = new Map<string, Frame>();
  private readonly cleanups: Array<() => void> = [];

  private raf = 0;
  private disposed = false;
  private lastTime = performance.now();
  private readonly startTime = performance.now();
  private statsElapsed = 0;
  private statsFrames = 0;
  private statsCpuMs = 0;
  private loopError: string | null = null;
  private contextLost = false;

  private readonly tmpSim = new Similarity();
  private readonly tmpMat = new Matrix4();
  private readonly camPos = new Vec3d();
  private readonly camQuat = new Quaternion();
  private readonly layerCtx: LayerContext;

  constructor(
    private readonly container: HTMLElement,
    private readonly store: AppStore,
    private readonly def: SceneDefinition,
  ) {
    try {
      this.renderer = new WebGLRenderer({
        antialias: true,
        logarithmicDepthBuffer: true,
        powerPreference: 'high-performance',
      });
    } catch (err) {
      throw new EngineInitError(
        `WebGL 2 is not available in this browser (${err instanceof Error ? err.message : err}).`,
      );
    }
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.setClearColor(0x020308, 1);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.touchAction = 'none';
    container.appendChild(canvas);
    this.listen(canvas, 'webglcontextlost', () => (this.contextLost = true));
    this.listen(canvas, 'webglcontextrestored', () => (this.contextLost = false));

    this.camera = new PerspectiveCamera(55, 1, 1e-3, 1e28);
    this.scene.add(this.camera);

    const graph = def.graph;
    this.layerCtx = {
      time: store.getState().time,
      timeYears: 0,
      scaleFactor: 1,
      dt: 0,
      wallSeconds: 0,
      cameraFrame: graph.root,
      distanceToFrame: (f) => this.cameraSpace.distanceTo(f),
      metersPerUnit: (f) => this.cameraSpace.metersPerUnit(f),
    };

    for (const layer of def.layers) this.addLayer(layer);
    this.cleanups.push(
      graph.subscribe((e) => {
        if (e.type === 'removed') this.onFrameRemoved(e.frame);
      }),
    );

    this.rig = new OrbitRig(graph.root);
    this.rig.attach(canvas);
    this.cleanups.push(() => this.rig.detach());
    this.applyPreset(def.initialPreset);

    this.cleanups.push(
      store.subscribe((s, prev) => {
        if (s.presetRequest && s.presetRequest !== prev.presetRequest) {
          this.applyPreset(s.presetRequest.id);
        }
      }),
    );

    const ro = new ResizeObserver(() => this.resize());
    ro.observe(container);
    this.cleanups.push(() => ro.disconnect());
    this.resize();

    this.raf = requestAnimationFrame(this.loop);
  }

  // --- layers and frames -------------------------------------------------------

  addLayer(layer: Layer): void {
    if (this.def.graph.get(layer.frame.id) !== layer.frame) {
      throw new Error(`Layer "${layer.id}" uses a frame that is not in the graph`);
    }
    this.registry.add(layer);
    this.groupFor(layer.frame).add(layer.object);
    this.layerFrames.set(layer.id, layer.frame);
  }

  removeLayer(id: string): void {
    const frame = this.layerFrames.get(id);
    this.registry.remove(id);
    this.layerFrames.delete(id);
    if (frame) this.pruneGroup(frame);
  }

  private onFrameRemoved(frame: Frame): void {
    for (const [id, f] of this.layerFrames) if (f === frame) this.removeLayer(id);
    this.pruneGroup(frame);
    if (this.rig.frame === frame) this.applyPreset(this.def.initialPreset);
  }

  private groupFor(frame: Frame): Group {
    let g = this.groups.get(frame);
    if (!g) {
      g = new Group();
      g.name = `frame:${frame.id}`;
      g.matrixAutoUpdate = false;
      this.scene.add(g);
      this.groups.set(frame, g);
    }
    return g;
  }

  private pruneGroup(frame: Frame): void {
    const g = this.groups.get(frame);
    if (g && g.children.length === 0) {
      g.removeFromParent();
      this.groups.delete(frame);
    }
  }

  private applyPreset(id: string): void {
    const p = this.def.presets.find((x) => x.id === id);
    if (!p) return;
    const frame = this.def.graph.get(p.frame);
    if (!this.def.graph.isMetric(frame)) {
      console.error(`Preset "${id}": camera frame "${frame.id}" is not metric; ignored.`);
      return;
    }
    this.rig.set(frame, new Vec3d(), p.distance, p.yaw ?? 0.6, p.pitch ?? 0.35);
  }

  // --- loop ---------------------------------------------------------------------

  private resize(): void {
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private readonly loop = (now: number) => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    const realDt = Math.max(0, (now - this.lastTime) / 1000);
    this.lastTime = now;
    const cpuStart = performance.now();
    try {
      this.frame(Math.min(MAX_DT, realDt), now);
      this.loopError = null;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg !== this.loopError) console.error('[engine] frame failed:', err);
      this.loopError = msg;
    }
    this.statsCpuMs += performance.now() - cpuStart;
    this.statsFrames++;
    this.statsElapsed += realDt;
    if (this.statsElapsed >= STATS_INTERVAL) this.publishStats();
  };

  private frame(dt: number, now: number): void {
    if (this.contextLost) return;
    const graph = this.def.graph;

    // 1. time
    const state = this.store.getState();
    state.tick(dt);
    const time = this.store.getState().time;
    const frameCtx: FrameContext = {
      time,
      timeYears: time.years,
      scaleFactor: state.cosmology.scaleFactorAtSeconds(time.sinceBigBangS),
    };

    // 2. frames and camera
    graph.update(frameCtx);
    this.rig.update(dt);
    this.rig.localPosition(this.camPos);
    this.rig.orientation(this.camQuat);
    this.camera.quaternion.copy(this.camQuat);
    this.camera.near = Math.max(1e-6, this.rig.getDistance() * 1e-4);
    this.camera.updateProjectionMatrix();

    // 3. floating origin: one pass over the frame graph, then place render groups
    this.cameraSpace.update(graph, this.rig.frame, this.camPos);
    for (const [frame, group] of this.groups) {
      const m = this.cameraSpace.modelView(frame, this.tmpSim);
      const r = m.rotation;
      const s = m.scale;
      const t = m.translation;
      // prettier-ignore
      group.matrix.copy(this.tmpMat.set(
        s * r.m00, s * r.m01, s * r.m02, t.x,
        s * r.m10, s * r.m11, s * r.m12, t.y,
        s * r.m20, s * r.m21, s * r.m22, t.z,
        0, 0, 0, 1,
      ));
      group.matrixWorldNeedsUpdate = true;
    }

    // 4. layers
    const ctx = this.layerCtx;
    ctx.time = frameCtx.time;
    ctx.timeYears = frameCtx.timeYears;
    ctx.scaleFactor = frameCtx.scaleFactor;
    ctx.dt = dt;
    ctx.wallSeconds = (now - this.startTime) / 1000;
    ctx.cameraFrame = this.rig.frame;
    this.registry.update(ctx);

    // 5. render
    this.renderer.render(this.scene, this.camera);
  }

  private publishStats(): void {
    let precision = { floatingOriginError: 0, naiveGlobalError: 0, distance: 0 };
    const probe = this.def.precisionProbe;
    if (probe && this.def.graph.has(probe.frame)) {
      try {
        precision = measurePrecision(
          this.def.graph,
          this.def.graph.get(probe.frame),
          probe.point,
          this.rig.frame,
          this.camPos,
        );
      } catch {
        // diagnostics only
      }
    }
    this.store.getState().setStats({
      fps: this.statsFrames / this.statsElapsed,
      frameMs: this.statsCpuMs / this.statsFrames,
      cameraFrame: this.rig.frame.label,
      cameraDistance: this.rig.getDistance(),
      floatingOriginError: precision.floatingOriginError,
      naiveGlobalError: precision.naiveGlobalError,
      probeDistance: precision.distance,
      layers: this.registry.status(),
      loopError: this.contextLost ? 'WebGL context lost — waiting for restore' : this.loopError,
    });
    this.statsFrames = 0;
    this.statsElapsed = 0;
    this.statsCpuMs = 0;
  }

  private listen(target: EventTarget, type: string, fn: () => void): void {
    target.addEventListener(type, fn);
    this.cleanups.push(() => target.removeEventListener(type, fn));
  }

  /** Stops the loop and releases everything the engine owns, including the scene's layers. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    for (const c of this.cleanups.splice(0)) c();
    this.registry.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
