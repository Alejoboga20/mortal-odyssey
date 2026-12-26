import type { BoardCameraRig } from './board-camera-rig.ts';

/** Movements up to this many pixels are clicks. */
export const CLICK_TOLERANCE = 4;

/** Pixels per `WheelEvent.deltaMode`: pixels, lines, pages. */
const WHEEL_UNITS = [1, 33, 300];
const ZOOM_PER_PIXEL = 0.0015;
/** Browsers report pinching on a touchpad as a wheel with Control, in small steps. */
const PINCH_SPEED = 6;
const LEFT = 0;
const RIGHT = 2;

/**
 * Direct manipulation of the picture, like Drei's controls. Everything with a meaning, such as
 * keys and controllers, goes through the input system instead. Returns what removes it.
 */
export function attachPointerControls(element: HTMLElement, rig: BoardCameraRig): () => void {
  const listeners = new AbortController();
  const { signal } = listeners;
  let drag: { id: number; isRotation: boolean; x: number; y: number; isMoving: boolean } | null =
    null;

  element.addEventListener(
    'pointerdown',
    (event) => {
      // A focused control would keep the keyboard.
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      if (drag || (event.button !== LEFT && event.button !== RIGHT)) return;
      element.setPointerCapture(event.pointerId);
      drag = {
        id: event.pointerId,
        isRotation: event.button === RIGHT || event.shiftKey,
        x: event.clientX,
        y: event.clientY,
        isMoving: false,
      };
    },
    { signal },
  );

  element.addEventListener(
    'pointermove',
    (event) => {
      if (drag?.id !== event.pointerId) return;
      const [x, y] = [event.clientX - drag.x, event.clientY - drag.y];
      if (!drag.isMoving && Math.hypot(x, y) <= CLICK_TOLERANCE) return;
      drag = { ...drag, x: event.clientX, y: event.clientY, isMoving: true };
      if (drag.isRotation) {
        const radiansPerPixel = Math.PI / Math.max(1, element.clientHeight);
        rig.orbit(-x * radiansPerPixel, y * radiansPerPixel);
      } else {
        // The board follows the pointer, so the view goes the other way.
        rig.pan({ x: -x, y });
      }
    },
    { signal },
  );

  const end = (event: PointerEvent) => {
    if (drag?.id === event.pointerId) drag = null;
  };
  element.addEventListener('pointerup', end, { signal });
  element.addEventListener('pointercancel', end, { signal });
  element.addEventListener('lostpointercapture', end, { signal });

  element.addEventListener(
    'wheel',
    (event) => {
      // Pinching would zoom the page.
      event.preventDefault();
      const pixels = event.deltaY * (WHEEL_UNITS[event.deltaMode] ?? 1);
      rig.zoomBy(Math.exp(-pixels * ZOOM_PER_PIXEL * (event.ctrlKey ? PINCH_SPEED : 1)));
    },
    { signal, passive: false },
  );

  // Tells the input system that these clicks are taken, or they would also be actions.
  for (const type of ['mousedown', 'contextmenu']) {
    element.addEventListener(
      type,
      (event) => {
        event.preventDefault();
      },
      { signal },
    );
  }
  return () => {
    listeners.abort();
  };
}
