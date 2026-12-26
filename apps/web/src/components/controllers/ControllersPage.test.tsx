import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApplicationShell } from '../../app/shell/ApplicationShell.tsx';
import { inputSystem, LOCAL_PLAYER_SLOTS } from '../../input/index.ts';
import { createFakeGamepad, installFakeInput, type FakeGamepad } from '../../test/fake-gamepad.ts';
import ControllersPage from './ControllersPage.tsx';

let browser: ReturnType<typeof installFakeInput>;

beforeEach(() => {
  browser = installFakeInput();
  vi.stubGlobal('isSecureContext', true);
});
afterEach(() => {
  LOCAL_PLAYER_SLOTS.forEach((slot) => {
    inputSystem.unassignSlot(slot);
  });
});

const show = () => {
  render(
    <StrictMode>
      <ApplicationShell>
        <ControllersPage />
      </ApplicationShell>
    </StrictMode>,
  );
  fireEvent.click(screen.getByText('Advanced'));
};
const player = (slot: number) => within(screen.getByRole('region', { name: `Player ${slot}` }));
const status = (name: string) => screen.getByRole('status', { name });
const lamp = (slot: number, name: string) =>
  screen.getByRole('region', { name: `Player ${slot}` }).querySelector(`[data-lamp="${name}"]`);
const value = (slot: number, label: string) =>
  player(slot).getByText(label, { selector: 'dt' }).nextElementSibling;

function plug(index: number, options = {}): FakeGamepad {
  const fake = createFakeGamepad(index, options);
  act(() => {
    browser.plug(fake);
  });
  return fake;
}
function frame() {
  act(() => {
    browser.frame();
  });
}
function join(index: number): FakeGamepad {
  const fake = plug(index);
  fake.held.FACE_BOTTOM = 1;
  frame();
  fake.held = {};
  frame();
  return fake;
}

describe('ControllersPage', () => {
  it('describes the environment and explains how controllers are discovered', () => {
    show();
    frame();
    expect(status('Secure context')).toHaveTextContent('yes');
    expect(status('Gamepad API')).toHaveTextContent('available');
    expect(status('Connected controllers')).toHaveTextContent('0 / 4');
    expect(status('Reading input')).toHaveTextContent('yes');
    expect(screen.getByText(/only after one of its buttons is pressed/)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('warns about an insecure origin', () => {
    vi.stubGlobal('isSecureContext', false);
    show();
    expect(status('Secure context')).toHaveTextContent('no');
    expect(screen.getByRole('alert')).toHaveTextContent('Tailscale Serve');
  });

  it('explains a missing Gamepad API', () => {
    Object.assign(navigator, { getGamepads: undefined });
    show();
    expect(status('Gamepad API')).toHaveTextContent('unsupported');
    expect(screen.getByRole('alert')).toHaveTextContent('Keyboard and mouse still work');
  });

  it('runs a single polling loop in Strict Mode', () => {
    show();
    expect(browser.frames.size).toBe(1);
  });

  it('shows four controllers operating independently', () => {
    show();
    const [first, , , fourth] = [join(0), join(1), join(2), join(3)];
    for (const slot of LOCAL_PLAYER_SLOTS) {
      expect(status(`Player ${slot} status`)).toHaveTextContent('Connected');
    }
    first.held.FACE_RIGHT = 1;
    fourth.axes = [0, 0, 1, 0];
    frame();
    expect(lamp(1, 'CANCEL')).toHaveAttribute('data-active', 'true');
    expect(lamp(1, 'FACE_RIGHT')).toHaveAttribute('data-active', 'true');
    expect(lamp(4, 'CANCEL')).toHaveAttribute('data-active', 'false');
    expect(value(4, 'Right stick')).toHaveTextContent('1.00, 0.00');
    expect(value(1, 'Right stick')).toHaveTextContent('0.00, 0.00');
    expect(screen.getByText(/Player 1 · CANCEL · pressed/)).toBeInTheDocument();
  });

  it('moves the drawn sticks and fills the triggers', () => {
    show();
    const fake = join(0);
    fake.axes = [0, -1, 0, 0];
    fake.held.RIGHT_TRIGGER = 0.5;
    frame();
    const card = screen.getByRole('region', { name: 'Player 1' });
    expect(card.querySelector('[data-knob="left"]')).toHaveAttribute(
      'transform',
      'translate(0 -20)',
    );
    expect(card.querySelector('[data-fill="RIGHT_TRIGGER"]')).toHaveAttribute(
      'transform',
      'scale(1 0.5)',
    );
    expect(value(1, 'RT')).toHaveTextContent('0.50');
    expect(value(1, 'Active action')).toHaveTextContent('NAVIGATE_UP');
  });

  it('shows what each control does, with the labels of the device', () => {
    show();
    plug(0, { id: 'DualSense (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)' });
    const id = inputSystem.store.getState().devices[1]?.id ?? '';
    fireEvent.change(player(1).getByRole('combobox'), { target: { value: id } });
    fireEvent.change(player(2).getByRole('combobox'), { target: { value: 'keyboard-mouse' } });
    expect(lamp(1, 'CONFIRM')).toHaveTextContent('✕');
    expect(player(1).getByRole('img', { name: 'PlayStation controller' })).toBeInTheDocument();
    expect(lamp(2, 'CONFIRM')).toHaveTextContent('Enter');
    expect(lamp(3, 'CONFIRM')).toHaveTextContent('A');

    frame();
    fireEvent.keyDown(document.body, { code: 'KeyW' });
    frame();
    expect(lamp(2, 'KeyW')).toHaveAttribute('data-active', 'true');
  });

  it('assigns, reassigns and unassigns from the page', () => {
    show();
    const select = (slot: number) => player(slot).getByRole('combobox');
    fireEvent.change(select(2), { target: { value: 'keyboard-mouse' } });
    expect(status('Player 2 status')).toHaveTextContent('Connected');
    fireEvent.change(select(3), { target: { value: 'keyboard-mouse' } });
    expect(status('Player 2 status')).toHaveTextContent('Press A / ✕ to join');
    fireEvent.click(player(3).getByRole('button', { name: 'Unassign' }));
    expect(status('Player 3 status')).toHaveTextContent('Press A / ✕ to join');
  });

  it('gives the next controller to the slot that waits for it', () => {
    show();
    fireEvent.click(player(4).getByRole('button', { name: 'Wait for device' }));
    expect(status('Player 4 status')).toHaveTextContent('Waiting');
    join(0);
    expect(status('Player 4 status')).toHaveTextContent('Connected');
  });

  it('lets the keyboard join a waiting slot right after the click', () => {
    show();
    frame();
    const button = player(2).getByRole('button', { name: 'Wait for device' });
    button.focus();
    fireEvent.click(button);
    fireEvent.keyDown(document.activeElement ?? document.body, { code: 'Enter' });
    frame();
    expect(status('Player 2 status')).toHaveTextContent('Connected');
  });

  it('keeps the slot of a disconnected controller', () => {
    show();
    const fake = join(0);
    act(() => {
      browser.unplug(fake);
    });
    expect(status('Player 1 status')).toHaveTextContent('Disconnected, slot reserved');
    expect(player(1).getByText(/Xbox 360 Controller/)).toBeInTheDocument();
  });

  it('flags a non-standard controller and still shows its raw input', () => {
    show();
    const fake = plug(0, { mapping: '', id: 'Old Pad' });
    const id = inputSystem.store.getState().devices[1]?.id ?? '';
    fireEvent.change(player(1).getByRole('combobox'), { target: { value: id } });
    expect(player(1).getByRole('alert')).toHaveTextContent('does not know this controller');
    fake.held.FACE_BOTTOM = 1;
    frame();
    expect(lamp(1, 'CONFIRM')).toHaveAttribute('data-active', 'false');
    expect(screen.getByRole('group', { name: `Raw input of ${id}` })).toHaveTextContent('0: 1.00');
  });

  it('tests vibration only where supported', async () => {
    show();
    const fake = join(0);
    const button = (slot: number) => player(slot).getByRole('button', { name: 'Test vibration' });
    expect(button(2)).toBeDisabled();
    fireEvent.click(button(1));
    expect(await player(1).findByText('Sent')).toBeInTheDocument();
    expect(fake.playEffect).toHaveBeenCalledOnce();
  });
});
