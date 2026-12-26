import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BoardCameraRig } from './board-camera-rig.ts';
import { attachPointerControls } from './pointer-controls.ts';

let element: HTMLElement;
let rig: BoardCameraRig;
let detach: () => void;

beforeEach(() => {
  element = document.createElement('div');
  element.setPointerCapture = vi.fn();
  document.body.append(element);
  rig = new BoardCameraRig();
  detach = attachPointerControls(element, rig);
});
afterEach(() => {
  detach();
  element.remove();
});

const pointer = (type: string, x: number, y: number, init: PointerEventInit = {}) => {
  const event = new MouseEvent(type, { clientX: x, clientY: y, bubbles: true, ...init });
  element.dispatchEvent(Object.assign(event, { pointerId: init.pointerId ?? 1 }));
};
const wheel = (init: WheelEventInit) => {
  const event = new WheelEvent('wheel', { cancelable: true, ...init });
  element.dispatchEvent(event);
  return event;
};

describe('attachPointerControls', () => {
  it('pans with a drag, but not with a click', () => {
    const pan = vi.spyOn(rig, 'pan');
    pointer('pointerdown', 100, 100);
    pointer('pointermove', 102, 101);
    expect(pan).not.toHaveBeenCalled();
    pointer('pointermove', 120, 90);
    expect(pan).toHaveBeenLastCalledWith({ x: -20, y: -10 });
    pointer('pointermove', 121, 90, { pointerId: 2 });
    pointer('pointerup', 120, 90);
    pointer('pointermove', 200, 200);
    expect(pan).toHaveBeenCalledOnce();
  });

  it.each([
    ['the right button', { button: 2 }],
    ['Shift', { button: 0, shiftKey: true }],
  ])('rotates with %s', (_, init) => {
    const pan = vi.spyOn(rig, 'pan');
    const { azimuth } = rig.pose;
    pointer('pointerdown', 0, 0, init);
    pointer('pointermove', 50, 0);
    expect(rig.pose.azimuth).toBeLessThan(azimuth);
    expect(pan).not.toHaveBeenCalled();
  });

  it('zooms with the wheel, and keeps the page from zooming', () => {
    const zoom = vi.spyOn(rig, 'zoomBy');
    expect(wheel({ deltaY: -100 }).defaultPrevented).toBe(true);
    expect(zoom.mock.lastCall?.[0]).toBeGreaterThan(1);
    wheel({ deltaY: 3, deltaMode: WheelEvent.DOM_DELTA_LINE });
    expect(zoom.mock.lastCall?.[0]).toBeLessThan(1);
  });

  it('claims its clicks, and takes the focus from other controls', () => {
    const input = document.createElement('input');
    document.body.append(input);
    input.focus();
    pointer('pointerdown', 0, 0);
    expect(document.activeElement).toBe(document.body);
    const mousedown = new MouseEvent('mousedown', { cancelable: true });
    element.dispatchEvent(mousedown);
    expect(mousedown.defaultPrevented).toBe(true);
    input.remove();
  });

  it('leaves no listener behind', () => {
    detach();
    const pan = vi.spyOn(rig, 'pan');
    pointer('pointerdown', 0, 0);
    pointer('pointermove', 90, 0);
    expect(wheel({ deltaY: 100 }).defaultPrevented).toBe(false);
    expect(pan).not.toHaveBeenCalled();
  });
});
