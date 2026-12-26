import type { Vector2 } from '../../../input/index.ts';

const format = (value: number) => value.toFixed(2);

export function updateStick(element: HTMLElement | null, { x, y }: Vector2): void {
  const dot = element?.querySelector<HTMLElement>('[data-dot]');
  const value = element?.querySelector('[data-value]');
  if (!dot || !value) return;
  dot.style.left = `${50 + x * 50}%`;
  dot.style.top = `${50 - y * 50}%`;
  value.textContent = `${format(x)}, ${format(y)}`;
}

export function updateTrigger(element: HTMLElement | null, value: number): void {
  const bar = element?.querySelector<HTMLElement>('[data-bar]');
  const text = element?.querySelector('[data-value]');
  if (!bar || !text) return;
  bar.style.width = `${value * 100}%`;
  text.textContent = format(value);
}

export function updateLamps(
  container: HTMLElement | null,
  isActive: (name: string) => boolean,
): void {
  for (const lamp of container?.querySelectorAll<HTMLElement>('[data-lamp]') ?? []) {
    lamp.dataset['active'] = String(isActive(lamp.dataset['lamp'] ?? ''));
  }
}
