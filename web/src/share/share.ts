/**
 * Share links (M2 step 2.4): time and place in the URL fragment, so nothing is
 * sent to a server. `#t=<years since the Big Bang | now>&v=<frame,m,yaw,pitch>`.
 */

export interface SharedView {
  frame: string;
  /** Camera distance from the frame origin, metres. */
  distance: number;
  yaw: number;
  pitch: number;
}

export interface SharedState {
  /** Years since the Big Bang, or null for the present. */
  years: number | null;
  view: SharedView | null;
}

export function encodeShare(s: SharedState): string {
  const parts = [`t=${s.years === null ? 'now' : Number(s.years.toPrecision(12))}`];
  if (s.view) {
    const { frame, distance, yaw, pitch } = s.view;
    parts.push(
      `v=${frame},${String(Number(distance.toPrecision(8))).replace('e+', 'e')},${yaw.toFixed(4)},${pitch.toFixed(4)}`,
    );
  }
  return `#${parts.join('&')}`;
}

/** Returns null unless the fragment is a share link; bad parts are dropped. */
export function decodeShare(hash: string): SharedState | null {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const t = params.get('t');
  if (t === null) return null;
  const years = t === 'now' ? null : Number(t);
  if (years !== null && !(Number.isFinite(years) && years >= 0)) return null;
  let view: SharedView | null = null;
  const [frame, ...rest] = (params.get('v') ?? '').split(',');
  const [distance, yaw, pitch] = rest.map(Number);
  if (
    frame &&
    rest.length === 3 &&
    distance! > 0 &&
    [distance, yaw, pitch].every(Number.isFinite)
  ) {
    view = { frame, distance: distance!, yaw: yaw!, pitch: pitch! };
  }
  return { years, view };
}
