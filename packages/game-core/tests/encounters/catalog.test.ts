import { describe, expect, it } from 'vitest';

import {
  createEncounterCatalog,
  createEncounters,
  type EncounterConsequence,
  type EncounterContent,
  type EncounterDefinition,
  type EncounterRequirement,
  type QuestDefinition,
} from '../../src/index.js';
import { jsonCopy } from '../characters/helpers.js';
import { createTestSession, RULES } from '../session/helpers.js';
import {
  catalogOf,
  check,
  choice,
  combat,
  encounter,
  HERE,
  objective,
  outcome,
  quest,
  reward,
} from './helpers.js';

const only = (change: Partial<EncounterDefinition>): Partial<EncounterContent> => ({
  encounters: [encounter('test', [choice('go', outcome('done'))], change)],
});
const withOutcome = (...consequences: EncounterConsequence[]): Partial<EncounterContent> => ({
  encounters: [encounter('test', [choice('go', outcome('done', consequences))])],
});
const withQuest = (change: Partial<QuestDefinition>): Partial<EncounterContent> => ({
  quests: [quest('tale', [objective('go-there', near)], change)],
});
const near = {
  kind: 'requirements',
  requirements: [{ kind: 'characters-near', coordinate: HERE, radius: 0, minimum: 4 }],
  keep: 'once',
} as const;
const onQuest = (questId: string): EncounterRequirement => ({
  kind: 'quest',
  questId,
  status: 'completed',
});

describe('createEncounterCatalog', () => {
  it('accepts JSON and drops unknown fields', () => {
    const content: EncounterContent = {
      encounters: [
        encounter(
          'test',
          [
            choice('go', check({ failure: outcome('no'), success: outcome('yes') })),
            choice('fight', outcome('attack', [], { kind: 'combat', combatId: 'brawl' })),
          ],
          { combats: [combat('brawl')] },
        ),
      ],
      quests: [quest('tale', [objective('go-there', near)])],
      tables: [],
    };
    const data = jsonCopy(content) as { encounters: object[] };
    Object.assign(data.encounters[0] ?? {}, { script: 'win()' });
    const catalog = createEncounterCatalog(data as never, RULES);
    expect(catalog.encounters.get('test')).toEqual(content.encounters[0]);
    expect(catalog.quests.get('tale')).toEqual(content.quests[0]);
  });

  it.each<[string, Partial<EncounterContent>, string]>([
    ['an identifier with a colon', only({ id: 'a:b' }), 'lower-case words'],
    ['a missing field', only({ deadline: undefined as never }), 'must be an object'],
    [
      'the same encounter twice',
      { encounters: [...only({}).encounters!, ...only({}).encounters!] },
      'repeated',
    ],
    [
      'more participants than the party',
      only({ participants: { minimum: 1, maximum: 5, maximumDistance: null } }),
      'from 1 to 4',
    ],
    [
      'endless repetition',
      only({ repeatability: { maximum: null as never, afterRounds: 1 } }),
      'integer',
    ],
    [
      'repetition without a pause',
      only({ repeatability: { maximum: 2, afterRounds: 0 } }),
      'from 1',
    ],
    ['a tile discovery without a tile', only({ location: { kind: 'anywhere' } }), 'no tile'],
    [
      'an unknown item',
      withOutcome({
        kind: 'reward',
        reward: {
          id: 'r',
          recipient: 'chosen',
          items: [{ itemId: 'gold', quantity: 1 }],
          drachmas: 0,
        },
      }),
      'Unknown item',
    ],
    [
      'an empty reward',
      withOutcome({
        kind: 'reward',
        reward: { id: 'r', recipient: 'chosen', items: [], drachmas: 0 },
      }),
      'gives nothing',
    ],
    ['a reward twice', withOutcome(reward('r', 1), reward('r', 1)), 'repeated'],
    [
      'a cost that does not stack',
      withOutcome({
        kind: 'pay',
        policy: 'available',
        cost: { source: 'inventory', items: [{ itemId: 'test-belt', quantity: 1 }], drachmas: 0 },
      }),
      'does not stack',
    ],
    [
      'damage of 0',
      withOutcome({ kind: 'change-health', to: 'actor', amount: 0 }),
      'must not be 0',
    ],
    ['an unknown consequence', withOutcome({ kind: 'win' } as never), 'must be one of'],
    [
      'an unknown encounter',
      withOutcome({ kind: 'unlock-encounter', definitionId: 'other' }),
      'unknown encounter',
    ],
    [
      'an unknown quest',
      withOutcome({ kind: 'activate-quest', questId: 'other' }),
      'unknown quest',
    ],
    [
      'an unknown skill',
      only({ availability: [{ kind: 'skill', skillId: 'juggling', minimum: 1 }] }),
      'unknown "juggling"',
    ],
    [
      'an actor before anyone acts',
      only({
        discovery: {
          kind: 'tile',
          status: 'visible',
          conditions: [{ kind: 'skill', skillId: 'lore', minimum: 1 }],
        },
      }),
      'nobody acts',
    ],
    ['a reward for a quest failure', withQuest({ onFailure: [reward('r', 1)] }), 'nobody is there'],
    ['an unknown objective in a route', withQuest({ routes: [['other']] }), 'no objective'],
  ])('rejects %s', (_, content, message) => {
    expect(() => catalogOf(content)).toThrow(message);
  });

  it('needs exactly the outcomes that the policy supports', () => {
    const withChecks = (outcomes: Parameters<typeof check>[0]) =>
      catalogOf({
        encounters: [encounter('test', [choice('go', check(outcomes))])],
      });
    const binary = { failure: outcome('no'), success: outcome('yes') };
    expect(() => withChecks({ success: outcome('yes') })).toThrow('must be an object');
    expect(() => withChecks({ ...binary, 'partial-success': outcome('so-so') })).toThrow(
      'cannot happen',
    );
    expect(withChecks(binary).encounters.size).toBe(1);
  });

  it('does not let the end of a combat be refused', () => {
    const pay = {
      kind: 'pay',
      policy: 'required',
      cost: { source: 'inventory', items: [], drachmas: 1 },
    } as const;
    const content = {
      encounters: [
        encounter(
          'test',
          [choice('fight', outcome('attack', [], { kind: 'combat', combatId: 'brawl' }))],
          { combats: [combat('brawl', { defeat: outcome('lost', [pay]) })] },
        ),
      ],
    };
    expect(() => catalogOf(content)).toThrow('use "available"');
  });
});

describe('the structure of stories', () => {
  it.each<[string, Partial<EncounterContent>, string]>([
    [
      'quests that wait for each other',
      {
        quests: [
          quest('one', [objective('x', near)], { prerequisites: [onQuest('two')] }),
          quest('two', [objective('y', near)], { prerequisites: [onQuest('one')] }),
        ],
      },
      'quest "one" cannot begin',
    ],
    [
      'objectives that wait for each other',
      {
        quests: [
          quest('tale', [
            objective('x', near, [{ objectiveId: 'y', status: 'completed' }]),
            objective('y', near, [{ objectiveId: 'x', status: 'completed' }]),
          ]),
        ],
      },
      'objective "x" of "tale" cannot be completed',
    ],
    [
      'an alternative to something that cannot fail',
      {
        quests: [
          quest(
            'tale',
            [objective('x', near), objective('y', near, [{ objectiveId: 'x', status: 'failed' }])],
            { routes: [['x'], ['y']] },
          ),
        ],
      },
      'objective "y"',
    ],
    [
      'a narrative objective that nothing completes',
      { quests: [quest('tale', [objective('x')])] },
      'objective "x"',
    ],
    [
      'an encounter that nothing unlocks',
      only({ discovery: { kind: 'unlocked' } }),
      'cannot be discovered',
    ],
    [
      'an encounter behind itself',
      only({
        availability: [{ kind: 'encounter', definitionId: 'test', outcomeIds: null, count: 1 }],
      }),
      'stage "start" of "test" cannot be reached',
    ],
    [
      'an encounter without an end',
      {
        encounters: [
          encounter('test', [
            choice('wait', outcome('nothing', [], { kind: 'stage', stageId: 'start' })),
          ]),
        ],
      },
      'never comes to an end',
    ],
    [
      'a stage that can run out of choices',
      { encounters: [encounter('test', [choice('go', outcome('done'), { maximumAttempts: 1 })])] },
      'can become a trap',
    ],
    [
      'an unused stage',
      only({
        stages: ['start', 'other'].map((id) => ({
          id,
          description: id,
          choices: [choice(`go-${id}`, outcome(`done-${id}`))],
        })),
      }),
      'stage "other"',
    ],
    [
      'an ending that does not exist',
      {
        ...only({}),
        quests: [
          quest('tale', [objective('x', near)], {
            prerequisites: [
              { kind: 'encounter', definitionId: 'test', outcomeIds: ['other'], count: 1 },
            ],
          }),
        ],
      },
      'cannot end with "other"',
    ],
  ])('rejects %s', (_, content, message) => {
    expect(() => catalogOf(content)).toThrow(message);
  });

  it('accepts a circle that has another way in', () => {
    const catalog = catalogOf({
      quests: [
        quest('one', [objective('x', near)], {
          prerequisites: [
            { kind: 'any', of: [onQuest('two') as never, { kind: 'fact', factId: 'x' }] },
          ],
        }),
        quest('two', [objective('y', near)], { prerequisites: [onQuest('one')] }),
      ],
    });
    expect(catalog.quests.size).toBe(2);
  });

  it('rejects milestones that share a name, because the level depends on it', () => {
    const milestones = [{ id: 'rise', objectiveId: null }];
    expect(() =>
      catalogOf({
        quests: ['one', 'two'].map((id) => quest(id, [objective('x', near)], { milestones })),
      }),
    ).toThrow('"rise" is repeated');
  });
});

describe('createEncounters', () => {
  const session = createTestSession();
  const place = (content: Partial<EncounterContent>, coordinate: typeof HERE | null, id = 'spot') =>
    createEncounters(
      session,
      [{ encounterId: id, definitionId: 'test', coordinate }],
      catalogOf(content),
    );

  it('checks where encounters are', () => {
    expect(place(only({}), HERE).encounters).toMatchObject([
      { encounterId: 'spot', definitionId: 'test', status: 'undiscovered', coordinate: HERE },
    ]);
    expect(() => place(only({}), { q: 9, r: 9 })).toThrow('no tile at 9,9');
    expect(() => place(only({}), null)).toThrow('needs a tile');
    expect(() => place(only({}), HERE, 'a:1')).toThrow('lower-case words');
    const onWater = only({ location: { kind: 'tile', radius: 0, terrainIds: ['water'] } });
    expect(() => place(onWater, HERE)).toThrow('cannot be on grass');
    const reveal = { origin: 'board', coordinates: [{ q: 9, r: 9 }] } as const;
    expect(() => place(withOutcome({ kind: 'reveal-tiles', area: reveal }), HERE)).toThrow('9,9');
  });

  it('rejects quests that need more encounters than there are', () => {
    const content: Partial<EncounterContent> = {
      ...only({}),
      quests: [
        quest('tale', [
          objective('x', {
            kind: 'requirements',
            requirements: [{ kind: 'encounter', definitionId: 'test', outcomeIds: null, count: 2 }],
            keep: 'once',
          }),
        ]),
      ],
    };
    expect(() => place(content, HERE)).toThrow('needs 2 of "test"');
  });
});
