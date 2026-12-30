import { describe, expect, it } from 'vitest';

import {
  allowConstructionReattempt,
  countItem,
  createCharacter,
  createConstructionCatalog,
  createParty,
  executeConstructionCommand,
  previewConstruction,
  type CheckOutcome,
  type ConstructionCostMultiplier,
} from '../../src/index.js';
import { catalog, PARTY_IDS } from '../characters/helpers.js';
import { checkWithRoll, materials } from '../integration/fixtures.js';
import { RULES } from '../session/helpers.js';
import {
  begin,
  cancel,
  CONTEXT,
  continueWork,
  craft,
  DEFINITIONS,
  deposited,
  give,
  nextRound,
  ran,
  recipe,
  refused,
  rolling,
  ROLLS,
  run,
  TEST_RULES,
  type Game,
} from './helpers.js';

const woodOf = ({ session }: Pick<Game, 'session'>) => {
  const { a } = session.inventories;
  return a ? countItem(a, 'wood') : 0;
};
const itemsOf = ({ session }: Pick<Game, 'session'>) =>
  session.inventories.a?.slots.filter((entry) => entry?.kind === 'instance');

describe('outcomes of crafting', () => {
  const instance = {
    kind: 'instance',
    itemId: 'test-tongs',
    instanceId: 'construction:project-1:1',
  };
  it.each<[CheckOutcome, number, number, readonly object[]]>([
    [
      'critical-success',
      18,
      10,
      [
        {
          ...instance,
          properties: { quality: 'fine' },
          modifiers: [{ kind: 'skill', id: 'smithing', amount: 1 }],
        },
      ],
    ],
    ['success', 16, 10, [instance]],
    ['partial-success', 16, 7, [{ ...instance, properties: { quality: 'basic' } }]],
    ['failure', 18, 10, []],
    ['critical-failure', 16, 10, []],
  ])('%s', (outcome, wood, drachmas, items) => {
    const result = ran(rolling(begin(), ROLLS[outcome]), craft('tongs'));
    expect(result.events.find(({ type }) => type === 'construction-resolved')).toMatchObject({
      outcome,
      projectId: 'project-1',
    });
    expect(woodOf(result)).toBe(wood);
    expect(result.session.inventories.a?.drachmas).toBe(drachmas);
    expect(itemsOf(result)).toEqual(items);
    expect(result.state.projects).toEqual([]);
    expect(result.session.revision).toBe(begin().session.revision + 1);
  });

  it('asks for the effects of the content, once', () => {
    const game = rolling(begin(), ROLLS['critical-failure']);
    expect(ran(game, craft('tongs')).requests).toEqual([
      {
        type: 'apply-effect',
        effectId: 'construction:project-1:1:1',
        definitionId: 'test-injury',
        subject: { kind: 'character', characterId: 'a' },
        cause: { system: 'construction', id: 'project-1' },
        duration: null,
      },
    ]);
  });

  it('can rule out another attempt, until somebody allows it', () => {
    const failed = nextRound(ran(rolling(begin(), 1), craft('tongs')));
    expect(refused(failed, craft('tongs'))).toEqual({ ok: false, reason: 'reattempt-blocked' });
    expect(run(failed, craft('much-wood')).ok).toBe(true);
    const state = allowConstructionReattempt(failed.state, { kind: 'crafting', recipeId: 'tongs' });
    expect(run({ ...failed, state }, craft('tongs')).ok).toBe(true);
  });

  it('uses the policy of the recipe', () => {
    const { failure, success } = recipe.outcomes;
    if (!failure || !success) throw new Error('The fixture has these outcomes');
    const { policy } = checkWithRoll(1);
    const recipes = [{ ...recipe, policy, difficulty: 1, outcomes: { failure, success } }];
    const rules = {
      ...TEST_RULES,
      catalog: createConstructionCatalog({ ...DEFINITIONS, recipes }, RULES),
    };
    expect(itemsOf(ran(rolling(begin(), 1), craft('tongs'), {}, rules))).toHaveLength(1);
  });
});

describe('what crafting needs', () => {
  it('takes any profession', () => {
    const { state, session } = rolling(begin(), 20);
    const party = createParty(
      catalog,
      PARTY_IDS.map((id) => createCharacter(catalog, { id, name: id, professionId: 'scribe' })),
    );
    expect(itemsOf(ran({ state, session: { ...session, party } }, craft('tongs')))).toHaveLength(1);
  });

  it('a facility, which can come from elsewhere', () => {
    expect(refused(begin(), craft('forged'))).toEqual({
      ok: false,
      reason: 'missing-facilities',
      facilities: ['forge'],
    });
    expect(run(begin(), craft('forged'), { facilities: ['forge'] }).ok).toBe(true);
  });

  it('the settlement, when the recipe says so', () => {
    const { state, session } = begin();
    const away = { ...session, positions: { ...session.positions, a: { q: -1, r: 0 } } };
    expect(refused({ state, session: away }, craft('forged')).reason).toBe('not-at-settlement');
    expect(run({ state, session: away }, craft('tongs')).ok).toBe(true);
  });

  it('approval to spend from the storage', () => {
    const game = deposited(begin());
    const command = { ...craft('tongs'), source: 'storage' } as const;
    expect(refused(game, craft('tongs')).reason).toBe('inventory');
    expect(refused(game, command).reason).toBe('storage-not-approved');
    expect(refused(game, { ...command, source: 'x' } as never).reason).toBe('storage-not-approved');
    const { session } = ran(rolling(game, ROLLS.success), command, {
      storageSpendingApproved: true,
    });
    expect(countItem(session.storage, 'wood')).toBe(16);

    const away = { ...game.session, positions: { ...game.session.positions, a: { q: -1, r: 0 } } };
    const context = { storageSpendingApproved: true };
    expect(refused({ ...game, session: away }, command, context)).toMatchObject({
      reason: 'inventory',
      failures: [{ reason: 'unauthorized' }],
    });
  });

  it('everything that a possible outcome could cost, before rolling', () => {
    const { state, session } = begin();
    const { a } = session.inventories;
    if (!a) throw new Error('No inventory');
    const poor = {
      ...session,
      inventories: { ...session.inventories, a: { ...a, drachmas: 2 } },
    };
    // Even if the roll would have been a success.
    const game = rolling({ state, session: poor }, ROLLS.success);
    expect(refused(game, craft('tongs'))).toMatchObject({
      reason: 'inventory',
      failures: [{ reason: 'insufficient-funds', quantity: 1 }],
    });
  });

  it.each([
    ['another player', { playerId: 'zoe', expectedRevision: 2 }, 'unknown-player'],
    ['an old revision', { playerId: 'ana', expectedRevision: 1 }, 'stale-command'],
  ])('refuses %s', (_, authority, reason) => {
    const { state, session } = begin();
    const result = executeConstructionCommand(
      state,
      session,
      craft('tongs'),
      authority,
      TEST_RULES,
      CONTEXT,
    );
    expect(result).toEqual({ ok: false, reason });
  });

  it('the own turn, enough points and a known recipe', () => {
    expect(refused(begin(), { ...craft('tongs'), characterId: 'b' }).reason).toBe(
      'not-current-participant',
    );
    expect(refused(begin(), craft('nothing')).reason).toBe('unknown-recipe');
    const once = ran(begin(), craft('much-wood'));
    const twice = ran(once, craft('much-wood'));
    expect(refused(twice, craft('much-wood')).reason).toBe('insufficient-points');
  });
});

it('leaves what does not fit in a cache', () => {
  const { session } = ran(rolling(begin(), ROLLS.success), craft('much-wood'));
  expect(woodOf({ session })).toBe(20);
  expect(session.caches.find(({ id }) => id === 'reward:construction:project-1')).toEqual({
    id: 'reward:construction:project-1',
    position: { q: 0, r: 0 },
    items: [{ kind: 'stack', itemId: 'wood', quantity: 29 }],
  });
});

describe('costs', () => {
  const costOf = (
    costMultipliers: readonly ConstructionCostMultiplier[],
    rules = TEST_RULES,
    plan = recipe,
  ) => {
    const context = { ...CONTEXT, costMultipliers };
    return previewConstruction(begin().session, 'a', plan, rules, context).cost;
  };
  const materialsAt = (...percents: readonly number[]): readonly ConstructionCostMultiplier[] =>
    percents.map((percent, index) => ({ id: `m${index}`, target: 'materials', percent }));

  it('multiply, and round once', () => {
    expect(costOf([]).materials).toEqual([{ itemId: 'wood', quantity: 4 }]);
    expect(costOf(materialsAt(50, 150)).materials).toEqual([{ itemId: 'wood', quantity: 3 }]);
    expect(costOf(materialsAt(60)).materials).toEqual([{ itemId: 'wood', quantity: 3 }]);
    const down = { ...TEST_RULES, costRounding: 'down' } as const;
    expect(costOf(materialsAt(60), down).materials).toEqual([{ itemId: 'wood', quantity: 2 }]);
    expect(costOf(materialsAt(0)).materials).toEqual([]);
    // 110% of 100 is exactly 110. In floating point it is a little more.
    const plan = { ...recipe, cost: { materials: [{ itemId: 'wood', quantity: 100 }] } };
    expect(costOf(materialsAt(110), TEST_RULES, plan).materials[0]?.quantity).toBe(110);
  });

  it('include the affinity of the profession, and Drachmas apart', () => {
    const plan = {
      ...recipe,
      cost: { ...recipe.cost, drachmas: 10 },
      affinities: [{ professionId: 'smith', materialPercent: 50 }],
    };
    const cheaper = [{ id: 'x', target: 'drachmas', percent: 80 }] as const;
    expect(costOf(cheaper, TEST_RULES, plan)).toEqual({
      materials: [{ itemId: 'wood', quantity: 2 }],
      drachmas: 8,
    });
  });

  it('are what is paid, and limit what returns', () => {
    const context = { costMultipliers: materialsAt(50) };
    const result = ran(rolling(begin(), ROLLS.failure), craft('tongs'), context);
    // Paid 2 instead of 4, and got back half of that.
    expect(woodOf(result)).toBe(19);
  });

  it('reject multipliers that repeat or are not percentages', () => {
    const [one] = materialsAt(50);
    if (!one) throw new Error('One');
    expect(() => costOf([one, one])).toThrow('Repeated cost multiplier');
    expect(() => costOf(materialsAt(-1))).toThrow(RangeError);
  });

  it('come with chances that count the modifiers of the session once', () => {
    const { session } = begin();
    const chances = (rules = TEST_RULES) =>
      previewConstruction(session, 'a', recipe, rules, CONTEXT).probabilities.fullSuccess;
    expect(chances()).toBe(0.5);
    const blessed = {
      ...RULES,
      modifiersOf: () => [
        {
          id: 'divine:favor',
          source: 'divine-favor',
          target: { type: 'skill', id: 'smithing' },
          value: 2,
        } as const,
      ],
    };
    expect(chances({ ...TEST_RULES, session: blessed })).toBe(0.6);
  });
});

describe('crafting that takes time', () => {
  it('needs a session in each round, and pays once', () => {
    const first = ran(begin(), craft('planks'));
    expect(first.state.projects).toMatchObject([{ projectId: 'project-1', sessions: 1 }]);
    expect(first.events.map(({ type }) => type)).toEqual([
      'action-points-spent',
      'cost-paid',
      'construction-started',
      'construction-advanced',
    ]);
    expect(refused(first, continueWork('project-1')).reason).toBe('round-limit-reached');
    const second = ran(nextRound(first), continueWork('project-1'));
    const third = ran(rolling(nextRound(second), ROLLS.success), continueWork('project-1'));
    expect([first, second, third].map(woodOf)).toEqual([19, 19, 19]);
    expect(itemsOf(third)).toHaveLength(1);
    expect(refused(nextRound(third), continueWork('project-1')).reason).toBe('unknown-project');
  });

  it('is only for whoever began, and can be canceled', () => {
    const game = give(begin().session, materials);
    const started = ran({ ...begin(), session: game }, { ...craft('planks') });
    const [project] = started.state.projects;
    if (project?.task.kind !== 'crafting') throw new Error('Expected crafting');
    const ofOther = { ...project, task: { ...project.task, crafterId: 'b' } };
    const state = { ...started.state, projects: [ofOther] };
    expect(refused({ ...started, state }, cancel('project-1')).reason).toBe('not-the-crafter');

    const canceled = ran(started, cancel('project-1'));
    expect(canceled.state.projects).toEqual([]);
    // Half of 1 is nothing.
    expect(woodOf(canceled)).toBe(woodOf(started));
  });
});
