import { act, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApplicationShell } from '../../app/shell/ApplicationShell.tsx';
import { useDisplayPreferences } from '../../display/index.ts';
import { inputSystem, LOCAL_PLAYER_SLOTS } from '../../input/index.ts';
import { installFakeDisplay } from '../../test/fake-display.ts';
import { createFakeGamepad, installFakeInput, type FakeGamepad } from '../../test/fake-gamepad.ts';
import BoardSandboxPage from './BoardSandboxPage.tsx';
import { useBoardSandboxStore } from './board-sandbox-store.ts';
import { BOARD_FIXTURES, CROSSING } from './fixtures.ts';
import { CHARACTER_IDS } from './party.ts';
import { projectBoard, sandboxCamera, selectWithMouse } from './sandbox-board.ts';

const initialState = useBoardSandboxStore.getInitialState();
let input: ReturnType<typeof installFakeInput>;
let now = 0;
const store = () => useBoardSandboxStore.getState();
const mixed = BOARD_FIXTURES.find(({ id }) => id === 'mixed') ?? initialState.fixture;

beforeEach(() => {
  input = installFakeInput();
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  useBoardSandboxStore.setState(initialState, true);
  sandboxCamera.setViewport(1000, 800);
  // These tests of the controls and panels know this board.
  store().chooseFixture(mixed);
  sandboxCamera.setBounds(projectBoard(store().simulation, true).bounds);
  sandboxCamera.reset();
  sandboxCamera.advance(10);
});
afterEach(() => {
  for (const slot of LOCAL_PLAYER_SLOTS) inputSystem.unassignSlot(slot);
  useDisplayPreferences.getState().reset();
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
const choose = (name: string, value: string) => {
  fireEvent.change(screen.getByRole('combobox', { name }), { target: { value } });
};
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

  it('listens to the owner of the active character only, and keeps devices when it changes', () => {
    show();
    const first = join(0);
    const second = join(1);
    choose('Human players', '2');
    const { assignments } = inputSystem.store.getState();

    press(second, { DPAD_RIGHT: 1, RIGHT_BUMPER: 1 });
    expect(status('Cursor')).toHaveTextContent('none');
    expect(sandboxCamera.pose.azimuth).toBe(0);

    fireEvent.click(screen.getByRole('button', { name: 'Character 2' }));
    expect(status('Active input slot')).toHaveTextContent('Player 2');
    expect(status('Active character')).toHaveTextContent('Character 2, controlled by Player 2');
    expect(inputSystem.store.getState().assignments).toBe(assignments);
    press(first, { DPAD_RIGHT: 1 });
    expect(status('Cursor')).toHaveTextContent('none');
    press(second, { DPAD_RIGHT: 1 });
    expect(status('Cursor')).not.toHaveTextContent('none');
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
    act(() => {
      store().select({ q: 2, r: 0 });
    });
    fireEvent.click(screen.getByRole('button', { name: 'Focus selected tile' }));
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
  it('describes unknown tiles only in the debug view', () => {
    show();
    act(() => {
      store().select({ q: 3, r: -4 });
    });
    for (const name of ['Terrain', 'Elevation', 'Movement cost', 'Exploration status']) {
      expect(status(name)).toHaveTextContent('unknown');
    }
    expect(status('Movement')).toHaveTextContent('not discovered yet');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Whole board, without fog (debug)' }));
    expect(status('Terrain')).toHaveTextContent('forest');
    expect(status('Elevation')).toHaveTextContent('1');
    expect(status('Movement cost')).toHaveTextContent('2');
    // The view changes, not what the party knows.
    expect(status('Exploration status')).toHaveTextContent('unknown');
    expect(status('Movement')).toHaveTextContent('not discovered yet');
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

describe('movement', () => {
  const position = () => store().simulation.characters[store().activeCharacter].position;

  it('needs two confirmations by the device, and a third one does nothing', () => {
    show();
    const pad = join(0);
    // Appears on the character, then two tiles to the east.
    for (let step = 0; step < 3; step += 1) press(pad, { DPAD_RIGHT: 1 });
    press(pad, { FACE_BOTTOM: 1 });
    expect(status('Path cost')).toHaveTextContent('2');
    expect(status('Path length')).toHaveTextContent('2');
    expect(status('Movement')).toHaveTextContent('within the budget');
    expect(position()).toEqual({ q: 0, r: 0 });

    press(pad, { FACE_BOTTOM: 1 });
    expect(position()).toEqual({ q: 2, r: 0 });
    expect(status('Remaining budget')).toHaveTextContent('3');
    const { simulation } = store();
    press(pad, { FACE_BOTTOM: 1 });
    press(pad, { FACE_BOTTOM: 1 });
    expect(store().simulation).toBe(simulation);
  });

  it('confirms with the button once, and refuses what the budget does not allow', () => {
    show();
    const confirm = screen.getByRole('button', { name: 'Confirm movement' });
    expect(confirm).toBeDisabled();
    act(() => {
      store().select({ q: 2, r: 0 });
    });
    choose('Movement budget', '1');
    expect(status('Movement')).toHaveTextContent('exceeds the budget');
    expect(confirm).toBeDisabled();
    choose('Movement budget', '2');
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    expect(position()).toEqual({ q: 2, r: 0 });
    expect(status('Remaining budget')).toHaveTextContent('0');
    expect(status('Tiles within budget')).toHaveTextContent('0');
    fireEvent.click(screen.getByRole('button', { name: 'Reset budget' }));
    expect(status('Remaining budget')).toHaveTextContent('2');
  });

  it('ignores the players who do not own the active character', () => {
    show();
    const first = join(0);
    const second = join(1);
    choose('Human players', '2');
    act(() => {
      store().select({ q: 0, r: -2 });
    });
    const { simulation } = store();
    press(second, { FACE_BOTTOM: 1 });
    press(second, { FACE_RIGHT: 1 });
    press(second, { SELECT: 1 });
    expect(store()).toMatchObject({ activeCharacter: 'character-1', selected: { q: 0, r: -2 } });
    expect(store().simulation).toBe(simulation);
    press(first, { FACE_BOTTOM: 1 });
    expect(position()).toEqual({ q: 0, r: -2 });
  });

  it('ignores clicks on the board by a player who does not own the active character', () => {
    show();
    selectWithMouse({ q: 1, r: -1 });
    expect(store().selected).toEqual({ q: 1, r: -1 });
    act(() => {
      inputSystem.assignDevice(2, 'keyboard-mouse');
    });
    choose('Human players', '2');
    act(() => {
      selectWithMouse({ q: 1, r: -1 });
    });
    expect(store().selected).toBeNull();
    expect(screen.getByText(/The mouse belongs to Player 2/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Character 2' }));
    act(() => {
      selectWithMouse({ q: 1, r: -1 });
    });
    expect(store().selected).toEqual({ q: 1, r: -1 });
  });

  it('follows changes of the board', () => {
    show();
    choose('Fixture', 'integration');
    act(() => {
      store().select(CROSSING);
    });
    expect(status('Movement')).toHaveTextContent('no known way there');
    fireEvent.click(screen.getByRole('button', { name: 'Open this tile' }));
    expect(status('Path cost')).toHaveTextContent('1');
    choose('Cost to enter', '4');
    expect(status('Path cost')).toHaveTextContent('4');
    fireEvent.click(screen.getByRole('button', { name: 'Block this tile' }));
    expect(status('Movement')).toHaveTextContent('no known way there');
    fireEvent.click(screen.getByRole('button', { name: 'Reset board' }));
    expect(store().simulation.board).toBe(initialState.fixture.board);
  });
});

describe('party', () => {
  it('lets one player change between their characters', () => {
    show();
    const pad = join(0);
    choose('Human players', '3');
    press(pad, { SELECT: 1 });
    expect(store().activeCharacter).toBe('character-4');
    sandboxCamera.advance(10);
    expect(sandboxCamera.pose.target.z).toBeCloseTo(-1.5);
    press(pad, { SELECT: 1 });
    expect(store().activeCharacter).toBe('character-1');
  });

  it('changes owners by hand, and keeps the characters as they are', () => {
    show();
    act(() => {
      store().select({ q: 0, r: -2 });
      store().confirmMove();
    });
    const { characters } = store().simulation;
    choose('Human players', '2');
    choose('Character 1 is controlled by', '2');
    expect(store().party.owners).toEqual({
      'character-1': 2,
      'character-2': 2,
      'character-3': 1,
      'character-4': 2,
    });
    expect(status('Active input slot')).toHaveTextContent('Player 2');
    fireEvent.click(screen.getByRole('button', { name: 'Distribute characters automatically' }));
    expect(store().party.owners['character-1']).toBe(1);
    expect(store().simulation.characters).toBe(characters);
  });

  it('keeps four characters when a controller disconnects', () => {
    show();
    const pad = join(0);
    const { party, simulation } = store();
    act(() => {
      input.unplug(pad);
    });
    expect(status('Player 1 input')).toHaveTextContent('(disconnected)');
    expect(store()).toMatchObject({ party, simulation });
    expect(Object.keys(store().simulation.characters)).toEqual([...CHARACTER_IDS]);
  });
});

describe('dice', () => {
  const click = (name: string) => {
    fireEvent.click(screen.getByRole('button', { name }));
  };

  it('repeats the same rolls from the same seed', () => {
    show();
    choose('Dice', '3');
    choose('Sides', '20');
    choose('Modifier', '2');
    const rollTwice = () => {
      click('Roll 3d20+2');
      click('Roll 3d20+2');
      return screen.getByRole('list', { name: 'Roll history' }).textContent;
    };
    const first = rollTwice();
    const state = status('Generator state').textContent;
    click('Restart from the seed');
    expect(status('Total')).toHaveTextContent('none');
    expect(rollTwice()).toBe(first);
    expect(status('Generator state')).toHaveTextContent(state);

    fireEvent.change(screen.getByRole('textbox', { name: 'Seed' }), { target: { value: 'other' } });
    click('Restart from the seed');
    expect(rollTwice()).not.toBe(first);
  });

  it('explains a seed that the engine does not accept', () => {
    show();
    const { dice } = store();
    fireEvent.change(screen.getByRole('textbox', { name: 'Seed' }), { target: { value: '' } });
    click('Restart from the seed');
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(store().dice).toBe(dice);
  });

  it('makes a roll the movement budget, and recalculates what is reachable', () => {
    show();
    choose('Movement budget', '0');
    expect(status('Tiles within budget')).toHaveTextContent('0');
    click('Roll 1d6 as movement budget');
    const total = store().dice.history[0]?.result.total;
    expect(status('Remaining budget')).toHaveTextContent(String(total));
    expect(status('Tiles within budget')).not.toHaveTextContent(/^0$/);
    expect(screen.getByText(/, movement budget/)).toBeInTheDocument();
  });
});

it('keeps everything across full screen, graphics settings and leaving the page', async () => {
  const display = installFakeDisplay();
  const { unmount } = show();
  join(0);
  choose('Human players', '2');
  act(() => {
    store().select({ q: 0, r: -2 });
    store().confirmMove();
    store().roll();
  });
  const { simulation, party, dice, activeCharacter } = store();
  const { assignments } = inputSystem.store.getState();
  const expectSame = () => {
    expect(store().simulation).toBe(simulation);
    expect(store().party).toBe(party);
    expect(store().dice).toBe(dice);
    expect(store().activeCharacter).toBe(activeCharacter);
    expect(inputSystem.store.getState().assignments).toBe(assignments);
  };

  const button = screen.getByRole('button', { name: 'Toggle fullscreen' });
  fireEvent.click(button);
  await vi.waitFor(() => {
    expect(button).toHaveAttribute('aria-pressed', 'true');
  });
  expectSame();
  act(() => {
    display.leaveFullscreen();
    useDisplayPreferences.getState().update({ quality: 'low' });
  });
  expect(status('Graphics quality')).toHaveTextContent('low');
  expectSame();
  unmount();
  show();
  expectSame();
});
