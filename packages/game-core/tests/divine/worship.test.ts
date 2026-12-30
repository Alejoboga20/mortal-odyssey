import { describe, expect, it } from 'vitest';

import {
  changeFavor,
  characterStatistics,
  createDivineState,
  describeDivine,
  divineModifiers,
  executeDivineCommand,
  serializeSession,
  type DivineCommand,
  type DivinePlace,
} from '../../src/index.js';
import { jsonCopy } from '../characters/helpers.js';
import { combatEnded, sideMilestone, templeCompleted } from '../integration/fixtures.js';
import { createTestSession, RIVER, RULES } from '../session/helpers.js';
import {
  abandon,
  after,
  carryOut,
  CATALOG,
  command,
  completed,
  createWorld,
  granted,
  react,
  SANCTUARY,
  withFavor,
  type World,
} from './helpers.js';

const choose = (deityId: string): DivineCommand => ({
  type: 'choose-patron',
  characterId: 'a',
  deityId,
});
const offer = (offeringId: string): DivineCommand => ({
  type: 'make-offering',
  characterId: 'a',
  offeringId,
});
const ask = (interventionId: string, targetCharacterId?: string): DivineCommand => ({
  type: 'request-intervention',
  characterId: 'a',
  interventionId,
  ...(targetCharacterId !== undefined && { targetCharacterId }),
});

/** Refused for this reason, without touching anything. */
function expectRefusal(
  world: World,
  wanted: DivineCommand,
  reason: string,
  places?: readonly DivinePlace[],
) {
  const snapshot = () => jsonCopy([world.state, serializeSession(world.session)]);
  const before = snapshot();
  const result = command(world, wanted, places);
  expect(result).toMatchObject({ ok: false, reason });
  expect(result).not.toHaveProperty('state');
  expect(snapshot()).toEqual(before);
}

describe('patrons', () => {
  it('belong to each character, whatever their profession or the temple is', () => {
    const { state } = createWorld({ patrons: { a: 'sky', b: 'war' } });
    expect(state.patrons).toEqual({
      a: { deityId: 'sky', favor: 20 },
      b: { deityId: 'war', favor: 20 },
      c: null,
      d: null,
    });
    expect(() => createWorld({ patrons: { x: 'sky' } })).toThrow(RangeError);
    expect(() => createWorld({ patrons: { a: 'moon' } })).toThrow(RangeError);
  });

  it('can be found during the campaign', () => {
    const world = createWorld({});
    expectRefusal(world, choose('sky'), 'not-at-divine-place');
    expectRefusal(world, choose('forge'), 'not-at-divine-place', [SANCTUARY]);
    const { state, session, events } = granted(command(world, choose('sky'), [SANCTUARY]));
    expect(state.patrons.a).toEqual({ deityId: 'sky', favor: 20 });
    expect(events.at(-1)).toEqual({
      type: 'patron-changed',
      characterId: 'a',
      from: null,
      to: 'sky',
      favor: 20,
    });
    expect(session.revision).toBe(world.session.revision + 1);
  });

  it('are changed at the price of all favor, and not twice for free favor', () => {
    const world = withFavor(createWorld(), 80);
    const forge: DivinePlace = { kind: 'sanctuary', deityId: 'forge' };
    expectRefusal(world, choose('sky'), 'already-patron', [SANCTUARY]);
    const changed = granted(command(world, choose('forge'), [forge]));
    expect(changed.state.patrons.a).toEqual({ deityId: 'forge', favor: 5 });
    expect(divineModifiers(changed.state, CATALOG)('a')).toEqual([]);
    const back = granted(command(changed, choose('sky'), [SANCTUARY]));
    expect(back.state.patrons.a).toEqual({ deityId: 'sky', favor: 5 });
  });

  it('may have to be unlocked by the story first', () => {
    const world = createWorld();
    const place: DivinePlace = { kind: 'sanctuary', deityId: 'war' };
    expectRefusal(world, choose('war'), 'opportunity-locked', [place]);
    const unlocked = react(world, sideMilestone);
    expect(granted(command(unlocked, choose('war'), [place])).state.patrons.a?.deityId).toBe('war');
  });

  it('obey the rules of turns and players', () => {
    const world = createWorld();
    expectRefusal(world, { ...choose('forge'), characterId: 'b' }, 'not-current-participant');
    expectRefusal(world, { ...choose('forge'), characterId: 'x' }, 'unknown-character');
    expectRefusal(world, choose('moon'), 'unknown-deity');
    expect(() => command(world, { type: 'pray', characterId: 'a' } as never)).toThrow(RangeError);
  });
});

describe('favor', () => {
  const change = (world: World, amount: number, changeId = 'choice-1', characterId = 'a') =>
    changeFavor(
      world.state,
      world.session,
      { changeId, characterId, deityId: 'sky', amount },
      CATALOG,
    );

  it('stays within its limits', () => {
    const world = createWorld();
    expect(change(world, 500).state.patrons.a?.favor).toBe(100);
    expect(change(world, -500).state.patrons.a?.favor).toBe(0);
    for (const amount of [0.5, NaN, Infinity]) {
      expect(() => change(world, amount)).toThrow(RangeError);
    }
  });

  it('changes once for each decision', () => {
    const once = change(createWorld(), 10);
    expect(once.events).toEqual([
      {
        type: 'favor-changed',
        characterId: 'a',
        deityId: 'sky',
        from: 20,
        to: 30,
        reason: 'change:choice-1',
      },
    ]);
    const twice = change(once, 10);
    expect(twice.state).toBe(once.state);
    expect(twice.events).toEqual([]);
  });

  it('does not exist with a god who is not the patron', () => {
    expect(change(createWorld(), 10, 'choice-1', 'b').state.patrons.b).toBeNull();
  });

  it('gives the benefits of every threshold reached, and takes them back', () => {
    const idsAt = (favor: number) =>
      divineModifiers(withFavor(createWorld(), favor).state, CATALOG)('a').map(({ id }) => id);
    expect(idsAt(24)).toEqual([]);
    expect(idsAt(25)).toEqual(['divine:favor:sky:25:0', 'divine:favor:sky:25:1']);
    expect(idsAt(50)).toHaveLength(3);
    const spent = granted(command(withFavor(createWorld(), 50), ask('shield')));
    expect(spent.state.patrons.a?.favor).toBe(40);
    expect(divineModifiers(spent.state, CATALOG)('a')).toHaveLength(2);
  });

  it('does not fade with time', () => {
    const world = after(createWorld(), 100);
    const event = {
      type: 'clock-advanced',
      clock: 'world',
      from: 0,
      to: 100,
      reason: 'x',
    } as const;
    expect(react(world, event).state).toBe(world.state);
  });
});

describe('offerings', () => {
  it('are paid and give favor', () => {
    const { session, state, events, requests } = granted(
      command(createWorld(), offer('wood-for-sky'), [SANCTUARY]),
    );
    expect(state.patrons.a?.favor).toBe(30);
    expect(session.inventories.a).toMatchObject({ drachmas: 7 });
    expect(events.map(({ type }) => type)).toEqual([
      'action-points-spent',
      'cost-paid',
      'offering-made',
      'favor-changed',
    ]);
    expect(requests).toEqual([]);
  });

  it('are refused without a place, a patron, money or a definition', () => {
    const world = createWorld();
    const wood = offer('wood-for-sky');
    expectRefusal(world, wood, 'not-at-divine-place');
    expectRefusal(world, wood, 'not-at-divine-place', [{ kind: 'sanctuary', deityId: 'war' }]);
    expectRefusal(createWorld({}), wood, 'not-patron', [SANCTUARY]);
    expectRefusal(world, offer('gold'), 'unknown-offering');
    expectRefusal(world, offer('secret-of-sky'), 'opportunity-locked');
    expectRefusal(withFavor(world, 100), wood, 'favor-at-maximum', [SANCTUARY]);
    const poor = {
      ...world,
      session: {
        ...world.session,
        inventories: {
          ...world.session.inventories,
          a: { characterId: 'a', slots: [], equipment: {}, drachmas: 9 },
        },
      },
    };
    expectRefusal(poor, wood, 'inventory', [SANCTUARY]);
  });

  it('count a temple only while the settlement is dedicated to the god', () => {
    const temple: DivinePlace = { kind: 'temple', deityId: 'sky' };
    const world = createWorld();
    expectRefusal(world, offer('wood-for-sky'), 'not-at-divine-place', [temple]);
    const dedicated = react(world, completed('sky'));
    expect(command(dedicated, offer('wood-for-sky'), [temple]).ok).toBe(true);
  });

  it('are limited in a number of rounds', () => {
    const first = granted(command(createWorld(), offer('wood-for-sky'), [SANCTUARY]));
    expectRefusal(first, offer('wood-for-sky'), 'divine-limit-reached', [SANCTUARY]);
    expectRefusal(after(first, 1), offer('wood-for-sky'), 'divine-limit-reached', [SANCTUARY]);
    const later = granted(command(after(first, 2), offer('wood-for-sky'), [SANCTUARY]));
    expect(later.state.uses).toEqual([
      { characterId: 'a', kind: 'offering', definitionId: 'wood-for-sky', rounds: [2] },
    ]);
  });

  it('can depend on a check, which uses the generator of the session', () => {
    const world = createWorld();
    const { session, state, events } = granted(command(world, offer('song-for-sky')));
    const made = events.find((event) => event.type === 'offering-made');
    expect(state.patrons.a?.favor).toBe(made?.outcome === 'success' ? 27 : 20);
    expect(session.random.checks).not.toEqual(world.session.random.checks);
    expect(state.random).toEqual(world.state.random);
    // Limited for the whole campaign.
    const second = granted(command({ session, state }, offer('song-for-sky')));
    expectRefusal(after(second, 1000), offer('song-for-sky'), 'divine-limit-reached');
  });

  it('happen once for each command', () => {
    const world = createWorld();
    const { state, session } = granted(command(world, offer('song-for-sky')));
    const repeated = executeDivineCommand(state, session, offer('song-for-sky'), {
      authority: { playerId: 'ana', expectedRevision: world.session.revision },
      rules: RULES,
      catalog: CATALOG,
      places: [],
    });
    expect(repeated).toEqual({ ok: false, reason: 'stale-command' });
  });
});

describe('interventions', () => {
  it('spend favor and ask for temporary effects, not for modifiers', () => {
    const world = createWorld();
    const { state, session, requests } = granted(command(world, ask('shield')));
    const cause = { system: 'divine', id: 'intervention:1' };
    expect(state.patrons.a?.favor).toBe(10);
    expect(requests).toHaveLength(4);
    expect(requests[1]).toEqual({
      type: 'apply-effect',
      effectId: 'divine:intervention:1:0:1',
      definitionId: 'test-shield',
      subject: { kind: 'character', characterId: 'b' },
      cause,
      duration: { clock: 'world', rounds: 2 },
    });
    expect(divineModifiers(state, CATALOG)('b')).toEqual([]);

    const again = granted(command({ state, session }, ask('shield')));
    const ids = [...requests, ...again.requests].map((each) => 'effectId' in each && each.effectId);
    expect(new Set(ids).size).toBe(8);
  });

  it('count each benefit once in the numbers of a character', () => {
    const blessed = react(withFavor(createWorld(), 40), completed('sky'));
    const { state, session, requests } = granted(command(blessed, ask('shield')));
    const { effects } = carryOut(session, requests);
    const provided = effects.project().modifiersOf;
    const statistics = characterStatistics(session, 'a', {
      ...RULES,
      modifiersOf: (id) => [...provided(id), ...divineModifiers(state, CATALOG)(id)],
    });
    const plain = characterStatistics(session, 'a', RULES);
    // 1 of the threshold at 25 and 2 of the intervention; 1 of the threshold and 3 of the temple.
    expect(statistics.defense - plain.defense).toBe(3);
    expect((statistics.skills.lore ?? 0) - (plain.skills.lore ?? 0)).toBe(4);
  });

  it('heal one character within reach', () => {
    const world = createWorld();
    expectRefusal(world, ask('heal'), 'invalid-target');
    expectRefusal(world, ask('heal', 'x'), 'unknown-character');
    expectRefusal(world, ask('heal', 'd'), 'target-too-far');
    expectRefusal(world, ask('shield', 'b'), 'invalid-target');
    expect(granted(command(world, ask('heal', 'b'))).requests).toEqual([
      {
        type: 'change-health',
        subject: { kind: 'character', characterId: 'b' },
        amount: 5,
        cause: { system: 'divine', id: 'intervention:1' },
      },
    ]);
  });

  it('remove an effect, as often as allowed', () => {
    const cleansed = granted(command(createWorld(), ask('cleanse')));
    expect(cleansed.requests).toMatchObject([
      { type: 'remove-effects', select: { by: 'definition', definitionId: 'test-weakened' } },
    ]);
    expectRefusal(cleansed, ask('cleanse'), 'divine-limit-reached');
  });

  it('change the way only where that is possible', () => {
    const world = createWorld();
    const [request] = granted(command(world, ask('ford'))).requests;
    if (request?.type !== 'change-traversal') throw new Error('No way');
    expect(request).toMatchObject({ effect: { kind: 'open' }, rounds: 1 });
    expect(request.coordinates).toHaveLength(1);
    expect(request.coordinates[0]?.q).toBe(RIVER.q);

    const inland = {
      ...world,
      session: { ...world.session, positions: { ...world.session.positions, a: { q: -2, r: 0 } } },
    };
    expectRefusal(inland, ask('ford'), 'no-suitable-tile');
  });

  it('need enough favor and the right patron', () => {
    expectRefusal(createWorld(), ask('great-shield'), 'insufficient-favor');
    expectRefusal(createWorld({ patrons: { a: 'war' } }), ask('shield'), 'not-patron');
    expectRefusal(createWorld(), ask('miracle'), 'unknown-intervention');
  });
});

describe('events of other systems', () => {
  it('reward the characters of a milestone who follow the god, once', () => {
    const world = createWorld({ patrons: { a: 'sky', b: 'sky' } });
    const rewarded = react(world, sideMilestone);
    expect(rewarded.state.patrons).toMatchObject({ a: { favor: 35 }, b: { favor: 20 } });
    expect(rewarded.state.opportunities.a).toEqual(['sky-secret', 'war-calls']);
    expect(react(rewarded, sideMilestone).state).toBe(rewarded.state);
    expect(react(rewarded, { ...sideMilestone, line: 'main' }).state).toBe(rewarded.state);
    expect(rewarded.session).toBe(world.session);
  });

  it('do nothing when no definition names them', () => {
    const world = createWorld();
    expect(react(world, { ...sideMilestone, milestoneId: 'other' }).state).toBe(world.state);
    expect(react(world, { ...combatEnded, outcome: 'defeat' }).state).toBe(world.state);
  });

  it('reward a victory once, and only those of the right cause', () => {
    const won = react(createWorld(), combatEnded);
    expect(won.state.patrons.a?.favor).toBe(25);
    expect(react(won, combatEnded).state).toBe(won.state);
    const other = {
      ...combatEnded,
      combatId: 'combat-2',
      cause: { system: 'encounters', id: 'another-ambush' },
    } as const;
    expect(react(won, other).state.patrons.a?.favor).toBe(80);
  });
});

it('describes everything that an interface needs', () => {
  const world = abandon(withFavor(createWorld(), 30), 'sky');
  const view = describeDivine(world.state, world.session, CATALOG);
  expect(view.temple).toBeNull();
  expect(view.characters[0]).toMatchObject({
    patronId: 'sky',
    favor: 30,
    thresholds: [
      { favor: 25, isActive: true },
      { favor: 50, isActive: false },
    ],
  });
  expect(
    view.characters[0]?.interventions.map(({ interventionId, unavailable }) => [
      interventionId,
      unavailable,
    ]),
  ).toEqual([
    ['shield', null],
    ['heal', null],
    ['cleanse', null],
    ['ford', null],
    ['great-shield', 'insufficient-favor'],
  ]);
  expect(view.characters[1]).toMatchObject({ patronId: null, favor: null });
  expect(view.wraths).toEqual([
    {
      wrathId: 'wrath:1',
      cause: { system: 'divine', id: 'wrath:1' },
      deityId: 'sky',
      remainingRounds: 4,
      remainingParts: ['effects', 'traversal'],
      effectDefinitionIds: ['test-winds'],
    },
  ]);
});

it('starts with a temple that already stands, when the campaign says so', () => {
  const temple = { buildingId: 'old-temple', definitionId: templeCompleted.definitionId };
  const session = createTestSession();
  expect(createDivineState(session, CATALOG, { temple }).temple).toEqual({
    buildingId: 'old-temple',
    deityId: 'sea',
  });
  expect(() =>
    createDivineState(session, CATALOG, { temple: { ...temple, definitionId: 'forge' } }),
  ).toThrow(RangeError);
});
