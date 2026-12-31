import { act, render } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { vi } from 'vitest';

import { useNavigationSystem } from '../game-ui/navigation/use-navigation.ts';
import { useInputSystem } from '../hooks/use-input.ts';
import { inputSystem, type LocalPlayerSlot } from '../input/index.ts';
import type { StandardButton } from '../input/adapters/gamepad.ts';
import { createFakeGamepad, installFakeInput, type FakeGamepad } from './fake-gamepad.ts';

/**
 * jsdom has no layout. An element is where the closest `data-at="column row"` puts it, in cells of 100 px.
 * Without one, focusable elements are below each other.
 */
function fakeRect(this: Element): DOMRect {
  const [column, row] = this.closest('[data-at]')?.getAttribute('data-at')?.split(' ') ?? [];
  const all = [...document.querySelectorAll('[data-focus-id]')];
  const x = Number(column ?? 0) * 100;
  const y = Number(row ?? all.indexOf(this)) * 100;
  return new DOMRect(x, y, 80, 80);
}

/** What the application shell does. */
function Shell({ children }: { children?: ReactNode }) {
  useInputSystem();
  useNavigationSystem();
  return children;
}

/** Renders a part of the interface with the real input system, and with simulated controllers. */
export async function renderGameUi(ui: ReactNode) {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(fakeRect);
  Element.prototype.scrollIntoView = vi.fn();
  const browser = installFakeInput();
  const wrap = (children: ReactNode) => createElement(Shell, null, children);
  const view = render(wrap(ui));
  await act(async () => {});

  const frame = async (elapsedMs = 16) => {
    // The scopes and the focus settle in a microtask.
    await act(async () => {
      browser.frame(elapsedMs);
      await Promise.resolve();
    });
  };
  return {
    frame,
    async update(next: ReactNode) {
      view.rerender(wrap(next));
      await act(async () => {});
    },
    /** A simulated controller, with a seat or without. */
    async plug(index = 0, slot?: LocalPlayerSlot): Promise<FakeGamepad> {
      const fake = createFakeGamepad(index);
      await act(async () => {
        browser.plug(fake);
        await Promise.resolve();
      });
      await frame();
      if (slot !== undefined) {
        const devices = inputSystem.store.getState().devices;
        const device = devices.filter(({ kind }) => kind === 'gamepad').at(-1);
        await act(async () => {
          if (device) inputSystem.assignDevice(slot, device.id);
          await Promise.resolve();
        });
      }
      return fake;
    },
    async press(fake: FakeGamepad, ...buttons: StandardButton[]) {
      for (const button of buttons) {
        fake.held = { [button]: 1 };
        await frame();
        fake.held = {};
        await frame();
      }
    },
  };
}

export const focusedNames = () =>
  [...document.querySelectorAll('[data-focused]')].map((element) => element.textContent);
