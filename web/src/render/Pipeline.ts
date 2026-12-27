/**
 * HDR render pipeline (Phase 3.0):
 *   scene → half-float HDR target (float depth) → bloom → AgX tone mapping →
 *   sRGB output with dithering (no banding in dark gradients).
 *
 * Depth (Phase 3.1): the renderer is created with BOTH reversed-Z and the
 * logarithmic depth buffer requested; Three.js uses reversed-Z when the GPU
 * supports EXT_clip_control (no per-fragment depth writes, so early-Z stays on)
 * and falls back to log depth otherwise. The HDR target has a 32-bit float depth
 * texture, which reversed-Z needs for its precision.
 */

import {
  AgXToneMapping,
  DepthTexture,
  FloatType,
  HalfFloatType,
  LinearSRGBColorSpace,
  NoToneMapping,
  Vector2,
  WebGLRenderTarget,
  type PerspectiveCamera,
  type Scene,
  type ShaderMaterial,
  type WebGLRenderer,
} from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { QualitySettings } from '@/engine/quality';

export type DepthMode = 'reversed-z' | 'logarithmic' | 'standard';

/** Which depth strategy the renderer actually got. */
export function depthModeOf(renderer: WebGLRenderer): DepthMode {
  const caps = renderer.capabilities as {
    reversedDepthBuffer?: boolean;
    logarithmicDepthBuffer?: boolean;
  };
  if (caps.reversedDepthBuffer) return 'reversed-z';
  if (caps.logarithmicDepthBuffer) return 'logarithmic';
  return 'standard';
}

/** ±0.5/255 noise after tone mapping and sRGB encoding breaks up banding. */
function addDither(pass: OutputPass): void {
  const material = (pass as unknown as { material: ShaderMaterial }).material;
  const src = material.fragmentShader;
  const end = src.lastIndexOf('}');
  material.fragmentShader =
    src.slice(0, end) +
    `
      // dithering: interleaved gradient noise (Jimenez 2014)
      float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
      gl_FragColor.rgb += (ign - 0.5) / 255.0;
    ` +
    src.slice(end);
  material.needsUpdate = true;
}

/**
 * Bloom feeds on the energy ABOVE the threshold, capped per pixel. The stock
 * filter passes the whole pixel once it crosses the threshold, so a resolved
 * stellar disc (large area, modest intensity) poured its full radiance into
 * every blur level and fogged the frame. With excess-only input, glare scales
 * with how far a pixel is over-exposed; the cap stops a big disc from
 * dominating, while point stars (tiny area) keep their halos.
 */
export const BLOOM_EXCESS_CAP = 2;
/**
 * Per-mip bloom weights, used as-is (bloom radius 0: the stock radius blends each
 * weight towards 1.2 − w, which lifted the widest level from 0.05 to ~0.43 and
 * fogged the frame around large bright areas).
 */
export const BLOOM_MIP_WEIGHTS = [1.0, 0.7, 0.4, 0.2, 0.08];

function applyExcessBloom(pass: UnrealBloomPass): void {
  const material = (pass as unknown as { materialHighPassFilter: ShaderMaterial })
    .materialHighPassFilter;
  material.uniforms.uExcessCap = { value: BLOOM_EXCESS_CAP };
  material.fragmentShader = /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float luminosityThreshold;
    uniform float uExcessCap;
    varying vec2 vUv;
    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      float v = luminance(c);
      float excess = clamp(v - luminosityThreshold, 0.0, uExcessCap);
      gl_FragColor = vec4(c * (excess / max(v, 1e-6)), 1.0);
    }`;
  material.needsUpdate = true;
  const composite = (pass as unknown as { compositeMaterial: ShaderMaterial }).compositeMaterial;
  composite.uniforms.bloomFactors!.value = [...BLOOM_MIP_WEIGHTS];
}

export interface PipelineToggles {
  bloom: boolean;
  toneMapping: boolean;
}

export class RenderPipeline {
  readonly depthMode: DepthMode;
  private readonly composer: EffectComposer;
  private readonly target: WebGLRenderTarget;
  private readonly bloom: UnrealBloomPass;
  private readonly output: OutputPass;
  private overlay: RenderPass | null = null;
  private quality: QualitySettings | null = null;
  readonly toggles: PipelineToggles = { bloom: true, toneMapping: true };

  constructor(
    private readonly renderer: WebGLRenderer,
    scene: Scene,
    camera: PerspectiveCamera,
  ) {
    this.depthMode = depthModeOf(renderer);
    renderer.toneMapping = AgXToneMapping;
    renderer.toneMappingExposure = 1;

    const size = renderer.getDrawingBufferSize(new Vector2());
    this.target = new WebGLRenderTarget(Math.max(1, size.x), Math.max(1, size.y), {
      type: HalfFloatType,
      // explicit, for clarity (the double sRGB encoding was the clear colour, see Engine)
      colorSpace: LinearSRGBColorSpace,
      depthTexture: new DepthTexture(Math.max(1, size.x), Math.max(1, size.y), FloatType),
      samples: 4,
    });
    this.composer = new EffectComposer(renderer, this.target);
    this.composer.addPass(new RenderPass(scene, camera));
    // only HDR intensities above ~1 (bright stars, stellar surfaces) bloom
    this.bloom = new UnrealBloomPass(new Vector2(size.x, size.y), 0.85, 0, 1.0);
    applyExcessBloom(this.bloom);
    this.composer.addPass(this.bloom);
    this.output = new OutputPass();
    addDither(this.output);
    this.composer.addPass(this.output);
  }

  /** A second scene drawn over the first, on its own depth (the ship). */
  setOverlay(scene: Scene | null, camera?: PerspectiveCamera): void {
    if (scene && camera && !this.overlay) {
      this.overlay = new RenderPass(scene, camera);
      this.overlay.clear = false;
      this.overlay.clearDepth = true;
      this.composer.insertPass(this.overlay, 1);
    }
    if (this.overlay) this.overlay.enabled = scene !== null;
  }

  setSize(width: number, height: number): void {
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(width, height);
  }

  setQuality(q: QualitySettings): void {
    const prev = this.quality;
    this.quality = q;
    this.bloom.enabled = q.bloom && this.toggles.bloom;
    if (!prev || prev.msaa !== q.msaa) {
      for (const t of [this.composer.renderTarget1, this.composer.renderTarget2]) {
        t.samples = q.msaa;
        t.dispose(); // reallocated with the new sample count on next use
      }
    }
  }

  setToggles(t: Partial<PipelineToggles>): void {
    Object.assign(this.toggles, t);
    this.bloom.enabled = this.toggles.bloom && (this.quality?.bloom ?? true);
    this.renderer.toneMapping = this.toggles.toneMapping ? AgXToneMapping : NoToneMapping;
  }

  render(): void {
    this.composer.render();
  }

  dispose(): void {
    this.composer.dispose();
    this.target.depthTexture?.dispose();
    this.target.dispose();
    this.bloom.dispose();
    this.output.dispose();
  }
}
