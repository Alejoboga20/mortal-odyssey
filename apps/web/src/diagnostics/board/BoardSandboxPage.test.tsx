import { act, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApplicationShell } from '../../app/shell/ApplicationShell.tsx';
import { createBoardModel } from '../../features/board-rendering/index.ts';
import { inputSystem, LOCAL_PLAYER_SLOTS } from '../../input/index.ts';
import { createFakeGamepad, installFakeInput, type FakeGamepad } from '../../test/fake-gamepad.ts';
import BoardSandboxPage from './BoardSandboxPage.tsx';
import { useBoardSandboxStore } from './board-sandbox-store.ts';
import { sandboxCamera } from './sandbox-board.ts';

const initialState = useBoardSandboxStore.getInitialState();
let input: ReturnType<typeof installFakeInput>;
let now = 0;

beforeEach(() => {
  input = installFakeInput();
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  useBoardSandboxStore.setState(initialState, true);
  sandboxCamera.setViewport(1000, 800);
  sandboxCamera.setBounds(createBoardModel(initialState.fixture.board).bounds);
  sandboxCamera.reset();
  sandboxCamera.advance(10);
});
afterEach(() => {
  for (const slot of LOCAL_PLAYER_SLOTS) inputSystem.unassignSlot(slot);
});

const show = () =>
  render(
    <StrictMode>
      <ApplicationShell>
        <BoardSandboxPage />
      </ApplicationShell>
    </StrictMode>,
  );
const status = (name: string) => screen.getByRole('status', { name });
const frame = (elapsedMs = 16) => {
  now += elapsedMs;
  act(() => {
    input.frame(elapsedMs);
  });
};

function plug(index: number): FakeGamepad {
  const fake = createFakeGamepad(index);
  act(() => {
    input.plug(fake);
  });
  return fake;
}
/** Presses and releases, each for one update. */
function press(fake: FakeGamepad, held: FakeGamepad['held']) {
  fake.held = held;
  frame();
  fake.held = {};
  frame();
}
function join(index: number): FakeGamepad {
  const fake = plug(index);
  press(fake, { FACE_BOTTOM: 1 });
  return fake;
}

describe('control', () => {
  it('lets a controller join without doing anything else, then move and select', () => {
    show();
    expect(status('Active device')).toHaveTextContent('none');
    const pad = join(0);
    expect(status('Active device')).toHaveTextContent('Xbox');
    expect(status('Coordinates')).toHaveTextContent('none');

    press(pad, { DPAD_RIGHT: 1 });
    expect(status('Cursor')).toHaveTextContent('q 0, r 0');
    press(pad, { DPAD_RIGHT: 1 });
    press(pad, { DPAD_UP: 1 });
    expect(status('Cursor')).toHaveTextContent('q 2, r -1');
    press(pad, { FACE_BOTTOM: 1 });
    expect(status('Coordinates')).toHaveTextContent('q 2, r -1');
    expect(status('Terrain')).toHaveTextContent('forest');
    press(pad, { FACE_RIGHT: 1 });
    expect(status('Coordinates')).toHaveTextContent('none');
    expect(status('Cursor')).toHaveTextContent('q 2, r -1');
  });

  it('points at six neighbours with the stick', () => {
    show();
    const pad = join(0);
    press(pad, { DPAD_UP: 1 });
    pad.axes = [0.75, -0.75, 0, 0];
    frame();
    expect(status('Cursor')).toHaveTextContent('q 1, r -1');
    pad.axes = [0, 0, 0, 0];
    frame();
    pad.axes = [-0.75, -0.75, 0, 0];
    frame();
    expect(status('Cursor')).toHaveTextContent('q 1, r -2');
  });

  it('repeats a diagonal at the pace of one direction', () => {
    show();
    const pad = join(0);
    press(pad, { DPAD_DOWN: 1 });
    const moveCursor = vi.fn();
    useBoardSandboxStore.setState({ moveCursor });
    pad.held = { DPAD_DOWN: 1 };
    frame();
    // The second direction starts later, so its repeats fall between those of the first.
    pad.held = { DPAD_DOWN: 1, DPAD_RIGHT: 1 };
    frame(60);
    expect(moveCursor).toHaveBeenCalledTimes(2);
    for (let elapsed = 60; elapsed < 600; elapsed += 20) frame(20);
    expect(moveCursor).toHaveBeenCalledTimes(4);
  });

  it('listens to the active slot only, and keeps assignments when it changes', () => {
    show();
    const first = join(0);
    const second = join(1);
    const { assignments } = inputSystem.store.getState();

    press(second, { DPAD_RIGHT: 1, RIGHT_BUMPER: 1 });
    expect(status('Cursor')).toHaveTextContent('none');
    expect(sandboxCamera.pose.azimuth).toBe(0);

    fireEvent.change(screen.getByRole('combobox', { name: 'Board controlled by' }), {
      target: { value: '2' },
    });
    expect(status('Active input slot')).toHaveTextContent('Player 2');
    expect(inputSystem.store.getState().assignments).toBe(assignments);
    press(first, { DPAD_RIGHT: 1 });
    expect(status('Cursor')).toHaveTextContent('none');
    press(second, { DPAD_RIGHT: 1 });
    expect(status('Cursor')).toHaveTextContent('q 0, r 0');
  });

  it('moves the camera with actions of the player', () => {
    show();
    const pad = join(0);
    frame(50);
    const { target } = sandboxCamera.pose;

    pad.axes = [0, 0, 1, 0];
    frame(50);
    expect(sandboxCamera.pose.target.x).toBeGreaterThan(target.x);
    pad.axes = [0, 0, 0, 0];
    pad.held = { RIGHT_TRIGGER: 1 };
    frame(50);
    pad.held = { RIGHT_BUMPER: 1 };
    frame(50);
    sandboxCamera.advance(10);
    expect(sandboxCamera.pose.zoom).toBeGreaterThan(1);
    expect(sandboxCamera.pose.azimuth).toBeCloseTo(Math.PI / 3);
    pad.held = { START: 1 };
    frame(50);
    sandboxCamera.advance(10);
    expect(sandboxCamera.pose).toMatchObject({ zoom: 1, azimuth: 0, target });

    // Directions move the camera instead of the cursor.
    fireEvent.change(screen.getByRole('combobox', { name: 'Directions move' }), {
      target: { value: 'camera' },
    });
    pad.held = { DPAD_LEFT: 1 };
    frame(50);
    expect(sandboxCamera.pose.target.x).toBeLessThan(target.x);
    expect(status('Cursor')).toHaveTextContent('none');
  });

  it('focuses the selected tile', () => {
    show();
    const pad = join(0);
    act(() => {
      useBoardSandboxStore.getState().select({ q: 2, r: 0 });
    });
    press(pad, { SELECT: 1 });
    sandboxCamera.advance(10);
    expect(sandboxCamera.pose.target.x).toBeCloseTo(2 * Math.sqrt(3));
  });

  it('stops listening and joining when the page is left', () => {
    const onUpdate = vi.spyOn(inputSystem, 'onUpdate');
    const { rerender } = render(
      <ApplicationShell>
        <BoardSandboxPage />
      </ApplicationShell>,
    );
    const pad = join(0);
    expect(onUpdate).toHaveBeenCalledOnce();
    const { assignments } = inputSystem.store.getState();
    rerender(<ApplicationShell>gone</ApplicationShell>);
    press(pad, { DPAD_RIGHT: 1 });
    expect(useBoardSandboxStore.getState().cursor).toBeNull();
    expect(inputSystem.store.getState()).toMatchObject({ isJoiningEnabled: false, assignments });
  });
});

describe('panels', () => {
  it('inspects the selected tile, including its exploration', () => {
    show();
    act(() => {
      useBoardSandboxStore.getState().select({ q: 3, r: -4 });
    });
    expect(status('Terrain')).toHaveTextContent('forest');
    expect(status('Elevation')).toHaveTextContent('1');
    expect(status('Movement cost')).toHaveTextContent('2');
    expect(status('Exploration status')).toHaveTextContent('visible');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Exploration' }));
    expect(status('Exploration status')).toHaveTextContent('unknown');
  });

  it('forgets coordinates of the previous board', () => {
    show();
    act(() => {
      useBoardSandboxStore.getState().select({ q: 0, r: 0 });
      useBoardSandboxStore.getState().hover({ q: 1, r: 0 });
    });
    fireEvent.change(screen.getByRole('combobox', { name: 'Fixture' }), {
      target: { value: 'terraces' },
    });
    for (const name of ['Coordinates', 'Cursor', 'Hovered']) {
      expect(status(name)).toHaveTextContent('none');
    }
  });

  it('switches overlays, and hides the panels', () => {
    show();
    for (const name of ['Path', 'Coordinate labels', 'Terrain decorations']) {
      fireEvent.click(screen.getByRole('checkbox', { name }));
    }
    fireEvent.click(screen.getByRole('button', { name: 'Hide panels' }));
    expect(useBoardSandboxStore.getState().view).toEqual({
      ...initialState.view,
      path: false,
      coordinates: true,
      decorations: false,
      arePanelsOpen: false,
    });
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
  });

  it('claims no measurements while nothing is rendered', () => {
    show();
    for (const name of ['Draw calls', 'Triangles', 'Frames per second', 'Zoom']) {
      expect(status(name)).toHaveTextContent('none');
    }
  });
});

describe('store', () => {
  it('does not change for movements within a tile', () => {
    const { hover } = useBoardSandboxStore.getState();
    hover({ q: 1, r: 1 });
    const state = useBoardSandboxStore.getState();
    hover({ q: 1, r: 1 });
    expect(useBoardSandboxStore.getState()).toBe(state);
  });

  it('continues with the cursor from a selected tile, and deselects', () => {
    const { select } = useBoardSandboxStore.getState();
    select({ q: 1, r: 1 });
    select(null);
    expect(useBoardSandboxStore.getState()).toMatchObject({
      selected: null,
      cursor: { q: 1, r: 1 },
    });
  });
});
