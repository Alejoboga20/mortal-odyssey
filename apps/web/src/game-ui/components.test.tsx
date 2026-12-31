import { act, renderHook, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { usePresentationSettings } from '../settings/presentation.ts';
import { renderGameUi } from '../test/game-ui.ts';
import {
  ActionPoints,
  BuildingCard,
  CharacterCard,
  ChoiceCard,
  CollectiveApproval,
  FavorMeter,
  FocusableButton,
  GameScreen,
  HealthBar,
  ItemComparison,
  ItemGrid,
  OutcomeDisplay,
  RollBreakdown,
  useRollPresentation,
  type CollectiveApprovalProps,
  type VoteParticipant,
} from './index.ts';

const wrap = (children: ReactNode) => <GameScreen id="test">{children}</GameScreen>;
async function show(children: ReactNode) {
  const ui = await renderGameUi(wrap(children));
  return { ...ui, update: (next: ReactNode) => ui.update(wrap(next)) };
}

afterEach(() => {
  usePresentationSettings.getState().reset();
  vi.useRealTimers();
});

describe('states', () => {
  it('tell being chosen from having the focus', async () => {
    await show([
      <FocusableButton key="a" onPress={vi.fn()}>
        a
      </FocusableButton>,
      <FocusableButton key="b" isSelected onPress={vi.fn()}>
        b
      </FocusableButton>,
    ]);
    const [a, b] = screen.getAllByRole('button');
    expect(a).toHaveAttribute('data-focused');
    expect(a?.querySelector('[data-selected-mark]')).toBeNull();
    expect(b).not.toHaveAttribute('data-focused');
    expect(b?.querySelector('[data-selected-mark]')).not.toBeNull();
    expect(b).toHaveAttribute('aria-pressed', 'true');
  });

  it('show pending work', async () => {
    await show(
      <FocusableButton isPending onPress={vi.fn()}>
        Build
      </FocusableButton>,
    );
    expect(screen.getByRole('button')).toHaveAttribute('aria-busy', 'true');
  });
});

describe('values', () => {
  it('are written next to every bar', async () => {
    await show([
      <HealthBar key="health" current={4} maximum={18} />,
      <ActionPoints key="action" current={1} maximum={2} />,
      <FavorMeter key="favor" current={55} maximum={100} thresholds={[]} />,
    ]);
    for (const text of ['4/18', '1/2 AP', '55/100']) {
      expect(document.body).toHaveTextContent(text);
    }
  });

  it('name the player of a character, with a sign', async () => {
    await show(
      <CharacterCard
        character={{
          id: '1',
          name: 'Theano',
          profession: 'Philosopher',
          owner: 2,
          health: { current: 1, maximum: 2 },
          movement: { current: 1, maximum: 2 },
          actions: { current: 1, maximum: 2 },
          statuses: [{ id: 's', label: 'Inspired', kind: 'helpful', remaining: '1 round' }],
        }}
      />,
    );
    expect(document.body).toHaveTextContent('P2');
    expect(document.body).toHaveTextContent(/Inspired\s*1 round/);
  });
});

it('a choice shows what it is told, and nothing more', async () => {
  const onChoose = vi.fn();
  const ui = await show([
    <ChoiceCard
      key="a"
      onChoose={onChoose}
      choice={{ id: 'offer', title: 'Offer', description: '', unavailable: 'No metal' }}
    />,
    <ChoiceCard
      key="b"
      onChoose={onChoose}
      choice={{ id: 'leave', title: 'Leave', description: 'Hidden risk not told' }}
    />,
  ]);
  expect(document.body).not.toHaveTextContent('%');
  expect(document.body).toHaveTextContent('No metal');
  const pad = await ui.plug();
  await ui.press(pad, 'FACE_BOTTOM', 'DPAD_DOWN', 'FACE_BOTTOM');
  expect(onChoose.mock.calls.map(([id]) => id as string)).toEqual(['leave']);
});

it('costs say in words and signs whether they are met', async () => {
  await show(
    <BuildingCard
      onChoose={vi.fn()}
      view={{
        id: 'forge',
        name: 'Forge',
        status: 'Not built',
        description: '',
        costs: [{ id: 'stone', name: 'Stone', available: 12, required: 16, isMet: false }],
      }}
    />,
  );
  expect(document.body).toHaveTextContent('Stone');
  expect(document.body).toHaveTextContent('12/16');
});

it('an empty slot can have the focus, and says that it is empty', async () => {
  await show(
    <ItemGrid
      label="Backpack"
      columns={2}
      onChoose={vi.fn()}
      slots={[
        { id: '1', item: null },
        { id: '2', item: { name: 'Wood', quantity: 10, rarity: 'rare' } },
      ]}
    />,
  );
  expect(screen.getByRole('group', { name: 'Empty slot' })).toHaveAttribute('data-focused');
  expect(screen.getByRole('button', { name: /Wood/ })).toHaveAccessibleName(/10/);
});

it('a comparison says better and worse in words too', async () => {
  await show(
    <ItemComparison
      candidateName="Xiphos"
      currentName="Spear"
      values={[
        { label: 'Range', current: '2', candidate: '1', change: 'worse' },
        { label: 'Accuracy', current: '0', candidate: '2', change: 'better' },
      ]}
    />,
  );
  expect(screen.getByRole('row', { name: /Range/ })).toHaveAccessibleName(/worse/);
  expect(screen.getByRole('row', { name: /Accuracy/ })).toHaveAccessibleName(/better/);
});

it.each([
  ['critical-success', 'Critical success'],
  ['success', 'Success'],
  ['partial-success', 'Partial success'],
  ['failure', 'Failure'],
  ['critical-failure', 'Critical failure'],
] as const)('the outcome %s has a name', async (outcome, name) => {
  await show(<OutcomeDisplay outcome={outcome} narrative="So it goes." />);
  expect(document.body).toHaveTextContent(name);
});

describe('a roll', () => {
  const roll = {
    die: 'D20',
    natural: 12,
    modifiers: [{ label: 'Tired', value: -1 }],
    // Deliberately not the sum: the component must show what the game says.
    total: 99,
    target: { label: 'Difficulty', value: 14 },
  };

  it('shows the total it is given, and nothing before it is time', async () => {
    const ui = await show(<RollBreakdown roll={roll} phase="rolling" />);
    expect(document.body).not.toHaveTextContent('12');
    expect(document.body).not.toHaveTextContent('99');
    await ui.update(<RollBreakdown roll={roll} />);
    expect(screen.getByRole('group', { name: 'Roll' })).toHaveTextContent('99');
    expect(document.body).toHaveTextContent('−1');
  });

  it('takes its time, less when faster, and none without motion', () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useRollPresentation());
    const start = () => {
      act(() => {
        result.current.start();
      });
    };
    const wait = (ms: number) => {
      act(() => {
        vi.advanceTimersByTime(ms);
      });
    };
    start();
    wait(899);
    expect(result.current.phase).toBe('rolling');
    wait(1);
    expect(result.current.phase).toBe('revealed');
    wait(500);
    expect(result.current.phase).toBe('completed');

    usePresentationSettings.getState().update({ animationSpeed: 2 });
    start();
    wait(450);
    expect(result.current.phase).toBe('revealed');
    act(() => {
      result.current.skip();
    });
    expect(result.current.phase).toBe('completed');

    usePresentationSettings.getState().update({ motion: 'reduced' });
    start();
    expect(result.current.phase).toBe('completed');
  });
});

describe('a decision of the group', () => {
  const NAMES = ['Ada', 'Bruno', 'Carla', 'Dario'];
  const participants = (count: number): VoteParticipant[] =>
    ([1, 2, 3, 4] as const).slice(0, count).map((player) => ({
      player,
      name: NAMES[player - 1] ?? '',
      response: 'pending',
      mayRespond: true,
    }));
  const onRespond = vi.fn();
  const onCancel = vi.fn();
  const approval = (changes: Partial<CollectiveApprovalProps> = {}) => (
    <CollectiveApproval
      title="Build a port?"
      proposer={{ player: 1, name: 'Ada' }}
      participants={participants(2)}
      required={{ approvals: 2, rule: 'More than half.' }}
      status="open"
      cancellableBy={[1]}
      onRespond={onRespond}
      onCancel={onCancel}
      {...changes}
    >
      <p>20 wood</p>
    </CollectiveApproval>
  );
  afterEach(() => {
    onRespond.mockReset();
    onCancel.mockReset();
  });

  it.each([1, 2, 3, 4])('shows %i human players', async (count) => {
    await show(approval({ participants: participants(count) }));
    const votes = within(screen.getByRole('list', { name: 'Votes' })).getAllByRole('listitem');
    expect(votes).toHaveLength(count);
    votes.forEach((vote, index) => {
      expect(vote).toHaveTextContent(`P${index + 1}`);
      expect(vote).toHaveTextContent('Deciding');
    });
  });

  it('gives each answer to the player whose device it came from', async () => {
    const ui = await show(approval());
    const [one, two, three] = [await ui.plug(0, 1), await ui.plug(1, 2), await ui.plug(2, 3)];
    await ui.press(three, 'FACE_BOTTOM');
    expect(onRespond).not.toHaveBeenCalled();
    await ui.press(two, 'FACE_BOTTOM');
    await ui.press(one, 'DPAD_UP', 'FACE_BOTTOM');
    expect(onRespond.mock.calls).toEqual([
      [2, 'approved'],
      [1, 'rejected'],
    ]);
  });

  it('takes no second answer once the rules say so, but lets the proposer withdraw', async () => {
    const answered = participants(2).map((each) =>
      each.player === 1 ? { ...each, response: 'approved' as const, mayRespond: false } : each,
    );
    const ui = await show(approval({ participants: answered }));
    const [one, two] = [await ui.plug(0, 1), await ui.plug(1, 2)];
    await ui.press(one, 'FACE_BOTTOM');
    expect(onRespond).not.toHaveBeenCalled();
    await ui.press(two, 'FACE_RIGHT');
    expect(onCancel).not.toHaveBeenCalled();
    await ui.press(one, 'FACE_RIGHT');
    expect(onCancel).toHaveBeenCalledExactlyOnceWith(1);
  });

  it('never ends a vote by itself', async () => {
    const all = participants(2).map((each) => ({ ...each, response: 'approved' as const }));
    const ui = await show(approval({ participants: all }));
    expect(screen.getByRole('status', { name: 'Vote' })).toHaveTextContent('More than half.');
    await ui.update(approval({ participants: all, status: 'outdated' }));
    expect(screen.getByRole('status', { name: 'Vote' })).toHaveTextContent('no longer counts');
    expect(screen.queryByRole('button', { name: /Approve/ })).toBeNull();
  });

  it('starts on rejecting when it cannot be undone', async () => {
    const ui = await show(approval({ warning: <p>Forever</p> }));
    await ui.plug(0, 1);
    expect(screen.getByRole('button', { name: /Reject/ })).toHaveAttribute('data-focused');
  });
});
