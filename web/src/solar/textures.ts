/** Textures for the worlds; painting happens in a worker so flying never stalls. */

import {
  ClampToEdgeWrapping,
  DataTexture,
  LinearFilter,
  RepeatWrapping,
  SRGBColorSpace,
} from 'three';
import type { BodyId } from './ephemeris';
import type { Pixels } from './surfaces';

export function toTexture({ data, w, h }: Pixels): DataTexture {
  const t = new DataTexture(data, w, h);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = h > 1 ? RepeatWrapping : ClampToEdgeWrapping;
  t.wrapT = ClampToEdgeWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** A single pixel of the world's colour, shown until the real surface arrives. */
export function flatTexture(tint: number, alpha = 255): DataTexture {
  const data = new Uint8Array([(tint >> 16) & 255, (tint >> 8) & 255, tint & 255, alpha]);
  return toTexture({ data, w: 1, h: 1 });
}

/** Paint in a worker; returns a function that stops it. */
export function loadSurface(id: BodyId | 'clouds', done: (t: DataTexture) => void): () => void {
  const worker = new Worker(new URL('./surface.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = (e: MessageEvent<Pixels>) => {
    done(toTexture(e.data));
    worker.terminate();
  };
  worker.postMessage(id);
  return () => worker.terminate();
}
