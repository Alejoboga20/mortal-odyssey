import { describe, expect, it } from 'vitest';

import {
  applyLevelMilestone,
  handleEncounterEvent,
  updateEncounters,
  type EncounterConsequence,
  type EncounterContent,
  type EncounterRequirement,
  type EncounterSystemEvent,
  type IntegrationEvent,
} from '../../src/index.js';
import { catalog } from '../characters/helpers.js';
import { templeCompleted, templeDemolished } from '../integration/fixtures.js';
import { stack } from '../session/helpers.js';
import {
  after,
  choice,
  choose,
  encounter,
  execute,
  inWorld,
  later,
  objective,
  obstacles,
  ok,
  outcome,
  quest,
  questOf,
  start,
  typesOf,
  type TestGame,
} from './helpers.js';

const TEMPLE: EncounterRequirement = {
  kind: 'building',
  definitionId: templeCompleted.definitionId,
  minimumLevel: 1,
};
const needs = (keep: 'once' | 'while-met', ...requirements: EncounterRequirement[]) =>
  ({ kind: 'requirements', requirements, keep }) as const;
const fact = (factId: string): EncounterRequirement => ({ kind: 'fact', factId });
const ended = (definitionId: string, outcomeIds: string[] | null = null): EncounterRequirement => ({
  kind: 'encounter',
  definitionId,
  outcomeIds,
  count: 1,
});

/** One encounter with a choice for each list of consequences. */
const story = (consequences: Readonly<Record<string, readonly EncounterConsequence[]>>) =>
  encounter(
    'story',
    Object.entries(consequences)
      .map(([id, list]) =>
        choice(id, outcome(`${id}-done`, list, { kind: 'stage', stageId: 'start' }), {
          actionPoints: 0,
        }),
      )
      .concat(choice('leave', outcome('gone'), { actionPoints: 0 })),
  );
const receive = (game: TestGame, event: IntegrationEvent) =>
  ok(handleEncounterEvent(game.state, game.session, event, game.context));
const update = (game: TestGame) => ok(updateEncounters(game.state, game.session, game.context));
const statusOf = (game: Pick<TestGame, 'state'>, id: string) => questOf(game, id).status;
const milestonesOf = (events: readonly EncounterSystemEvent[]) =>
  events.filter((event) => event.type === 'quest-milestone-reached');

describe('beginning', () => {
  it('waits for its prerequisites, and for a player who accepts', () => {
    const game = start({
      quests: [
        quest('tale', [objective('x', needs('once', fact('done')))], {
          activation: 'accept',
          prerequisites: [fact('rumour')],
        }),
      ],
    });
    const accept = { type: 'accept-quest', questId: 'tale', characterId: 'a' } as const;
    expect(obstacles(execute(game, accept))).toEqual(['quest-not-available']);
    expect(obstacles(execute(game, { ...accept, questId: 'other' }))).toEqual(['unknown-quest']);
    const known = inWorld(game, { facts: ['rumour'] });
    const available = update(known);
    expect(typesOf(available)).toEqual(['quest-available']);
    const accepted = ok(execute(after(known, available), accept));
    expect(typesOf(accepted)).toEqual(['quest-activated', 'quest-objective-changed']);
    expect(questOf(accepted, 'tale')).toMatchObject({ status: 'active', characterIds: ['a'] });
    expect(obstacles(execute(after(known, accepted), accept))).toEqual(['quest-not-available']);
  });

  it('does not order side quests', () => {
    const quests = ['one', 'two', 'three'].map((id) =>
      quest(id, [objective('x', needs('once', fact(id)))]),
    );
    const game = start({ quests });
    const third = update(inWorld(game, { facts: ['three'] }));
    expect(third.state.quests.map(({ status }) => status)).toEqual([
      'active',
      'active',
      'completed',
    ]);
  });

  it('counts what happened before', () => {
    const tale = quest('tale', [objective('x', needs('once', ended('early')))], {
      prerequisites: [fact('late')],
    });
    const encounters = [encounter('early', [choice('go', outcome('done'))])];
    const game = start({ encounters, quests: [tale] });
    const early = after(game, ok(choose(game, 'early', 'go')));
    expect(statusOf(early, 'tale')).toBe('unavailable');
    expect(statusOf(update(inWorld(early, { facts: ['late'] })), 'tale')).toBe('completed');
  });
});

describe('objectives', () => {
  it('come in the order they need, and give credit to whoever completed them', () => {
    const game = start({
      encounters: [
        story({
          first: [{ kind: 'complete-objective', questId: 'tale', objectiveId: 'x' }],
          second: [{ kind: 'complete-objective', questId: 'tale', objectiveId: 'y' }],
        }),
      ],
      quests: [
        quest(
          'tale',
          [objective('x'), objective('y', undefined, [{ objectiveId: 'x', status: 'completed' }])],
          {
            milestones: [
              { id: 'half-way', objectiveId: 'x' },
              { id: 'the-end', objectiveId: null },
            ],
          },
        ),
      ],
    });
    expect(questOf(game, 'tale').objectives.map(({ status }) => status)).toEqual([
      'active',
      'locked',
    ]);
    const first = ok(choose(game, 'story', 'first', { participantIds: ['a', 'c'] }));
    expect(milestonesOf(first.events)).toEqual([
      {
        type: 'quest-milestone-reached',
        questId: 'tale',
        milestoneId: 'half-way',
        line: 'side',
        characterIds: ['a', 'c'],
      },
    ]);
    // The same again publishes nothing again.
    const again = ok(choose(after(game, first), 'story', 'first'));
    expect(typesOf(again)).toEqual(['encounter-choice-made', 'encounter-outcome']);
    const second = ok(choose(after(game, again), 'story', 'second'));
    expect(milestonesOf(second.events)).toMatchObject([{ milestoneId: 'the-end' }]);
    expect(statusOf(second, 'tale')).toBe('completed');
  });

  it('can be completed in alternative ways, also after a failure', () => {
    const content: Partial<EncounterContent> = {
      encounters: [
        story({
          lose: [{ kind: 'fail-objective', questId: 'tale', objectiveId: 'x' }],
          'lose-both': [
            { kind: 'fail-objective', questId: 'tale', objectiveId: 'x' },
            { kind: 'fail-objective', questId: 'tale', objectiveId: 'y' },
          ],
        }),
      ],
      quests: [
        quest(
          'tale',
          [
            objective('x', needs('once', fact('port'))),
            objective('y', needs('once', fact('ferry')), [{ objectiveId: 'x', status: 'failed' }]),
          ],
          { routes: [['x'], ['y']] },
        ),
      ],
    };
    const game = start(content);
    // The alternative does not count before it is needed.
    expect(statusOf(update(inWorld(game, { facts: ['ferry'] })), 'tale')).toBe('active');
    const lost = after(game, ok(choose(game, 'story', 'lose')));
    expect(questOf(lost, 'tale')).toMatchObject({
      status: 'active',
      objectives: [{ status: 'failed' }, { status: 'active' }],
    });
    // What failed stays failed.
    expect(statusOf(update(inWorld(lost, { facts: ['port'] })), 'tale')).toBe('active');
    expect(statusOf(update(inWorld(lost, { facts: ['ferry'] })), 'tale')).toBe('completed');
    const hopeless = ok(choose(game, 'story', 'lose-both'));
    expect(hopeless.events).toContainEqual({
      type: 'quest-failed',
      questId: 'tale',
      reason: 'no-route-left',
    });
  });

  it('can depend on places and items', () => {
    const game = start({
      quests: [
        quest('meet', [
          objective(
            'gather',
            needs('once', {
              kind: 'characters-near',
              coordinate: { q: 0, r: 0 },
              radius: 1,
              minimum: 4,
            }),
          ),
        ]),
        quest('stock', [
          objective(
            'timber',
            needs('while-met', {
              kind: 'items',
              holder: 'party',
              items: [{ itemId: 'wood', quantity: 5 }],
            }),
          ),
        ]),
      ],
    });
    expect(game.state.quests.map(({ status }) => status)).toEqual(['active', 'active']);
    const { state, session, context } = game;
    const positions = { ...session.positions, d: { q: -1, r: 0 } };
    const path = [{ q: -2, r: 0 }, positions.d];
    const moved = handleEncounterEvent(
      state,
      { ...session, positions },
      { type: 'character-moved', characterId: 'd', path, cost: 1 },
      context,
    );
    expect(statusOf(moved, 'meet')).toBe('completed');
    expect(statusOf(moved, 'stock')).toBe('active');
  });
});

describe('buildings', () => {
  const content = (keep: 'once' | 'while-met'): Partial<EncounterContent> => ({
    quests: [
      quest(
        'tale',
        [objective('build', needs(keep, TEMPLE)), objective('go', needs('once', fact('go')))],
        {
          line: 'main',
          milestones: [{ id: 'built', objectiveId: 'build' }],
        },
      ),
    ],
  });
  const buildings = [
    { buildingId: 'temple-1', definitionId: templeCompleted.definitionId, level: 1 },
  ];

  it('progress an objective when they are completed, or if they already were', () => {
    const game = start(content('once'));
    const built = receive(game, templeCompleted);
    expect(typesOf(built)).toEqual(['quest-objective-changed', 'quest-milestone-reached']);
    expect(milestonesOf(built.events)).toMatchObject([
      { line: 'main', characterIds: ['a', 'b', 'c', 'd'] },
    ]);
    const other = receive(game, { ...templeCompleted, definitionId: 'test-wall' });
    expect(other.events).toEqual([]);
    const before = start(content('once'), { world: { buildings } });
    expect(questOf(before, 'tale').objectives[0]?.status).toBe('completed');
  });

  it('can be needed until the quest is completed, without a second milestone', () => {
    const game = start(content('while-met'));
    const built = after(game, receive(game, templeCompleted));
    const demolished = after(built, receive(inWorld(built, { buildings }), templeDemolished));
    expect(questOf(demolished, 'tale').objectives[0]?.status).toBe('active');
    const rebuilt = receive(demolished, { ...templeCompleted, buildingId: 'temple-2' });
    expect(typesOf(rebuilt)).toEqual(['quest-objective-changed']);
    expect(questOf(rebuilt, 'tale').reachedMilestoneIds).toEqual(['built']);

    const once = start(content('once'));
    const kept = after(once, receive(once, templeCompleted));
    expect(receive(kept, templeDemolished).events).toEqual([]);
  });

  it('do not count at a lower level than needed', () => {
    const requirement = { ...TEMPLE, minimumLevel: 2 } as EncounterRequirement;
    const game = start({ quests: [quest('tale', [objective('x', needs('once', requirement))])] });
    expect(receive(game, templeCompleted).events).toEqual([]);
    expect(statusOf(receive(game, { ...templeCompleted, level: 2 }), 'tale')).toBe('completed');
  });
});

describe('milestones', () => {
  it('raise the level through the coordinator, once', () => {
    const game = start({
      quests: [
        quest('tale', [objective('build', needs('once', TEMPLE))], {
          line: 'main',
          milestones: [{ id: 'rise', objectiveId: null }],
        }),
      ],
    });
    const result = receive(game, templeCompleted);
    const [event] = milestonesOf(result.events);
    if (!event) throw new Error('No milestone was reached');
    // Nothing here raises it.
    expect(result.session.party).toBe(game.session.party);
    expect(applyLevelMilestone(catalog, result.session.party, event.milestoneId)).toMatchObject({
      milestoneIds: ['rise'],
    });
    const played = after(game, result);
    expect(receive(played, templeCompleted).events).toEqual([]);
    expect(receive(played, event).events).toEqual([]);
  });
});

describe('failure', () => {
  const RESCUE: Partial<EncounterContent> = {
    quests: [
      quest('defend', [objective('wall', needs('once', TEMPLE))], {
        deadlineRounds: 5,
        onFailure: [{ kind: 'activate-quest', questId: 'rebuild' }],
      }),
      quest('rebuild', [objective('help', needs('once', fact('help')))], {
        activation: 'consequence',
      }),
    ],
  };

  it('comes with the deadline, and can open another way', () => {
    const game = start(RESCUE);
    expect(statusOf(game, 'rebuild')).toBe('unavailable');
    const at = (rounds: number) => {
      const { game: next, event } = later(game, rounds);
      return ok(handleEncounterEvent(next.state, next.session, event, next.context));
    };
    expect(at(4).events).toEqual([]);
    const late = at(5);
    expect(late.events).toMatchObject([
      { type: 'quest-failed', questId: 'defend', reason: 'deadline' },
      { type: 'quest-activated', questId: 'rebuild' },
      { type: 'quest-objective-changed', questId: 'rebuild', status: 'active' },
    ]);
    // Too late: the wall no longer saves it.
    expect(receive({ ...game, ...late }, templeCompleted).events).toEqual([]);
    // Also if the event of the building arrives before that of the clock.
    const { game: next } = later(game, 5);
    expect(statusOf(receive(next, templeCompleted), 'defend')).toBe('failed');
  });

  it('has no deadline unless the content says so', () => {
    const game = start({ quests: [quest('calm', [objective('wall', needs('once', TEMPLE))])] });
    const { game: next, event } = later(game, 100_000);
    expect(handleEncounterEvent(next.state, next.session, event, next.context).events).toEqual([]);
  });

  it('can be decided by an encounter', () => {
    const game = start({
      encounters: [story({ betray: [{ kind: 'fail-quest', questId: 'tale' }] })],
      quests: [quest('tale', [objective('x', needs('once', fact('x')))])],
    });
    const betrayed = ok(choose(game, 'story', 'betray'));
    expect(betrayed.events).toContainEqual({
      type: 'quest-failed',
      questId: 'tale',
      reason: 'consequence',
    });
    const again = ok(choose(after(game, betrayed), 'story', 'betray'));
    expect(typesOf(again)).not.toContain('quest-failed');
  });
});

describe('rewards of quests', () => {
  const game = () =>
    start(
      {
        quests: [
          quest('tale', [objective('x', needs('once', fact('x')))], {
            rewards: [{ id: 'timber', items: [{ itemId: 'wood', quantity: 18 }], drachmas: 5 }],
          }),
        ],
      },
      { world: { facts: ['x'] } },
    );
  const claim = {
    type: 'claim-quest-reward',
    questId: 'tale',
    rewardId: 'timber',
    characterId: 'a',
  } as const;

  it('are due when it is completed, and delivered to whoever claims them, once', () => {
    const completed = game();
    expect(questOf(completed, 'tale').rewards).toEqual([{ rewardId: 'timber', delivery: null }]);
    const result = ok(execute(completed, claim));
    expect(typesOf(result)).toEqual(['reward-delivered']);
    expect(questOf(result, 'tale').rewards).toMatchObject([
      {
        delivery: {
          rewardId: 'tale:timber',
          accepted: [stack('wood', 16)],
          remaining: [stack('wood', 2)],
          cacheId: 'reward:tale:timber',
        },
      },
    ]);
    const claimed = after(completed, result);
    expect(obstacles(execute(claimed, claim))).toEqual(['reward-not-due']);
    expect(update(claimed).events).toEqual([]);
  });

  it('need the turn of the character', () => {
    expect(obstacles(execute(game(), { ...claim, characterId: 'b' }))).toEqual([
      'not-current-participant',
    ]);
    expect(obstacles(execute(game(), { ...claim, rewardId: 'gold' }))).toEqual(['reward-not-due']);
  });
});
