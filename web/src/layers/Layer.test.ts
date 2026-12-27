import { referenceCosmology } from '@/core/cosmology';
import { eraState } from '@/core/era';
import { describe, expect, it, vi } from 'vitest';
import { Object3D } from 'three';
import { CosmicTime } from '@/core/time';
import { FrameGraph, type Frame } from '@/frames/FrameGraph';
import { distanceToLayer, scaleFade, timeFade, type Layer, type LayerContext } from './Layer';
import { LayerRegistry } from './LayerRegistry';

const NOW = 13.8e9;

function ctx(g: FrameGraph, timeYears: number, distance = 1, mpu = 1): LayerContext {
  return {
    time: CosmicTime.fromSinceEpoch(0, 1),
    timeYears,
    era: eraState(referenceCosmology, 1e17),
    scaleFactor: 1,
    dt: 0,
    wallSeconds: 0,
    cameraFrame: g.root,
    distanceToFrame: () => distance,
    metersPerUnit: () => mpu,
    pixelRatio: 1,
  };
}

function layer(frame: Frame, extra: Partial<Layer> = {}): Layer {
  return {
    id: 'l',
    label: 'L',
    provenance: 'procedural',
    frame,
    object: new Object3D(),
    timeRange: [0, Infinity],
    scaleRange: [0, Infinity],
    ...extra,
  };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('fades', () => {
  it('time fade is linear-time, inside the range, and open-ended at Infinity', () => {
    expect(timeFade(NOW, [9.2e9, Infinity], 0.1)).toBe(1); // visible "today"
    expect(timeFade(9.0e9, [9.2e9, Infinity], 0.1)).toBe(0);
    const mid = timeFade(9.2e9 * 1.05, [9.2e9, Infinity], 0.1);
    expect(mid).toBeGreaterThan(0.4);
    expect(mid).toBeLessThan(0.6);
    expect(timeFade(1e-40, [0, 1e5], 0.1)).toBe(1);
    expect(timeFade(1e5, [0, 1e5], 0.1)).toBe(0);
  });

  it('scale fade works in decades and treats 0/Infinity as open', () => {
    expect(scaleFade(1e5, [1e3, 1e7], 0.5)).toBe(1);
    expect(scaleFade(10, [1e3, 1e7], 0.5)).toBe(0);
    expect(scaleFade(0, [0, 1e7], 0.5)).toBe(1);
    expect(scaleFade(1e30, [0, Infinity], 0.5)).toBe(1);
  });

  it('measures distance to the bounding sphere in metres', () => {
    const g = new FrameGraph();
    const l = layer(g.root, { boundingRadius: 2 });
    expect(distanceToLayer(l, ctx(g, NOW, 10, 3))).toBe(4); // 10 m − 2 units × 3 m
    expect(distanceToLayer(l, ctx(g, NOW, 1, 3))).toBe(0); // inside
  });
});

describe('LayerRegistry lifecycle', () => {
  it('keeps a layer hidden until it has loaded', async () => {
    const g = new FrameGraph();
    let resolve!: () => void;
    const update = vi.fn();
    const l = layer(g.root, { load: () => new Promise<void>((r) => (resolve = r)), update });
    const reg = new LayerRegistry();
    reg.add(l);
    reg.update(ctx(g, NOW));
    expect(l.object.visible).toBe(false);
    expect(reg.status()[0]?.state).toBe('loading');
    resolve();
    await flush();
    reg.update(ctx(g, NOW));
    expect(l.object.visible).toBe(true);
    expect(update).toHaveBeenCalledTimes(1);
  });

  it('isolates failures: failed load or throwing update disables only that layer', async () => {
    const g = new FrameGraph();
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const reg = new LayerRegistry();
    reg.add(layer(g.root, { id: 'bad-load', load: () => Promise.reject(new Error('404')) }));
    reg.add(
      layer(g.root, {
        id: 'bad-update',
        update: () => {
          throw new Error('boom');
        },
      }),
    );
    const good = layer(g.root, { id: 'good' });
    reg.add(good);
    await flush();
    reg.update(ctx(g, NOW));
    reg.update(ctx(g, NOW));
    const s = Object.fromEntries(reg.status().map((x) => [x.id, x]));
    expect(s['bad-load']?.state).toBe('failed');
    expect(s['bad-load']?.error).toBe('404');
    expect(s['bad-update']?.state).toBe('failed');
    expect(s['good']?.state).toBe('ready');
    expect(good.object.visible).toBe(true);
    err.mockRestore();
  });

  it('aborts loading and disposes on remove', () => {
    const g = new FrameGraph();
    let signal!: AbortSignal;
    const dispose = vi.fn();
    const reg = new LayerRegistry();
    reg.add(
      layer(g.root, {
        load: (s) => {
          signal = s;
          return new Promise(() => {});
        },
        dispose,
      }),
    );
    reg.remove('l');
    expect(signal.aborted).toBe(true);
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(reg.status()).toHaveLength(0);
  });

  it('rejects duplicate ids', () => {
    const g = new FrameGraph();
    const reg = new LayerRegistry();
    reg.add(layer(g.root));
    expect(() => reg.add(layer(g.root))).toThrow(/Duplicate/);
  });
});
