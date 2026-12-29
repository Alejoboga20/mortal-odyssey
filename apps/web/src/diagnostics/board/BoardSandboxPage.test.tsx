import { activeTurn, changeBudgets, getPartyCharacter } from '@mortal-odyssey/game-core';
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
import { BOARD_FIXTURES, CROSSING, DEFAULT_FIXTURE } from './fixtures.ts';
import { CHARACTER_IDS } from './party.ts';
import { positionOf, projectBoard, sandboxCamera, selectWithMouse } from './sandbox-board.ts';

const initialState = useBoardSandboxStore.getInitialState();
let input: ReturnType<typeof installFakeInput>;
let now = 0;
const store = () => useBoardSandboxStore.getState();
const mixed = BOARD_FIXTURES.find(({ id }) => id === 'mixed') ?? DEFAULT_FIXTURE;

beforeEach(() => {
  input = installFakeInput();
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  useBoardSandboxStore.setState(initialState, true);
  sandboxCamera.setViewport(1000, 800);
  // These tests of the controls and panels know this board.
  store().chooseFixture(mixed);
  sandboxCamera.setBounds(projectBoard(store().game.session, true).bounds);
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
/** Begins the round and the first turn, and gives it exactly as many movement points as wanted. */
const startTurn = (points = 5) => {
  act(() => {
    store().advanceTurn();
    store().advanceTurn();
    const { game } = store();
    const { turns } = game.session;
    if (turns.context !== 'exploration') throw new Error('Suspended');
    const rolled = activeTurn(turns)?.budgets.movement.remaining ?? 0;
    const changed = changeBudgets(turns, 'character-1', {
      cost: { movement: rolled },
      grant: { movement: points },
      reason: 'test',
    });
    if (!changed.ok) throw new Error(changed.reason);
    useBoardSandboxStore.setState({
      game: { ...game, session: { ...game.session, turns: changed.state } },
    });
  });
};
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
    startTurn();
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

    fireEvent.click(screen.getByRole('button', { name: 'Physician' }));
    expect(status('Active input slot')).toHaveTextContent('Player 2');
    expect(status('Active character')).toHaveTextContent('Physician, controlled by Player 2');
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
  const position = () => positionOf(store().game.session, store().activeCharacter);

  it('needs two confirmations by the device, and more do nothing', () => {
    show();
    startTurn(5);
    const pad = join(0);
    // Appears on the character, then two tiles to the east.
    for (let step = 0; step < 3; step += 1) press(pad, { DPAD_RIGHT: 1 });
    press(pad, { FACE_BOTTOM: 1 });
    expect(status('Path cost')).toHaveTextContent('2');
    expect(status('Path length')).toHaveTextContent('2');
    expect(status('Movement')).toHaveTextContent('within the points');
    expect(position()).toEqual({ q: 0, r: 0 });

    press(pad, { FACE_BOTTOM: 1 });
    expect(position()).toEqual({ q: 2, r: 0 });
    expect(status('Movement points')).toHaveTextContent('3');
    const { game } = store();
    press(pad, { FACE_BOTTOM: 1 });
    press(pad, { FACE_BOTTOM: 1 });
    expect(store().game).toBe(game);
  });

  it('confirms with the button once, and refuses what the points do not allow', () => {
    show();
    const confirm = screen.getByRole('button', { name: 'Confirm movement' });
    act(() => {
      store().select({ q: 2, r: 0 });
    });
    expect(status('Movement')).toHaveTextContent('not enough movement points');
    expect(confirm).toBeDisabled();
    startTurn(1);
    act(() => {
      store().select({ q: 2, r: 0 });
    });
    expect(confirm).toBeDisabled();
    act(() => {
      store().confirmMove();
    });
    expect(screen.getByRole('alert')).toHaveTextContent('1 movement and 0 action missing');
    expect(position()).toEqual({ q: 0, r: 0 });
    act(() => {
      store().select({ q: 1, r: 0 });
    });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    expect(position()).toEqual({ q: 1, r: 0 });
    expect(status('Movement points')).toHaveTextContent('0');
    expect(status('Tiles within reach')).toHaveTextContent('0');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('ignores the players who do not own the active character', () => {
    show();
    const first = join(0);
    const second = join(1);
    choose('Human players', '2');
    startTurn();
    act(() => {
      store().select({ q: 0, r: -2 });
    });
    const { game } = store();
    press(second, { FACE_BOTTOM: 1 });
    press(second, { FACE_RIGHT: 1 });
    press(second, { SELECT: 1 });
    expect(store()).toMatchObject({ activeCharacter: 'character-1', selected: { q: 0, r: -2 } });
    expect(store().game).toBe(game);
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
    fireEvent.click(screen.getByRole('button', { name: 'Physician' }));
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
    expect(store().game.session.board).toBe(DEFAULT_FIXTURE.board);
  });
});

describe('turns', () => {
  const click = (name: string) => {
    fireEvent.click(screen.getByRole('button', { name }));
  };

  it('passes from character to character with one button, and to the device of their player', () => {
    show();
    const first = join(0);
    const second = join(1);
    choose('Human players', '2');
    click('Begin round');
    expect(status('Turn of')).toHaveTextContent('Engineer');
    press(second, { FACE_BOTTOM: 1 });
    expect(screen.getByRole('button', { name: 'Start turn' })).toBeInTheDocument();
    press(first, { FACE_BOTTOM: 1 });
    expect(status('Points')).toHaveTextContent(/^[1-6] movement, 2 action$/);

    // Cancelling offers the end of the turn, and nothing else happens until it is confirmed.
    press(first, { FACE_RIGHT: 1 });
    expect(screen.getByText(/Confirm again to end the turn/)).toBeInTheDocument();
    press(first, { FACE_RIGHT: 1 });
    expect(screen.queryByText(/Confirm again to end the turn/)).not.toBeInTheDocument();
    press(first, { FACE_RIGHT: 1 });
    press(first, { FACE_BOTTOM: 1 });
    expect(status('Turn of')).toHaveTextContent('Physician');
    expect(status('Active character')).toHaveTextContent('Physician, controlled by Player 2');
    press(first, { FACE_BOTTOM: 1 });
    expect(screen.getByRole('button', { name: 'Start turn' })).toBeInTheDocument();
    press(second, { FACE_BOTTOM: 1 });
    expect(status('Points')).toBeInTheDocument();
  });

  it('completes a round, and lets others be looked at without giving them the turn', () => {
    show();
    click('Begin round');
    for (let turn = 0; turn < 4; turn += 1) {
      click('Start turn');
      click('End turn');
    }
    expect(status('Completed rounds (world clock)')).toHaveTextContent('1');
    click('Begin round');
    expect(status('Round')).toHaveTextContent('2');
    click('Soldier');
    expect(screen.getByRole('button', { name: 'Start turn' })).toBeDisabled();
    expect(status('Turn of')).toHaveTextContent('Engineer');
    expect(status('Profession')).toHaveTextContent('Soldier');
  });
});

describe('items', () => {
  const click = (name: string) => {
    fireEvent.click(screen.getByRole('button', { name }));
  };
  const list = (name: string) => screen.getByRole('list', { name });

  it('collects, stores and withdraws at the settlement, and gives on one tile', () => {
    show();
    choose('Fixture', 'integration');
    startTurn(6);
    const go = (q: number, r: number) => {
      act(() => {
        store().select({ q, r });
        store().confirmMove();
      });
    };
    expect(screen.getByRole('button', { name: 'Give Wood' })).toBeDisabled();
    go(-1, -1);
    click('Collect what fits');
    expect(status('Carried resources')).toHaveTextContent('Wood 20/20');
    expect(status('On this tile')).toHaveTextContent('11 Wood');
    expect(screen.getByRole('button', { name: 'Deposit all resources' })).toBeDisabled();

    go(-1, 0);
    expect(status('Access')).toHaveTextContent('yes');
    choose('Amount', '5');
    click('Give Wood');
    click('Give 5 Drachmas');
    expect(status('Drachmas')).toHaveTextContent('5');
    click('Deposit all resources');
    expect(list('Stored items')).toHaveTextContent('15 Wood');
    click('Withdraw Wood');
    expect(list('Stored items')).toHaveTextContent('10 Wood');
    expect(status('Carried resources')).toHaveTextContent('Wood 5/20');

    click('Equip Diagnostic toolkit');
    expect(list('Equipment')).toHaveTextContent('secondary: Diagnostic toolkit');
    expect(status('Modifiers')).toHaveTextContent('equipment: engineering +2');
    click('Unequip Diagnostic toolkit');
    expect(status('Modifiers')).toHaveTextContent('none');

    click('Physician');
    expect(status('Drachmas')).toHaveTextContent('15');
    click('Deposit Wood');
    expect(screen.getByRole('alert')).toHaveTextContent('Refused: not current participant');
  });
});

describe('interactions and the session', () => {
  const click = (name: string | RegExp) => {
    fireEvent.click(screen.getByRole('button', { name }));
  };

  it('rolls a check, explains it, and replays, saves and loads the same game', () => {
    show();
    choose('Fixture', 'integration');
    expect(screen.getByRole('list', { name: 'Chances of Damaged bridge' })).toHaveTextContent('%');
    // Without the points that the test gives, because a replay would not have them.
    click('Begin round');
    click('Start turn');
    expect(screen.getByRole('button', { name: /^Try: Damaged bridge/ })).toBeDisabled();
    act(() => {
      store().select({ q: 0, r: 1 });
      store().confirmMove();
    });
    // The confirming control does it too, on the own tile.
    act(() => {
      store().select({ q: 0, r: 1 });
      store().confirm();
    });
    expect(status('Last natural roll')).toHaveTextContent(/^\d+$/);
    expect(status('Last modifiers')).toHaveTextContent('attribute +2, skill +4');
    expect(status('Last total')).toHaveTextContent('against 14');
    expect(status('Action points')).toHaveTextContent('1');

    click('Replay the commands and compare');
    expect(status('Replay')).toHaveTextContent('identical after 4 commands');
    click('Save as text');
    const { game } = store();
    click('Reset board');
    expect(status('Revision')).toHaveTextContent('0');
    click('Load the text');
    expect(store().game).toEqual(game);
    fireEvent.change(screen.getByRole('textbox', { name: 'Saved session' }), {
      target: { value: '{}' },
    });
    click('Load the text');
    expect(screen.getByRole('alert')).toHaveTextContent('not a saved game');
    expect(store().game).toEqual(game);
  });

  it('starts another game with another party and seed', () => {
    show();
    choose('Profession of character 1', 'navigator');
    fireEvent.change(screen.getByRole('textbox', { name: 'Seed of the next game' }), {
      target: { value: 'another' },
    });
    click('Start a new game');
    expect(status('Session seed')).toHaveTextContent('another');
    expect(status('Active character')).toHaveTextContent('Navigator');
    expect(getPartyCharacter(store().game.session.party, 'character-1').professionId).toBe(
      'navigator',
    );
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
    startTurn();
    act(() => {
      store().select({ q: 0, r: -2 });
      store().confirmMove();
    });
    const { party, positions, turns } = store().game.session;
    choose('Human players', '2');
    choose('Engineer is controlled by', '2');
    expect(store().game.session.ownership.owners).toEqual({
      'character-1': 'player-2',
      'character-2': 'player-2',
      'character-3': 'player-1',
      'character-4': 'player-2',
    });
    expect(status('Active input slot')).toHaveTextContent('Player 2');
    fireEvent.click(screen.getByRole('button', { name: 'Distribute characters automatically' }));
    expect(store().game.session.ownership.owners['character-1']).toBe('player-1');
    expect(store().game.session).toMatchObject({ party, positions, turns });
  });

  it('keeps four characters when a controller disconnects', () => {
    show();
    const pad = join(0);
    const { game } = store();
    act(() => {
      input.unplug(pad);
    });
    expect(status('Player 1 input')).toHaveTextContent('(disconnected)');
    expect(store().game).toBe(game);
    expect(Object.keys(game.session.positions)).toEqual([...CHARACTER_IDS]);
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

  it('has no effect on the session', () => {
    show();
    const { game } = store();
    click('Roll 1d6');
    expect(store().game).toBe(game);
  });
});

it('keeps everything across full screen, graphics settings and leaving the page', async () => {
  const display = installFakeDisplay();
  const { unmount } = show();
  join(0);
  choose('Human players', '2');
  startTurn();
  act(() => {
    store().select({ q: 0, r: -2 });
    store().confirmMove();
    store().roll();
  });
  const { game, dice, activeCharacter } = store();
  const { assignments } = inputSystem.store.getState();
  const expectSame = () => {
    expect(store().game).toBe(game);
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
