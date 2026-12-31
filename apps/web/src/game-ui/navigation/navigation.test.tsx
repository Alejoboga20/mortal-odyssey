import { act, fireEvent, screen } from '@testing-library/react';
import { useState, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { onFeedback, type FeedbackCue } from '../../audio/feedback.ts';
import { inputSystem } from '../../input/index.ts';
import { focusedNames, renderGameUi } from '../../test/game-ui.ts';
import {
  ConfirmationDialog,
  FocusableButton,
  FocusRegion,
  FocusScope,
  GameScreen,
  Modal,
  navigation,
  OptionRow,
  Tabs,
  useCommand,
  type Press,
} from '../index.ts';

const onPress = vi.fn<(name: string, press: Press) => void>();
/** What was pressed, and by which player. */
const pressed = () => onPress.mock.calls.map(([name, { player }]) => `${name} ${player ?? '-'}`);

function Entry({ name, at, ...props }: { name: string; at?: string; [prop: string]: unknown }) {
  return (
    <div data-at={at}>
      <FocusableButton
        id={name}
        {...props}
        onPress={(press) => {
          onPress(name, press);
        }}
      >
        {name}
      </FocusableButton>
    </div>
  );
}
const entries = (...names: string[]) => names.map((name) => <Entry key={name} name={name} />);
const screenOf = (children: ReactNode) => <GameScreen id="test">{children}</GameScreen>;

const cues: FeedbackCue[] = [];
let stopCues: () => void;
beforeEach(() => {
  cues.length = 0;
  stopCues = onFeedback((cue) => cues.push(cue));
});
afterEach(() => {
  stopCues();
  onPress.mockReset();
  vi.restoreAllMocks();
});

describe('focus', () => {
  it('starts at the first element, or at the one asked for', async () => {
    const ui = await renderGameUi(screenOf(entries('a', 'b')));
    expect(focusedNames()).toEqual(['a']);
    expect(screen.getByRole('button', { name: 'a' })).toHaveFocus();
    await ui.update(
      <FocusScope key="other" initialFocus="d">
        {entries('c', 'd')}
      </FocusScope>,
    );
    expect(focusedNames()).toEqual(['d']);
  });

  it('moves with the directional pad, and stops at the end', async () => {
    const ui = await renderGameUi(screenOf(entries('a', 'b', 'c')));
    const pad = await ui.plug();
    await ui.press(pad, 'DPAD_DOWN');
    expect(focusedNames()).toEqual(['b']);
    await ui.press(pad, 'DPAD_DOWN', 'DPAD_DOWN');
    expect(focusedNames()).toEqual(['c']);
    await ui.press(pad, 'DPAD_UP');
    expect(focusedNames()).toEqual(['b']);
  });

  it('moves with the stick along the axis it leans to', async () => {
    const ui = await renderGameUi(
      screenOf([
        <Entry key="a" name="a" at="0 0" />,
        <Entry key="b" name="b" at="1 0" />,
        <Entry key="c" name="c" at="0 1" />,
      ]),
    );
    const pad = await ui.plug();
    pad.axes = [0.9, 0.75, 0, 0];
    await ui.frame();
    expect(focusedNames()).toEqual(['b']);
  });

  it('walks a grid', async () => {
    const cells = ['0 0', '1 0', '2 0', '0 1', '1 1', '2 1'];
    const ui = await renderGameUi(
      screenOf(cells.map((at) => <Entry key={at} name={at} at={at} />)),
    );
    const pad = await ui.plug();
    await ui.press(pad, 'DPAD_RIGHT', 'DPAD_DOWN');
    expect(focusedNames()).toEqual(['1 1']);
    await ui.press(pad, 'DPAD_LEFT', 'DPAD_LEFT', 'DPAD_UP');
    expect(focusedNames()).toEqual(['0 0']);
  });

  it('repeats while a direction is held, after a delay', async () => {
    const ui = await renderGameUi(screenOf(entries('a', 'b', 'c', 'd', 'e', 'f')));
    const pad = await ui.plug();
    pad.held = { DPAD_DOWN: 1 };
    await ui.frame();
    await ui.frame(50);
    expect(focusedNames()).toEqual(['b']);
    for (let step = 0; step < 80; step += 1) await ui.frame(16);
    expect(focusedNames()).toEqual(['f']);
  });

  it('skips disabled elements and stops at unavailable ones', async () => {
    const ui = await renderGameUi(
      screenOf([
        <Entry key="a" name="a" />,
        <Entry key="b" name="b" isDisabled />,
        <Entry key="c" name="c" unavailable="Needs a forge" />,
      ]),
    );
    const pad = await ui.plug();
    await ui.press(pad, 'DPAD_DOWN');
    const button = screen.getByRole('button', { name: /^c/ });
    expect(button).toHaveAttribute('data-focused');
    expect(button).toHaveAccessibleDescription('Needs a forge');
    await ui.press(pad, 'FACE_BOTTOM');
    fireEvent.click(button);
    expect(onPress).not.toHaveBeenCalled();
    expect(cues).toContain('invalid');
  });

  it('goes to the closest element when the focused one is removed or disabled', async () => {
    const ui = await renderGameUi(screenOf(entries('a', 'b', 'c', 'd')));
    const pad = await ui.plug();
    await ui.press(pad, 'DPAD_DOWN', 'DPAD_DOWN');
    expect(focusedNames()).toEqual(['c']);
    await ui.update(screenOf(entries('a', 'b')));
    expect(focusedNames()).toEqual(['b']);
    await ui.update(screenOf([<Entry key="a" name="a" />, <Entry key="b" name="b" isDisabled />]));
    expect(focusedNames()).toEqual(['a']);
    expect(screen.getByRole('button', { name: 'a' })).toHaveFocus();
  });

  it('stays on the same element when others come and move', async () => {
    const ui = await renderGameUi(screenOf(entries('a', 'b')));
    const pad = await ui.plug();
    await ui.press(pad, 'DPAD_DOWN');
    await ui.update(screenOf(entries('new', 'b', 'a')));
    expect(focusedNames()).toEqual(['b']);
  });

  it('finds its first element when a list was empty', async () => {
    const ui = await renderGameUi(screenOf([]));
    const pad = await ui.plug();
    await ui.press(pad, 'DPAD_DOWN', 'FACE_BOTTOM');
    await ui.update(screenOf(entries('late')));
    expect(focusedNames()).toEqual(['late']);
  });

  it('refuses two elements with the same id', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await expect(
      renderGameUi(screenOf([<Entry key="1" name="a" />, <Entry key="2" name="a" />])),
    ).rejects.toThrow('have the id "a"');
  });
});

describe('regions', () => {
  const regions = (
    <GameScreen id="test">
      <FocusRegion remembersFocus>
        <Entry name="left 1" at="0 0" />
        <Entry name="left 2" at="0 3" />
      </FocusRegion>
      <FocusRegion enterAt="right 2">
        <Entry name="right 1" at="1 0" />
        <Entry name="right 2" at="1 1" />
      </FocusRegion>
      <Entry name="between" at="0 1" neighbors={{ up: 'right 1' }} />
    </GameScreen>
  );

  it('stays in a region while it goes on, although something else is closer', async () => {
    const ui = await renderGameUi(regions);
    const pad = await ui.plug();
    await ui.press(pad, 'DPAD_DOWN');
    expect(focusedNames()).toEqual(['left 2']);
  });

  it('enters at the element asked for, and returns to the last one', async () => {
    const ui = await renderGameUi(regions);
    const pad = await ui.plug();
    await ui.press(pad, 'DPAD_RIGHT');
    expect(focusedNames()).toEqual(['right 2']);
    act(() => {
      navigation.focus('test', 'left 2');
    });
    await ui.press(pad, 'DPAD_RIGHT', 'DPAD_LEFT');
    // Straight to the left is "between", which has no region.
    expect(focusedNames()).toEqual(['between']);
  });

  it('lets an element name its neighbor', async () => {
    const ui = await renderGameUi(regions);
    const pad = await ui.plug();
    act(() => {
      navigation.focus('test', 'between');
    });
    await ui.press(pad, 'DPAD_UP');
    expect(focusedNames()).toEqual(['right 1']);
  });
});

describe('controls', () => {
  function WithTabs() {
    const [selected, setSelected] = useState('one');
    const tabs = ['one', 'two', 'three'].map((id) => ({ id, label: id }));
    return screenOf([
      <Tabs key="tabs" label="Tabs" tabs={tabs} selected={selected} onSelect={setSelected} />,
      <Entry key="a" name="a" />,
    ]);
  }
  const selectedTab = () => screen.getByRole('tab', { selected: true }).textContent;

  it('changes tabs with the shoulder buttons, wherever the focus is', async () => {
    const ui = await renderGameUi(<WithTabs />);
    const pad = await ui.plug();
    act(() => {
      navigation.focus('test', 'a');
    });
    await ui.press(pad, 'RIGHT_BUMPER', 'RIGHT_BUMPER', 'RIGHT_BUMPER');
    expect(selectedTab()).toBe('three');
    expect(focusedNames()).toEqual(['a']);
    await ui.press(pad, 'LEFT_BUMPER');
    expect(selectedTab()).toBe('two');
  });

  it('changes a value with left and right, and leaves with up and down', async () => {
    const onChange = vi.fn();
    const row = (value: number) =>
      screenOf([
        <OptionRow
          key="row"
          id="row"
          label="Scale"
          options={[1, 2]}
          value={value}
          onChange={onChange}
        />,
        <Entry key="a" name="a" />,
      ]);
    const ui = await renderGameUi(row(1));
    const pad = await ui.plug();
    await ui.press(pad, 'DPAD_LEFT');
    expect(onChange).not.toHaveBeenCalled();
    await ui.press(pad, 'DPAD_RIGHT');
    expect(onChange).toHaveBeenLastCalledWith(2);
    await ui.update(row(2));
    await ui.press(pad, 'FACE_BOTTOM');
    expect(onChange).toHaveBeenLastCalledWith(1);
    await ui.press(pad, 'DPAD_DOWN');
    expect(focusedNames()).toEqual(['a']);
  });
});

describe('presses', () => {
  it('confirms once, however long the button is held', async () => {
    const ui = await renderGameUi(screenOf(entries('a')));
    const pad = await ui.plug();
    pad.held = { FACE_BOTTOM: 1 };
    await ui.frame();
    expect(screen.getByRole('button', { name: 'a' })).toHaveAttribute('data-pressed');
    for (let step = 0; step < 50; step += 1) await ui.frame(50);
    pad.held = {};
    await ui.frame();
    expect(pressed()).toEqual(['a -']);
    expect(screen.getByRole('button', { name: 'a' })).not.toHaveAttribute('data-pressed');
  });

  it('does the same with the keyboard: arrows, and one click for Enter', async () => {
    const ui = await renderGameUi(screenOf(entries('a', 'b')));
    await ui.frame();
    const key = async (type: 'keyDown' | 'keyUp', code: string, options = {}) => {
      await act(async () => {
        fireEvent[type](document.activeElement ?? document.body, { code, key: code, ...options });
        await Promise.resolve();
      });
      await ui.frame();
    };
    await key('keyDown', 'ArrowDown');
    await key('keyUp', 'ArrowDown');
    const button = screen.getByRole('button', { name: 'b' });
    expect(button).toHaveFocus();
    // jsdom does not turn Enter into a click. The input system must leave that to the browser.
    await key('keyDown', 'Enter');
    expect(onPress).not.toHaveBeenCalled();
    fireEvent.click(button);
    expect(pressed()).toEqual(['b -']);
    // The repetition of a held key would click again.
    expect(fireEvent.keyDown(button, { code: 'Enter', key: 'Enter', repeat: true })).toBe(false);
  });

  it('gives commands to the element first, and then to the screen', async () => {
    const onContext = vi.fn();
    const onInventory = vi.fn();
    function Inventory() {
      useCommand('inventory', onInventory);
      return null;
    }
    const ui = await renderGameUi(
      screenOf([
        <Entry key="a" name="a" commands={{ context: onContext }} />,
        <Entry key="b" name="b" />,
        <Inventory key="inventory" />,
      ]),
    );
    const pad = await ui.plug();
    await ui.press(pad, 'FACE_LEFT', 'FACE_TOP', 'DPAD_DOWN', 'FACE_LEFT');
    expect(onContext).toHaveBeenCalledOnce();
    expect(onInventory).toHaveBeenCalledOnce();
  });
});

describe('modal windows', () => {
  function Screen({ onConfirm = vi.fn() }: { onConfirm?: () => void }) {
    const [isOpen, setIsOpen] = useState(false);
    return (
      <GameScreen
        id="test"
        onCancel={(press) => {
          onPress('screen cancelled', press);
        }}
      >
        <Entry name="a" />
        <FocusableButton
          id="open"
          onPress={() => {
            setIsOpen(true);
          }}
        >
          open
        </FocusableButton>
        <Entry name="z" />
        {isOpen && (
          <ConfirmationDialog
            title="Sure?"
            confirmLabel="Yes"
            isDestructive
            onConfirm={onConfirm}
            onCancel={() => {
              setIsOpen(false);
            }}
          >
            Think about it.
          </ConfirmationDialog>
        )}
      </GameScreen>
    );
  }

  it('keep the focus inside, and give it back', async () => {
    const ui = await renderGameUi(<Screen />);
    const pad = await ui.plug();
    await ui.press(pad, 'DPAD_DOWN', 'FACE_BOTTOM');
    expect(screen.getByRole('alertdialog', { name: 'Sure?' })).toBeInTheDocument();
    expect(focusedNames()).toEqual(['Cancel']);
    await ui.press(pad, 'DPAD_UP', 'DPAD_UP', 'DPAD_UP');
    expect(focusedNames()).toEqual(['Cancel']);
    expect(screen.getByText('z').closest('[inert]')).not.toBeNull();

    await ui.press(pad, 'FACE_RIGHT');
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(focusedNames()).toEqual(['open']);
    expect(screen.getByRole('button', { name: 'open' })).toHaveFocus();
    expect(document.querySelector('[inert]')).toBeNull();
    expect(pressed()).toEqual([]);
    expect(cues.filter((cue) => cue === 'open' || cue === 'close')).toEqual(['open', 'close']);
    await ui.press(pad, 'FACE_RIGHT');
    expect(pressed()).toEqual(['screen cancelled -']);
  });

  it('ignore the press that opened them until it is let go', async () => {
    const ui = await renderGameUi(<Screen />);
    const pad = await ui.plug();
    await ui.press(pad, 'DPAD_DOWN');
    pad.held = { FACE_BOTTOM: 1 };
    for (let step = 0; step < 40; step += 1) await ui.frame(50);
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    pad.held = {};
    await ui.frame();
    await ui.press(pad, 'FACE_BOTTOM');
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('ignore a second button of the same moment', async () => {
    const onConfirm = vi.fn();
    const ui = await renderGameUi(<Screen onConfirm={onConfirm} />);
    const [first, second] = [await ui.plug(0), await ui.plug(1)];
    await ui.press(first, 'DPAD_DOWN');
    first.held = { FACE_BOTTOM: 1 };
    second.held = { FACE_BOTTOM: 1, FACE_RIGHT: 1 };
    await ui.frame();
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
  });

  it('answer once', async () => {
    const answer = vi.fn();
    function Pending() {
      const [isPending, setIsPending] = useState(false);
      return screenOf(
        <ConfirmationDialog
          title="Sure?"
          confirmLabel="Yes"
          isPending={isPending}
          onCancel={answer}
          onConfirm={() => {
            answer();
            setIsPending(true);
          }}
        >
          Think about it.
        </ConfirmationDialog>,
      );
    }
    const ui = await renderGameUi(<Pending />);
    const pad = await ui.plug();
    await ui.press(pad, 'FACE_BOTTOM', 'FACE_BOTTOM', 'FACE_RIGHT', 'FACE_BOTTOM');
    fireEvent.click(screen.getByRole('button', { name: /Yes/ }));
    expect(answer).toHaveBeenCalledOnce();
  });

  it('close one at a time', async () => {
    const onCancel = vi.fn();
    const two = (names: string[]) =>
      screenOf([
        <Entry key="a" name="a" />,
        ...names.map((name) => (
          <Modal
            key={name}
            title={name}
            onCancel={() => {
              onCancel(name);
            }}
          >
            {entries(`in ${name}`)}
          </Modal>
        )),
      ]);
    const ui = await renderGameUi(two(['lower', 'upper']));
    const pad = await ui.plug();
    expect(focusedNames()).toEqual(['in upper']);
    await ui.press(pad, 'FACE_RIGHT');
    expect(onCancel.mock.calls).toEqual([['upper']]);
    await ui.update(two(['lower']));
    expect(focusedNames()).toEqual(['in lower']);
    await ui.update(two([]));
    expect(focusedNames()).toEqual(['a']);
  });
});

describe('players', () => {
  const turnOf = (owner: 1 | 2, isActive = true) =>
    screenOf([
      <FocusScope key="turn" owner={[owner]} isActive={isActive}>
        {entries('attack', 'defend')}
      </FocusScope>,
    ]);

  it('only let the owner act', async () => {
    const ui = await renderGameUi(turnOf(1));
    const [one, two] = [await ui.plug(0, 1), await ui.plug(1, 2)];
    const none = await ui.plug(2);
    await ui.press(two, 'DPAD_DOWN', 'FACE_BOTTOM');
    await ui.press(none, 'DPAD_DOWN', 'FACE_BOTTOM');
    fireEvent.click(screen.getByRole('button', { name: 'attack' }));
    expect(focusedNames()).toEqual(['attack']);
    expect(pressed()).toEqual([]);
    await ui.press(one, 'DPAD_DOWN', 'FACE_BOTTOM');
    expect(pressed()).toEqual(['defend 1']);
  });

  it('do not carry a held button into the turn of another', async () => {
    const ui = await renderGameUi(turnOf(1));
    const [, two] = [await ui.plug(0, 1), await ui.plug(1, 2)];
    two.held = { FACE_BOTTOM: 1 };
    await ui.frame();
    await ui.update(turnOf(2));
    for (let step = 0; step < 20; step += 1) await ui.frame(50);
    expect(pressed()).toEqual([]);
    two.held = {};
    await ui.frame();
    await ui.press(two, 'FACE_BOTTOM');
    expect(pressed()).toEqual(['attack 2']);
  });

  it('have a focus each where everyone chooses at the same time', async () => {
    const ui = await renderGameUi(
      <FocusScope owner={[1, 2]} cursors="each">
        {entries('a', 'b', 'c')}
      </FocusScope>,
    );
    const [one, two] = [await ui.plug(0, 1), await ui.plug(1, 2)];
    await ui.press(one, 'DPAD_DOWN');
    await ui.press(two, 'DPAD_DOWN', 'DPAD_DOWN');
    await ui.press(one, 'FACE_BOTTOM');
    await ui.press(two, 'FACE_BOTTOM');
    expect(pressed()).toEqual(['b 1', 'c 2']);
    expect(screen.getByRole('button', { name: /b/ })).toHaveTextContent('P1');
    expect(screen.getByRole('button', { name: /c/ })).toHaveTextContent('P2');
  });

  it('keep their input for the game only while the interface does not use it', async () => {
    const ui = await renderGameUi(turnOf(1, false));
    const one = await ui.plug(0, 1);
    // The screen around the turn takes everyone's input, so use a scope of player 1 alone.
    await ui.update(
      <FocusScope owner={[1]} isActive={false}>
        {entries('a')}
      </FocusScope>,
    );
    await ui.frame();
    const input = navigation.gameplayInput(1);
    one.axes = [1, 0, 0, 0];
    one.held = { FACE_BOTTOM: 1 };
    await ui.frame();
    expect(input.isActive('CONFIRM')).toBe(true);
    expect(input.analog('NAVIGATION').x).toBeGreaterThan(0.9);

    await ui.update(
      <FocusScope owner={[1]} isActive>
        {entries('a')}
      </FocusScope>,
    );
    one.held = {};
    one.axes = [0, 0, 0, 0];
    await ui.frame();
    one.held = { FACE_BOTTOM: 1 };
    one.axes = [1, 0, 0, 0];
    await ui.frame();
    expect(input.isActive('CONFIRM')).toBe(false);
    expect(input.phase('CONFIRM')).toBe('idle');
    expect(input.analog('NAVIGATION')).toEqual({ x: 0, y: 0 });
    expect(navigation.gameplayInput(2).isActive('CONFIRM')).toBe(false);
    expect(navigation.isCapturing(2)).toBe(false);
    expect(inputSystem.store.getState().assignments[1]).not.toBeNull();
  });
});
