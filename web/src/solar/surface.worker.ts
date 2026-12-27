/** Paints one surface off the main thread. */
import type { BodyId } from './ephemeris';
import { paintSurface } from './surfaces';

self.onmessage = (e: MessageEvent<BodyId | 'clouds'>) => {
  const pixels = paintSurface(e.data);
  self.postMessage(pixels, { transfer: [pixels.data.buffer] });
};
