import { afterEach, describe, expect, it, vi } from 'vitest';
import { InputLayer } from './input';

function setup() {
  vi.stubGlobal('window', new EventTarget());
  const dom = Object.assign(new EventTarget(), { setPointerCapture: () => {} });
  const input = new InputLayer();
  input.attach(dom as unknown as HTMLElement);
  const fire = (type: string, clientX: number, buttons: number) =>
    dom.dispatchEvent(
      Object.assign(new Event(type), {
        pointerId: 1,
        pointerType: 'mouse',
        clientX,
        clientY: 0,
        buttons,
      }),
    );
  return { input, fire };
}

describe('InputLayer mouse drag', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('drags while the button is down', () => {
    const { input, fire } = setup();
    fire('pointerdown', 0, 1);
    fire('pointermove', 30, 1);
    expect(input.consume()).toMatchObject({ dragX: 30, dragging: true });
  });

  it.each(['pointermove', 'lostpointercapture'])(
    'lets go when the release is lost (%s)',
    (type) => {
      const { input, fire } = setup();
      fire('pointerdown', 0, 1);
      fire(type, 30, 0);
      fire('pointermove', 90, 0);
      expect(input.consume()).toMatchObject({ dragX: 0, dragging: false });
    },
  );
});
