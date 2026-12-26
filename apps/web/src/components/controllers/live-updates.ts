import type { Vector2 } from '../../input/index.ts';

/*
 * These write to the DOM directly, once per frame. The elements they change are rendered
 * neutral, and React never touches the changed attributes and texts again.
 */

type Root = Element | null;

/** Lights the elements marked `data-lamp` whose name is active. */
export function updateLamps(root: Root, isActive: (name: string) => boolean): void {
  for (const lamp of root?.querySelectorAll('[data-lamp]') ?? []) {
    lamp.setAttribute('data-active', String(isActive(lamp.getAttribute('data-lamp') ?? '')));
  }
}

export function updateText(root: Root, name: string, text: string): void {
  const element = root?.querySelector(`[data-text="${name}"]`);
  if (element && element.textContent !== text) element.textContent = text;
}

/** Moves the group marked `data-knob` up to `reach` SVG units from the center. */
export function updateKnob(root: Root, name: string, { x, y }: Vector2, reach: number): void {
  root
    ?.querySelector(`[data-knob="${name}"]`)
    ?.setAttribute('transform', `translate(${x * reach} ${-y * reach})`);
}

/** Fills the bar marked `data-fill`, whose origin is its bottom edge. */
export function updateFill(root: Root, name: string, value: number): void {
  root?.querySelector(`[data-fill="${name}"]`)?.setAttribute('transform', `scale(1 ${value})`);
}

export const formatStick = ({ x, y }: Vector2) => `${x.toFixed(2)}, ${y.toFixed(2)}`;
