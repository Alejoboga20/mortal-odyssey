import type { Page } from '@playwright/test';

/**
 * Simulated controllers, by replacing `navigator.getGamepads`. They prove the logic in a real browser, and
 * nothing about physical controllers: see docs/INPUT_SYSTEM.md.
 */
export const BUTTONS = {
  a: 0,
  b: 1,
  x: 2,
  y: 3,
  lb: 4,
  rb: 5,
  up: 12,
  down: 13,
  left: 14,
  right: 15,
} as const;
export type ButtonName = keyof typeof BUTTONS;

interface SimulatedPad {
  buttons: number[];
  axes: number[];
}
declare global {
  interface Window {
    uiPads: SimulatedPad[];
  }
}

export async function simulateControllers(page: Page, count: number): Promise<void> {
  await page.addInitScript((padCount) => {
    window.uiPads = Array.from({ length: padCount }, () => ({
      buttons: Array<number>(17).fill(0),
      axes: [0, 0, 0, 0],
    }));
    navigator.getGamepads = () =>
      window.uiPads.map(
        (pad, index) =>
          ({
            id: 'Simulated controller (STANDARD GAMEPAD Vendor: 0000 Product: 0000)',
            index,
            mapping: 'standard',
            connected: true,
            timestamp: 0,
            axes: pad.axes,
            buttons: pad.buttons.map((value) => ({ value, pressed: value > 0, touched: false })),
            vibrationActuator: null,
          }) as unknown as Gamepad,
      );
  }, count);
}

/** Waits until the page has read the controllers twice, so that no press is missed. */
const frames = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        let left = 3;
        const next = () => {
          left -= 1;
          if (left === 0) resolve();
          else requestAnimationFrame(next);
        };
        requestAnimationFrame(next);
      }),
  );

export async function hold(page: Page, pad: number, button: ButtonName, isDown = true) {
  await page.evaluate(
    ([padIndex, index, value]) => {
      const simulated = window.uiPads[padIndex];
      if (simulated) simulated.buttons[index] = value;
    },
    [pad, BUTTONS[button], isDown ? 1 : 0] as const,
  );
  await frames(page);
}

/** Presses and lets go of buttons, one after the other. */
export async function press(page: Page, pad: number, ...buttons: ButtonName[]) {
  for (const button of buttons) {
    await hold(page, pad, button);
    await hold(page, pad, button, false);
  }
}
