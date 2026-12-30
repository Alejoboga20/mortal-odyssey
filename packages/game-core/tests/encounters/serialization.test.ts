import { describe, expect, it } from 'vitest';

import {
  deserializeEncounters,
  deserializeSession,
  drawEncounter,
  handleEncounterEvent,
  serializeEncounters,
  serializeSession,
  type EncounterContent,
  type EncounterState,
  type EncounterStateData,
} from '../../src/index.js';
import { jsonCopy } from '../characters/helpers.js';
import { RULES } from '../session/helpers.js';
import {
  after,
  answer,
  check,
  choice,
  choose,
  combat,
  encounter,
  HERE,
  objective,
  ok,
  outcome,
  quest,
  reward,
  start,
  type TestGame,
} from './helpers.js';

const again = { kind: 'stage', stageId: 'start' } as const;
const CONTENT: Partial<EncounterContent> = {
  encounters: [
    encounter(
      'ambush',
      [
        choice(
          'talk',
          check({ failure: outcome('no', [], again), success: outcome('yes', [], again) }),
          {
            actionPoints: 0,
          },
        ),
        choice('fight', outcome('attack', [], { kind: 'combat', combatId: 'brawl' }), {
          actionPoints: 0,
        }),
      ],
      {
        combats: [combat('brawl', { victory: outcome('won', [reward('loot', 2)]) })],
        deadline: { rounds: 9, consequences: [] },
      },
    ),
    encounter('wolf', [choice('go', outcome('gone'))], { discovery: { kind: 'unlocked' } }),
  ],
  quests: [
    quest(
      'tale',
      [
        objective('win', {
          kind: 'requirements',
          requirements: [
            { kind: 'encounter', definitionId: 'ambush', outcomeIds: ['won'], count: 1 },
          ],
          keep: 'once',
        }),
      ],
      {
        line: 'main',
        deadlineRounds: 9,
        milestones: [{ id: 'rise', objectiveId: null }],
        rewards: [{ id: 'purse', items: [], drachmas: 5 }],
      },
    ),
  ],
  tables: [
    {
      id: 'road',
      maximumEncounters: 2,
      nothingWeight: 0,
      entries: [{ definitionId: 'wolf', weight: 1, maximum: 2, conditions: [] }],
    },
  ],
};
const PLACEMENTS = [{ encounterId: 'ambush', definitionId: 'ambush', coordinate: HERE }];

const steps: readonly ((game: TestGame) => TestGame)[] = [
  (game) => after(game, ok(choose(game, 'ambush', 'talk', { participantIds: ['a', 'b'] }))),
  (game) =>
    after(
      game,
      ok(
        drawEncounter(
          game.state,
          game.session,
          { tableId: 'road', coordinate: HERE },
          game.context,
        ),
      ),
    ),
  (game) => after(game, ok(choose(game, 'ambush', 'talk'))),
  (game) => after(game, ok(choose(game, 'ambush', 'fight', { participantIds: ['a', 'b'] }))),
  (game) => {
    const pending = game.state.encounters[0]?.combat;
    if (!pending) throw new Error('No combat is pending');
    const event = answer(
      {
        type: 'start-combat',
        combatId: pending.combatId,
        cause: { system: 'encounters', id: 'ambush' },
        characterIds: pending.participantIds,
        enemies: [],
        arenaId: 'test-arena',
      },
      'victory',
    );
    return after(game, ok(handleEncounterEvent(game.state, game.session, event, game.context)));
  },
  (game) => after(game, ok(choose(game, 'road:1', 'go'))),
];
const begin = () => start(CONTENT, { placements: PLACEMENTS });
const played = (count = steps.length) =>
  steps.slice(0, count).reduce((game, step) => step(game), begin());

const reload = (game: TestGame): TestGame => {
  const session = deserializeSession(jsonCopy(serializeSession(game.session)), RULES);
  const state = deserializeEncounters(
    jsonCopy(serializeEncounters(game.state)),
    session,
    game.context,
  );
  return { ...game, session, state };
};

describe('saving', () => {
  it('continues in the same way after every step', () => {
    const expected = played();
    let game = reload(begin());
    for (const step of steps) game = reload(step(game));
    expect(game.state).toEqual(expected.state);
    expect(serializeSession(game.session)).toEqual(serializeSession(expected.session));
    expect(played()).toEqual(expected);
  });

  it('publishes and delivers nothing again', () => {
    const game = reload(played());
    const event = answer(
      {
        type: 'start-combat',
        combatId: 'ambush:3',
        cause: { system: 'encounters', id: 'ambush' },
        characterIds: ['a', 'b'],
        enemies: [],
        arenaId: 'test-arena',
      },
      'victory',
    );
    expect(game.state.encounters[0]?.status).toBe('resolved');
    expect(game.state.quests[0]).toMatchObject({
      status: 'completed',
      reachedMilestoneIds: ['rise'],
      rewards: [{ rewardId: 'purse', delivery: null }],
    });
    const repeated = handleEncounterEvent(game.state, game.session, event, game.context);
    expect(repeated).toMatchObject({ events: [], requests: [] });
  });
});

type Mutable = { -readonly [Key in keyof EncounterStateData]: unknown };

describe('restoring what is not trusted', () => {
  const change = (count: number, edit: (data: EncounterState) => Partial<Mutable>) => () => {
    const { state, session, context } = played(count);
    const data = { ...serializeEncounters(state), ...edit(state) };
    return deserializeEncounters(jsonCopy(data), session, context);
  };
  const first = (edit: object) => (state: EncounterState) => ({
    encounters: state.encounters.map((each, index) => (index === 0 ? { ...each, ...edit } : each)),
  });
  const tale = (edit: object) => (state: EncounterState) => ({
    quests: state.quests.map((each) => ({ ...each, ...edit })),
  });

  it.each<[string, number, (state: EncounterState) => Partial<Mutable>]>([
    ['another version', 0, () => ({ version: 2 })],
    ['no generator', 0, () => ({ random: null })],
    ['a missing quest', 0, () => ({ quests: [] })],
    ['an unknown status', 0, first({ status: 'won' })],
    ['an unknown stage', 0, first({ stageId: 'other' })],
    ['a tile that does not exist', 0, first({ coordinate: { q: 9, r: 9 } })],
    ['a missing deadline', 0, first({ deadline: null })],
    [
      'a deadline that began in the future',
      0,
      first({ deadline: { clock: 'world', startedAt: 5, rounds: 9 } }),
    ],
    ['a combat that is not awaited', 4, first({ status: 'in-progress' })],
    ['a combat with another name', 4, first({ step: 9 })],
    ['an ending without a status', 5, first({ status: 'available' })],
    [
      'a reward of another encounter',
      5,
      (state) =>
        first({
          deliveries: state.encounters[0]?.deliveries.map((each) => ({
            ...each,
            rewardId: 'x:0:loot',
          })),
        })(state),
    ],
    [
      'an unknown character',
      1,
      first({
        choices: [
          {
            choiceId: 'talk',
            repetition: 0,
            outcomeId: 'no',
            characterId: 'x',
            performerId: 'x',
            recipientId: 'x',
            participantIds: ['x'],
          },
        ],
      }),
    ],
    ['fewer drawn encounters than counted', 2, () => ({ draws: [{ tableId: 'road', count: 2 }] })],
    ['a completed quest without its milestone', 5, tale({ reachedMilestoneIds: [] })],
    [
      'rewards of a quest that is not completed',
      0,
      tale({ rewards: [{ rewardId: 'purse', delivery: null }] }),
    ],
  ])('rejects %s', (_, count, edit) => {
    expect(change(count, edit)).toThrow(/Invalid|Unsupported|must be/);
  });
});
