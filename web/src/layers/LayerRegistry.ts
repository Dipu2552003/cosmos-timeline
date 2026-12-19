/**
 * Owns layer lifecycle: load (with cancellation), per-frame visibility and update,
 * error isolation (a failing layer is hidden and reported, the loop keeps running),
 * removal and disposal.
 */

import { layerVisibility, type Layer, type LayerContext } from './Layer';
import type { QualitySettings } from '@/engine/quality';

export type LayerState = 'loading' | 'ready' | 'failed';

export interface LayerStatus {
  id: string;
  label: string;
  provenance: Layer['provenance'];
  state: LayerState;
  visibility: number;
  error?: string;
}

interface Entry {
  layer: Layer;
  state: LayerState;
  visibility: number;
  error?: string;
  abort: AbortController;
}

const HIDDEN_BELOW = 1e-3;

export class LayerRegistry {
  private readonly entries = new Map<string, Entry>();
  private quality: QualitySettings | null = null;

  /** Apply a quality tier to all layers (and to layers added later). */
  setQuality(q: QualitySettings): void {
    this.quality = q;
    for (const e of this.entries.values()) this.applyQuality(e);
  }

  private applyQuality(entry: Entry): void {
    if (!this.quality || !entry.layer.setQuality) return;
    try {
      entry.layer.setQuality(this.quality);
    } catch (err) {
      this.fail(entry, err);
    }
  }

  /** Register a layer and start loading it. Hidden until loaded. */
  add(layer: Layer): void {
    if (this.entries.has(layer.id)) throw new Error(`Duplicate layer id "${layer.id}"`);
    const entry: Entry = { layer, state: 'loading', visibility: 0, abort: new AbortController() };
    this.entries.set(layer.id, entry);
    layer.object.visible = false;
    this.applyQuality(entry);

    if (!layer.load) {
      entry.state = 'ready';
      return;
    }
    const signal = entry.abort.signal;
    layer.load(signal).then(
      () => {
        if (!signal.aborted) entry.state = 'ready';
      },
      (err: unknown) => {
        if (signal.aborted) return;
        this.fail(entry, err);
      },
    );
  }

  /** Unregister, abort loading and dispose a layer. Returns it (or undefined). */
  remove(id: string): Layer | undefined {
    const entry = this.entries.get(id);
    if (!entry) return undefined;
    this.entries.delete(id);
    entry.abort.abort();
    entry.layer.object.removeFromParent();
    this.safeDispose(entry.layer);
    return entry.layer;
  }

  get(id: string): Layer | undefined {
    return this.entries.get(id)?.layer;
  }

  layers(): Layer[] {
    return [...this.entries.values()].map((e) => e.layer);
  }

  update(ctx: LayerContext): void {
    for (const entry of this.entries.values()) {
      const { layer } = entry;
      if (entry.state !== 'ready') {
        layer.object.visible = false;
        entry.visibility = 0;
        continue;
      }
      try {
        const v = layerVisibility(layer, ctx);
        entry.visibility = v;
        layer.object.visible = v > HIDDEN_BELOW;
        if (layer.object.visible) layer.update?.(ctx, v);
      } catch (err) {
        this.fail(entry, err);
      }
    }
  }

  status(): LayerStatus[] {
    return [...this.entries.values()].map((e) => ({
      id: e.layer.id,
      label: e.layer.label,
      provenance: e.layer.provenance,
      state: e.state,
      visibility: e.visibility,
      ...(e.error !== undefined ? { error: e.error } : {}),
    }));
  }

  dispose(): void {
    for (const id of [...this.entries.keys()]) this.remove(id);
  }

  private fail(entry: Entry, err: unknown): void {
    entry.state = 'failed';
    entry.visibility = 0;
    entry.error = err instanceof Error ? err.message : String(err);
    entry.layer.object.visible = false;
    console.error(`[layer ${entry.layer.id}] disabled after error:`, err);
  }

  private safeDispose(layer: Layer): void {
    try {
      layer.dispose?.();
    } catch (err) {
      console.error(`[layer ${layer.id}] dispose failed:`, err);
    }
  }
}
