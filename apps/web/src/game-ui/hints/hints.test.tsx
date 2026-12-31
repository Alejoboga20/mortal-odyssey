import { act, fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { renderGameUi } from '../../test/game-ui.ts';
import { FocusableButton, GameScreen, type Hint } from '../index.ts';
import { glyphsFor, type HintSubject } from './hint-controls.ts';

const labels = (subject: HintSubject, kind: 'gamepad' | 'keyboard-mouse') =>
  glyphsFor(subject, { kind, gamepadFamily: 'xbox' }).map(({ label }) => label);

describe('controls of a hint', () => {
  it.each([
    ['confirm', 'A', '↵'],
    ['cancel', 'B', 'Esc'],
    ['context', 'X', 'X'],
    ['inventory', 'Y', 'I'],
    ['previousTab', 'LB', 'Q'],
    ['nextTab', 'RB', 'E'],
    ['pause', 'Menu', 'M'],
    ['overview', 'View', 'P'],
  ] as const)('%s is %s on a controller', (subject, button, key) => {
    expect(labels(subject, 'gamepad')).toEqual([button]);
    expect(labels(subject, 'keyboard-mouse').join().toLowerCase()).toContain(
      key === '↵' ? 'enter' : key.toLowerCase(),
    );
  });

  it('has nothing for sticks on a keyboard', () => {
    expect(labels('right-stick', 'keyboard-mouse')).toEqual([]);
    expect(labels('triggers', 'gamepad')).toEqual(['LT', 'RT']);
  });

  it('uses the signs of the controller in use', () => {
    const [glyph] = glyphsFor('confirm', { kind: 'gamepad', gamepadFamily: 'playstation' });
    expect(glyph?.label).not.toBe('A');
  });
});

describe('hints on a screen', () => {
  const hints: Hint[] = [{ subject: 'cancel', label: 'Back' }];
  const ui = (onCancel = vi.fn()) => (
    <GameScreen id="test" hints={hints} onCancel={onCancel}>
      <FocusableButton onPress={vi.fn()}>a</FocusableButton>
    </GameScreen>
  );
  const shown = () => screen.getByRole('list', { name: 'Controls' }).querySelector('[role=img]');

  it('follow the device used last, by its presses only', async () => {
    const { plug, press, frame } = await renderGameUi(ui());
    expect(shown()).toHaveAccessibleName('B button');
    act(() => {
      fireEvent.keyDown(document.body, { code: 'ArrowDown', key: 'ArrowDown' });
    });
    expect(shown()).toHaveAccessibleName('Escape key');
    const pad = await plug();
    // A stick that does not rest in the middle.
    pad.axes = [0.12, 0.1, 0, 0];
    await frame();
    expect(shown()).toHaveAccessibleName('Escape key');
    pad.axes = [0, 0, 0, 0];
    await press(pad, 'DPAD_DOWN');
    expect(shown()).toHaveAccessibleName('B button');
  });

  it('can be clicked', async () => {
    const onCancel = vi.fn();
    await renderGameUi(ui(onCancel));
    fireEvent.click(screen.getByRole('button', { name: /Back/ }));
    expect(onCancel).toHaveBeenCalledOnce();
  });
});
