import { describe, expect, it } from 'vitest';

import {
  createConstructionState,
  createRandomStream,
  deserializeConstructionState,
  deserializeSession,
  serializeConstructionState,
  serializeSession,
  type ConstructionCommand,
  type ConstructionEvent,
} from '../../src/index.js';
import { jsonCopy } from '../characters/helpers.js';
import { RULES, stack } from '../session/helpers.js';
import {
  begin,
  build,
  buildInField,
  continueWork,
  craft,
  give,
  lifecycle,
  nextRound,
  ran,
  rolling,
  ROLLS,
  run,
  TEST_RULES,
  upgrade,
  withBuilt,
  type Game,
} from './helpers.js';

function reload({ state, session }: Game): Game {
  const restored = deserializeSession(jsonCopy(serializeSession(session)), RULES);
  const data = jsonCopy(serializeConstructionState(state));
  return {
    session: restored,
    state: deserializeConstructionState(data, restored, TEST_RULES),
  };
}

/** Buildings, an upgrade, crafting and a new building in progress, and something ruled out. */
function busy(): Game {
  const built = withBuilt(begin(), build('wall', 'edge'), buildInField('bridge'));
  const failed = nextRound(ran(rolling(built, 1), build('forge', 'hill')));
  const context = { facilities: ['forge'] };
  const upgrading = ran(rolling(failed, ROLLS['partial-success']), upgrade('building-1'), context);
  const crafting = nextRound(ran(upgrading, craft('planks')));
  const session = give(crafting.session, [stack('wood', 10)]);
  return ran({ ...crafting, session }, build('slow-forge', 'square'));
}

it('starts empty, with its own generator', () => {
  const state = createConstructionState('seed');
  expect(state.random).toEqual(createRandomStream('seed', ['construction']).serialize());
  expect(reload({ ...begin(), state }).state).toEqual(state);
});

it('restores everything', () => {
  const game = busy();
  expect(game.state).toMatchObject({
    buildings: [{ definitionId: 'wall' }, { definitionId: 'bridge' }],
    projects: [{ task: { level: 2 } }, { task: { kind: 'crafting' } }, { task: { level: 1 } }],
    blocked: [{ definitionId: 'forge' }],
  });
  expect(reload(game).state).toEqual(game.state);
});

it('continues as if nothing had been saved, without paying or publishing again', () => {
  const commands: readonly ConstructionCommand[] = [
    continueWork('project-6'),
    continueWork('project-5'),
    craft('tongs'),
  ];
  const playOn = (game: Game, save: boolean) => {
    const events: (readonly ConstructionEvent[])[] = [];
    let current = rolling(game, ROLLS.success);
    for (const command of commands) {
      if (save) current = reload(current);
      const result = ran(current, command);
      events.push(result.events);
      current = nextRound(result);
    }
    return { events, state: current.state, session: serializeSession(current.session) };
  };
  const [plain, saved] = [playOn(busy(), false), playOn(busy(), true)];
  expect(saved).toEqual(plain);
  expect(playOn(busy(), false)).toEqual(plain);
  const [first] = plain.events;
  if (!first) throw new Error('Nothing happened');
  expect(lifecycle(first)).toHaveLength(1);
  expect(first.map(({ type }) => type)).not.toContain('cost-paid');
});

describe('a refusal', () => {
  it('changes nothing, and no generator', () => {
    const { state, session } = begin(3);
    const before = jsonCopy([serializeConstructionState(state), serializeSession(session)]);
    expect(Object.keys(run({ state, session }, craft('tongs')))).toEqual([
      'ok',
      'reason',
      'failures',
    ]);
    expect(jsonCopy([serializeConstructionState(state), serializeSession(session)])).toEqual(
      before,
    );
  });
});

describe('invalid data', () => {
  const { state, session } = busy();
  const [wall, bridge] = state.buildings;
  const [upgrading, crafting, building] = state.projects;
  if (!wall || !bridge || !upgrading || !crafting || !building) throw new Error('Incomplete');
  const temple = { ...wall, definitionId: 'temple-of-zeus' };
  const at = (siteId: string) => ({ kind: 'settlement', siteId });

  it.each<[string, object]>([
    ['another version', { version: 2 }],
    ['no buildings', { buildings: undefined }],
    ['an unknown building', { buildings: [{ ...wall, definitionId: 'x' }], projects: [] }],
    ['an unknown level', { buildings: [{ ...wall, level: 3 }], projects: [] }],
    ['an unknown site', { buildings: [{ ...wall, place: at('x') }], projects: [] }],
    ['a site of another category', { buildings: [{ ...temple, place: at('edge') }], projects: [] }],
    ['a tile that does not exist', { buildings: [{ ...bridge, place: { kind: 'field' } }] }],
    ['two buildings on one site', { buildings: [wall, { ...wall, buildingId: 'building-2' }] }],
    ['a building twice', { buildings: [wall, wall], projects: [] }],
    [
      'two temples',
      {
        buildings: [
          { ...temple, place: at('hill') },
          { ...temple, buildingId: 'building-2', place: at('square') },
        ],
        projects: [],
      },
    ],
    ['an identifier that will be used again', { projectCount: 1 }],
    ['an upgrade of nothing', { buildings: [bridge] }],
    ['a project twice', { projects: [crafting, crafting] }],
    ['a finished project', { projects: [{ ...building, sessions: 2 }] }],
    ['work in the future', { projects: [{ ...crafting, lastWork: { round: 99, sessions: 1 } }] }],
    [
      'a crafter who does not exist',
      { projects: [{ ...crafting, task: { ...crafting.task, crafterId: 'z' } }] },
    ],
    [
      'a negative payment',
      { projects: [{ ...crafting, paid: [{ itemId: 'wood', quantity: -1 }] }] },
    ],
    ['an unknown recipe', { blocked: [{ kind: 'crafting', recipeId: 'x' }] }],
  ])('rejects %s', (_, changed) => {
    const data = { ...serializeConstructionState(state), ...changed };
    expect(() => deserializeConstructionState(jsonCopy(data), session, TEST_RULES)).toThrow(
      RangeError,
    );
  });

  it('rejects a generator of another kind', () => {
    const data = { ...serializeConstructionState(state), random: null };
    expect(() => deserializeConstructionState(data, session, TEST_RULES)).toThrow(TypeError);
  });
});
