/**
 * Engine: owns the frame loop, the renderer, the scene definition it is given and
 * all float64 scene composition.
 *
 * Floating origin: the Three.js camera always sits at the origin. Every frame,
 * `CameraSpace` computes each frame's float64 transform into camera space (metres);
 * each frame that has content gets a render group whose matrix is that transform.
 * Only small camera-relative values ever reach the GPU as float32.
 *
 * Frame loop order: clock → frame transforms → navigation (camera pose) →
 * camera space → layers → markers → render → stats. An exception in one frame is caught and reported; the loop goes on.
 */

import {
  Color,
  Group,
  Matrix4,
  PerspectiveCamera,
  Quaternion,
  Scene,
  Vector3,
  SRGBColorSpace,
  WebGLRenderer,
} from 'three';
import { Similarity, Vec3d } from '@/core/math64';
import { eraState } from '@/core/era';
import { CosmicTime } from '@/core/time';
import { TOUR, tourAt } from '@/tour/tour';
import type { NavInput } from '@/nav/types';
import { ShipView } from '@/voyage/ship';
import type { MotionSwitch } from '@/galaxy/motionLayer';
import { CATALOGUE_FRAME, type CatalogueScene } from '@/catalog/scene';
import { bornYears, existsAt } from '@/content/lifetimes';
import { KILOPARSEC, MEGAPARSEC } from '@/core/units';
import type { Frame, FrameContext, FrameGraph } from '@/frames/FrameGraph';
import { CameraSpace } from '@/frames/CameraSpace';
import { measurePrecision } from '@/frames/precision';
import { scaleFade, type Layer, type LayerContext } from '@/layers/Layer';
import { LayerRegistry } from '@/layers/LayerRegistry';
import { Navigation } from '@/nav/Navigation';
import { InputLayer } from '@/nav/input';
import { emptyInput, type NavCommand, type NavTarget } from '@/nav/types';
import { MarkerOverlay, type MarkerState } from '@/ui/markers/MarkerOverlay';
import type { AppStore } from '@/state/store';
import { RenderPipeline } from '@/render/Pipeline';
import { QUALITY, QualityGovernor, type QualityTier } from './quality';

export interface EngineOptions {
  /** 'auto' = reversed-Z when supported, else logarithmic; 'log' forces log depth (comparison). */
  depth?: 'auto' | 'log';
}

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
  /** Objects the camera can fly to (Phase 4). */
  targets?: readonly NavTarget[];
  /** Turned on while someone watches the galaxy move. */
  motion?: MotionSwitch;
  /** Real objects that load after the first picture. */
  catalogue?: CatalogueScene;
}

export class EngineInitError extends Error {}

const STATS_INTERVAL = 0.25; // seconds
const MAX_DT = 0.1; // seconds; clamps simulation steps after tab switches / hitches
const FOV_DEG = 55;
/** Camera distance of the region view before the Milky Way exists, comoving Mpc. */
const REGION_COMOVING_MPC = 420;
/** …and once it does (its own size no longer follows the expansion). */
const REGION_GALAXY = 48 * KILOPARSEC;
const smoothstep = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

export class Engine {
  private readonly renderer: WebGLRenderer;
  private readonly pipeline: RenderPipeline;
  private readonly governor = new QualityGovernor('high');
  private qualityTier: QualityTier = 'high';
  private readonly scene = new Scene();
  private readonly camera: PerspectiveCamera;
  private readonly nav: Navigation;
  private readonly input = new InputLayer();
  private readonly navInput = emptyInput();
  private readonly markers: MarkerOverlay | null;
  private readonly markerStates: MarkerState[] = [];
  private seenJumps = 0;
  private ship: ShipView | null = null;
  private contactClock = 0;
  private tour: { elapsed: number; chapter: number; time: CosmicTime | null } | null = null;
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
  private readonly camQuatInv = new Quaternion();
  private readonly tmpVec = new Vector3();
  private readonly layerCtx: LayerContext;

  constructor(
    private readonly container: HTMLElement,
    private readonly store: AppStore,
    private readonly def: SceneDefinition,
    opts: EngineOptions = {},
  ) {
    try {
      this.renderer = new WebGLRenderer({
        antialias: false, // MSAA happens on the HDR target (quality tiers)
        // reversed-Z where supported (EXT_clip_control), log depth as the fallback
        reversedDepthBuffer: opts.depth !== 'log',
        logarithmicDepthBuffer: true,
        powerPreference: 'high-performance',
      });
    } catch (err) {
      throw new EngineInitError(
        `WebGL 2 is not available in this browser (${err instanceof Error ? err.message : err}).`,
      );
    }
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.setClearColor(0x020308, 1);
    // The background must live on the scene: RenderPass clears the HDR target with
    // autoClear off, using a clear value last computed for the sRGB screen, which
    // double-encoded the whole frame. A scene background is re-linearised per target.
    this.scene.background = new Color(0x020308);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.touchAction = 'none';
    container.appendChild(canvas);
    this.listen(canvas, 'webglcontextlost', () => (this.contextLost = true));
    this.listen(canvas, 'webglcontextrestored', () => (this.contextLost = false));
    // background tabs run at throttled rates: don't let the governor learn from them
    this.listen(document, 'visibilitychange', () => {
      if (document.visibilityState === 'visible') this.governor.warmUp();
    });

    this.camera = new PerspectiveCamera(FOV_DEG, 1, 1e-3, 1e28);
    this.scene.add(this.camera);
    this.pipeline = new RenderPipeline(this.renderer, this.scene, this.camera);

    const graph = def.graph;
    this.layerCtx = {
      time: store.getState().time,
      timeYears: 0,
      scaleFactor: 1,
      era: eraState(store.getState().cosmology, store.getState().time.sinceBigBangS),
      dt: 0,
      wallSeconds: 0,
      cameraFrame: graph.root,
      distanceToFrame: (f) => this.cameraSpace.distanceTo(f),
      metersPerUnit: (f) => this.cameraSpace.metersPerUnit(f),
      pixelRatio: this.renderer.getPixelRatio(),
    };
    const mode = store.getState().qualityMode;
    this.applyQuality(mode === 'auto' ? 'high' : mode);
    this.pipeline.setToggles(store.getState().renderToggles);

    for (const layer of def.layers) this.addLayer(layer);
    this.cleanups.push(
      graph.subscribe((e) => {
        if (e.type === 'removed') this.onFrameRemoved(e.frame);
      }),
    );

    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    this.nav = new Navigation(graph, def.targets ?? [], {
      fovY: (FOV_DEG * Math.PI) / 180,
      reducedMotion: () => !!reduced?.matches,
      exists: (id) => {
        const s = store.getState();
        return existsAt(id, s.time.years, s.cosmology.ageYears);
      },
    });
    this.input.attach(canvas);
    this.cleanups.push(() => this.input.detach());
    const targets = this.nav.targetList();
    store.getState().setNavTargets(targets.map((t) => t.id));
    this.markers =
      targets.length > 0
        ? new MarkerOverlay(container, targets, (id) => {
            store.getState().select(id);
            this.nav.flyTo(id);
          })
        : null;
    for (const t of targets) this.markerStates.push({ id: t.id, x: 0, y: 0, opacity: 0 });
    this.cleanups.push(() => this.markers?.dispose());
    this.applyPreset(def.initialPreset);
    store.getState().setCaptureView(() => this.nav.sharedView());
    this.cleanups.push(() => store.getState().setCaptureView(null));

    this.cleanups.push(
      store.subscribe((s, prev) => {
        if (s.presetRequest && s.presetRequest !== prev.presetRequest) {
          this.applyPreset(s.presetRequest.id);
        }
        if (s.navCommand && s.navCommand !== prev.navCommand) this.onNavCommand(s.navCommand);
        if (s.qualityMode !== prev.qualityMode) {
          this.applyQuality(s.qualityMode === 'auto' ? this.governor.tier : s.qualityMode);
        }
        if (s.renderToggles !== prev.renderToggles) this.pipeline.setToggles(s.renderToggles);
      }),
    );

    const ro = new ResizeObserver(() => this.resize());
    ro.observe(container);
    this.cleanups.push(() => ro.disconnect());
    this.resize();

    // after the first picture; a timer, because hidden pages get no animation frames
    const later = setTimeout(() => void this.loadCatalogue(), 300);
    this.cleanups.push(() => clearTimeout(later));

    this.raf = requestAnimationFrame(this.loop);
    if (import.meta.env.DEV) {
      // test hook: render one frame on demand (measurement sweeps run even when
      // the page gets no animation frames, e.g. a hidden preview pane)
      const g = globalThis as Record<string, unknown>;
      g.__uttRenderFrame = () => {
        this.frame(1 / 60, performance.now());
        return this.pipeline.depthMode;
      };
      g.__uttNav = this.nav; // measurement scripts (Phase 4 review)
      g.__uttStore = store;
      g.__uttCamera = this.camera;
      this.cleanups.push(() => {
        delete g.__uttRenderFrame;
        delete g.__uttNav;
        delete g.__uttStore;
        delete g.__uttCamera;
      });
    }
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
    if (this.nav.pose.frame === frame) this.applyPreset(this.def.initialPreset);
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

  private catalogueReady: Promise<void> | null = null;

  /** Once only: a shared link and the start-up timer may both ask. */
  private loadCatalogue(): Promise<void> {
    return (this.catalogueReady ??= this.addCatalogue());
  }

  private async addCatalogue(): Promise<void> {
    const catalogue = this.def.catalogue;
    if (!catalogue) return;
    try {
      const { layers, placedIds } = await catalogue.load();
      if (this.disposed) return;
      for (const layer of layers) this.addLayer(layer);
      const have = this.nav.targetList().map((t) => t.id);
      this.store.getState().setNavTargets([...new Set([...have, ...placedIds])]);
    } catch (e) {
      console.error('Catalogues did not load', e);
    }
  }

  /** Catalogue objects get a frame and a shape only when someone goes to them. */
  private ensureTarget(id: string): void {
    if (this.nav.hasTarget(id)) return;
    const made = this.def.catalogue?.materialize(id);
    if (!made) return;
    for (const layer of made.layers) this.addLayer(layer);
    this.nav.addTarget(made.target);
    this.markers?.add(made.target);
    this.markerStates.push({ id: made.target.id, x: 0, y: 0, opacity: 0 });
  }

  private applyPreset(id: string): void {
    const p = this.def.presets.find((x) => x.id === id);
    if (!p) return;
    const frame = this.def.graph.get(p.frame);
    if (!this.def.graph.isMetric(frame)) {
      console.error(`Preset "${id}": camera frame "${frame.id}" is not metric; ignored.`);
      return;
    }
    this.nav.setOrbit(frame, p.distance, p.yaw ?? 0.6, p.pitch ?? 0.35);
  }

  private onNavCommand(cmd: NavCommand): void {
    switch (cmd.type) {
      case 'flyTo':
        this.ensureTarget(cmd.id);
        this.nav.flyTo(cmd.id);
        break;
      case 'view':
        // a shared link to a catalogue object arrives before the catalogues
        if (!this.def.graph.has(cmd.frame) && cmd.frame.startsWith(CATALOGUE_FRAME)) {
          void this.loadCatalogue().then(() => {
            this.ensureTarget(cmd.frame.slice(CATALOGUE_FRAME.length));
            if (!this.disposed && this.def.graph.has(cmd.frame)) this.onNavCommand(cmd);
          });
          break;
        }
        if (this.def.graph.has(cmd.frame)) {
          const frame = this.def.graph.get(cmd.frame);
          if (this.def.graph.isMetric(frame)) {
            this.nav.setOrbit(frame, cmd.distance, cmd.yaw, cmd.pitch);
          }
        }
        break;
      case 'back':
        this.nav.back();
        break;
      case 'home': {
        const p = this.def.presets.find((x) => x.id === this.def.initialPreset);
        if (p && this.def.graph.has(p.frame)) {
          const view = this.nav.orbitView(
            this.def.graph.get(p.frame),
            p.distance,
            p.yaw ?? 0.6,
            p.pitch ?? 0.35,
          );
          this.nav.flyToView(view);
        }
        break;
      }
      case 'toggleFly':
        this.nav.toggleFly();
        break;
    }
  }

  // --- quality ------------------------------------------------------------------

  private applyQuality(tier: QualityTier): void {
    const q = QUALITY[tier];
    this.qualityTier = tier;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, q.maxPixelRatio));
    this.layerCtx.pixelRatio = this.renderer.getPixelRatio();
    this.pipeline.setQuality(q);
    this.registry.setQuality(q);
    this.resize();
  }

  // --- loop ---------------------------------------------------------------------

  private resize(): void {
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.pipeline.setSize(w, h);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private hidden = 0;

  private readonly loop = (now: number) => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    const realDt = Math.max(0, (now - this.lastTime) / 1000);
    this.lastTime = now;
    // behind the opening page nothing is visible: draw rarely, and leave the GPU to it
    if (this.store.getState().drift && this.hidden++ % 30 !== 0) return;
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
    // automatic quality: the governor watches real frame times (criterion 3.E)
    if (this.store.getState().qualityMode === 'auto' && !this.store.getState().drift) {
      const changed = this.governor.sample(realDt * 1000);
      if (changed) this.applyQuality(changed);
    }
    this.statsFrames++;
    this.statsElapsed += realDt;
    if (this.statsElapsed >= STATS_INTERVAL) this.publishStats();
  };

  private frame(dt: number, now: number): void {
    if (this.contextLost) return;
    const graph = this.def.graph;

    // 1. time
    const input = this.input.consume(this.navInput);
    this.followTour(dt, input.active);
    const state = this.store.getState();
    state.tick(dt);
    const time = this.store.getState().time;
    const frameCtx: FrameContext = {
      time,
      timeYears: time.years,
      scaleFactor: state.cosmology.scaleFactorAtSeconds(time.sinceBigBangS),
    };

    // 2. frames and camera (navigation owns the pose)
    graph.update(frameCtx);
    const nav = this.nav;
    this.followTime(time.years, frameCtx.scaleFactor);
    const s = this.store.getState();
    if (s.drift || s.tourChapter !== null) nav.drift(0.035 * dt);
    nav.update(dt, input);
    this.camPos.copy(nav.pose.position);
    this.camera.quaternion.copy(nav.pose.orientation);
    this.camera.near = Math.max(1e-6, nav.referenceDistance * 1e-4);
    // boost travel widens the view
    const warp = s.voyage ? Math.sin(Math.PI * nav.flightProgress) : 0;
    this.camera.fov = FOV_DEG + 16 * warp;
    this.camera.updateProjectionMatrix();
    if (nav.jumps !== this.seenJumps) {
      this.seenJumps = nav.jumps;
      this.fadeIn(); // reduced motion: a short fade instead of a flight
    }

    // 3. floating origin: one pass over the frame graph, then place render groups
    this.cameraSpace.update(graph, nav.pose.frame, this.camPos);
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
    ctx.era = eraState(state.cosmology, time.sinceBigBangS);
    ctx.dt = dt;
    ctx.wallSeconds = (now - this.startTime) / 1000;
    ctx.cameraFrame = nav.pose.frame;
    if (this.def.motion) this.def.motion.visible = this.store.getState().galaxyMotion;
    this.registry.update(ctx);
    this.updateMarkers();

    // 5. render (HDR pipeline: bloom → AgX → sRGB + dither)
    if (s.voyage) this.flyShip(dt, input, warp);
    else this.pipeline.setOverlay(null);
    this.pipeline.render();
  }

  /** Voyage: the ship over the universe, and what is around it. */
  private flyShip(dt: number, input: NavInput, warp: number): void {
    const model = this.store.getState().shipModel;
    this.ship ??= new ShipView(model);
    this.ship.setModel(model);
    this.ship.prepare(this.renderer);
    this.pipeline.setOverlay(this.ship.scene, this.ship.camera);
    this.ship.setAspect(this.camera.aspect);
    this.ship.update(dt, {
      moveX: input.moveX,
      moveY: input.moveY,
      moveZ: input.moveZ,
      boost: input.boost,
      orientation: this.camera.quaternion,
      warp,
    });
    this.contactClock -= dt;
    if (this.contactClock > 0) return;
    this.contactClock = 0.15;
    this.camQuatInv.copy(this.camera.quaternion).invert();
    const contacts = this.nav
      .targetList()
      .filter((t) => this.def.graph.has(t.frame))
      .map((t) => {
        const frame = this.def.graph.get(t.frame);
        const rel = this.cameraSpace.modelView(frame, this.tmpSim).translation;
        const distance = rel.length();
        const v = this.tmpVec.set(rel.x, rel.y, rel.z).applyQuaternion(this.camQuatInv);
        return { id: t.id, label: t.label, distance, bearing: Math.atan2(v.x, -v.z) };
      })
      .sort((a, b) => a.distance - b.distance);
    this.store.getState().setContacts(contacts);
  }

  /** Guided journey: drive time and camera; any input of the visitor's ends it. */
  private followTour(dt: number, userActed: boolean): void {
    const s = this.store.getState();
    if (s.tourChapter === null) {
      this.tour = null;
      return;
    }
    this.tour ??= { elapsed: 0, chapter: -1, time: null };
    const t = this.tour;
    // moving the camera or the timeline hands control back
    if (userActed || s.playing || (t.time && s.time !== t.time)) {
      s.stopTour();
      return;
    }
    const m = tourAt(t.elapsed, s.timeMax.sinceBigBangS);
    t.elapsed += dt;
    s.setTime(m.done ? s.timeMax : CosmicTime.fromSinceBigBang(m.timeS, s.cosmology.ageSeconds));
    t.time = this.store.getState().time;
    if (m.done) {
      s.stopTour();
      return;
    }
    if (m.chapter !== t.chapter) {
      t.chapter = m.chapter;
      s.setTourChapter(m.chapter);
      const camera = TOUR[m.chapter]!.camera;
      if (camera && 'preset' in camera) this.applyPreset(camera.preset);
      else if (camera) {
        this.ensureTarget(camera.flyTo);
        this.nav.flyTo(camera.flyTo);
      }
    }
  }

  /**
   * Place and time (Phase 5.5): when the thing being looked at does not exist
   * yet, stand back to the scale where something does, and say so.
   */
  private followTime(years: number, scaleFactor: number): void {
    const graph = this.def.graph;
    if (!graph.has('galaxy') || !this.def.targets?.length) return;
    const { cosmology, regionNotice, setRegionNotice } = this.store.getState();
    const age = cosmology.ageYears;
    const id = this.nav.intendedId;
    const found = this.nav.targetList().find((t) => t.id === id)?.label;
    const label = id === 'sun' ? 'The Sun' : (found ?? 'The Milky Way');
    let notice: string | null = null;
    if (!existsAt('milky-way', years, age)) {
      this.nav.setRegion({
        frame: graph.root,
        distance: REGION_COMOVING_MPC * scaleFactor * MEGAPARSEC,
      });
      const typical = years < 5e8 ? ' Shown: a typical patch, not our sky.' : '';
      notice = `${label} has not formed yet. This is the region that will become the Milky Way.${typical}`;
    } else if (id && years < bornYears(id, age)) {
      this.nav.setRegion({ frame: graph.get('galaxy'), distance: REGION_GALAXY });
      notice = `${label} has not formed yet. This is the Milky Way as it was before.`;
    } else {
      this.nav.setRegion(null);
    }
    if (notice !== regionNotice) setRegionNotice(notice);
  }

  /** Project each target to the screen and fade its marker by distance and apparent size. */
  private updateMarkers(): void {
    if (!this.markers) return;
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    const p = this.camera.projectionMatrix.elements;
    this.camQuatInv.copy(this.camera.quaternion).invert();
    const targets = this.nav.targetList();
    for (let i = 0; i < targets.length; i++) {
      const t = targets[i]!;
      const st = this.markerStates[i]!;
      st.opacity = 0;
      if (!this.def.graph.has(t.frame)) continue;
      const s = this.store.getState();
      if (!existsAt(t.id, s.time.years, s.cosmology.ageYears)) continue;
      const rel = this.cameraSpace.modelView(this.def.graph.get(t.frame), this.tmpSim).translation;
      const d = rel.length();
      if (!(d > 0)) continue;
      const v = this.tmpVec.set(rel.x / d, rel.y / d, rel.z / d).applyQuaternion(this.camQuatInv);
      if (v.z > -1e-3) continue; // behind the camera
      st.x = ((1 + (p[0]! * v.x) / -v.z) / 2) * w;
      st.y = ((1 - (p[5]! * v.y) / -v.z) / 2) * h;
      if (st.x < -50 || st.x > w + 50 || st.y < -50 || st.y > h + 50) continue;
      const size = 1 - smoothstep(0.03, 0.08, t.radius / d); // the object itself is on screen
      st.opacity = scaleFade(d, t.markerRange, 0.4) * size;
    }
    this.markers.update(this.markerStates, this.nav.focusId);
  }

  private fadeIn(): void {
    const c = this.renderer.domElement;
    c.style.transition = 'none';
    c.style.opacity = '0';
    requestAnimationFrame(() => {
      c.style.transition = 'opacity 400ms ease-out';
      c.style.opacity = '1';
    });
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
          this.nav.pose.frame,
          this.camPos,
        );
      } catch {
        // diagnostics only
      }
    }
    this.store.getState().setStats({
      fps: this.statsFrames / this.statsElapsed,
      frameMs: this.statsCpuMs / this.statsFrames,
      cameraFrame: this.nav.pose.frame.label,
      cameraDistance: this.nav.range.distance,
      floatingOriginError: precision.floatingOriginError,
      naiveGlobalError: precision.naiveGlobalError,
      probeDistance: precision.distance,
      layers: this.registry.status(),
      loopError: this.contextLost ? 'WebGL context lost — waiting for restore' : this.loopError,
      depthMode: this.pipeline.depthMode,
      qualityTier: this.qualityTier,
      navMode: this.nav.mode,
      cameraSpeed: this.nav.speed,
      nearestLabel: this.nav.range.label,
      nearestDistance: this.nav.nearest?.distance ?? 0,
      nearSolar: this.def.graph.has('sun')
        ? this.cameraSpace.distanceTo(this.def.graph.get('sun'))
        : null,
      focusId: this.nav.focusId,
      lastReparent: this.nav.lastReparent
        ? `${this.nav.lastReparent.from} → ${this.nav.lastReparent.to}`
        : null,
      reparentCount: this.nav.reparentCount,
      canGoBack: this.nav.historyLength > 0,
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
    this.ship?.dispose();
    this.pipeline.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
