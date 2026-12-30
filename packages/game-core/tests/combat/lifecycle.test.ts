import { describe, expect, it } from 'vitest';

import {
  applyCombatRequest,
  combatEffectIds,
  createCombatCatalog,
  createRandomStream,
  executeCombatCommand,
  parseIntegrationMessage,
  refreshCombat,
  startCombat,
  suspendSession,
  withdrawFromCombat,
  type ChangeHealthRequest,
  type CombatArenaDefinition,
  type CombatDefinitions,
} from '../../src/index.js';
import { startCombatRequest } from '../integration/fixtures.js';
import { done } from '../session/helpers.js';
import {
  armedSession,
  BANDIT,
  begin,
  command,
  CONTEXT,
  contextWith,
  DEFINITIONS,
  effectsFrom,
  eventsOf,
  healthOf,
  ok,
  refused,
  turnOf,
} from './helpers.js';

const damage = (participantId: string, amount: number): ChangeHealthRequest => ({
  type: 'change-health',
  subject: { kind: 'enemy', combatId: 'combat-1', participantId },
  amount,
  cause: { system: 'effects', id: 'burning-1' },
});

describe('starting', () => {
  it('creates a combat from the shared request, and leaves the session alone', () => {
    const session = armedSession();
    const result = begin(CONTEXT, session);
    const { state } = result;
    expect(result.session).toBe(session);
    expect(state).toMatchObject({
      combatId: 'combat-1',
      cause: startCombatRequest.cause,
      arenaId: 'test-arena',
      characterIds: ['a', 'b'],
      enemies: [
        { participantId: 'enemy-1', definitionId: 'test-bandit', health: 12 },
        { participantId: 'enemy-2', definitionId: 'test-bandit', health: 12 },
      ],
      positions: { a: { q: -1, r: 0 }, b: { q: -1, r: 1 }, 'enemy-1': { q: 1, r: 0 } },
      outcome: null,
    });
    // Overworld positions are something else, and health is not copied.
    expect(session.positions.a).toEqual({ q: 0, r: 0 });
    expect(JSON.stringify(state.characterIds)).not.toContain('health');
    expect(result.events.map(({ type }) => type)).toEqual([
      'combat-started',
      'initiative-resolved',
    ]);
    expect(result.requests).toEqual([]);
  });

  it('works while exploration is suspended by the coordinator', () => {
    const { session } = done(suspendSession(armedSession(), 'combat-1'));
    const both = turnOf('a', begin(CONTEXT, session));
    expect(both.session.turns).toEqual(session.turns);
  });

  it.each([
    [1, 1],
    [1, 3],
    [4, 1],
    [4, 3],
  ])('takes %i characters and %i enemies', (characters, enemies) => {
    const request = {
      ...startCombatRequest,
      characterIds: ['a', 'b', 'c', 'd'].slice(0, characters),
      enemies: Array.from({ length: enemies }, (_, index) => ({
        participantId: `foe-${index}`,
        definitionId: BANDIT.id,
      })),
    };
    const { state } = ok(startCombat(armedSession(), request, CONTEXT));
    expect(state.turns.participants).toHaveLength(characters + enemies);
    expect(new Set(Object.values(state.positions).map(({ q, r }) => `${q},${r}`)).size).toBe(
      characters + enemies,
    );
  });

  it('rolls initiative once, from a stream of its own', () => {
    const session = armedSession();
    const first = begin(CONTEXT, session);
    expect(begin(CONTEXT, session).state).toEqual(first.state);
    const other = ok(
      startCombat(session, { ...startCombatRequest, combatId: 'combat-2' }, CONTEXT),
    );
    expect(other.state.random).not.toEqual(first.state.random);

    const stream = createRandomStream(session.seed, ['combat', 'combat-1']);
    const rolls = ['a', 'b', 'enemy-1', 'enemy-2'].map((id) => [id, stream.nextInt(1, 20)]);
    const { entries } = first.state.turns.initiative;
    expect(
      Object.fromEntries(entries.map(({ participantId, roll }) => [participantId, roll.total])),
    ).toEqual(Object.fromEntries(rolls));
    expect(first.state.random).toEqual(stream.serialize());

    const later = turnOf('b', turnOf('a', first));
    expect(later.state.turns.initiative).toEqual(first.state.turns.initiative);
  });

  it.each([
    ['characters-first', ['a', 'b', 'enemy-1', 'enemy-2']],
    ['enemies-first', ['enemy-1', 'enemy-2', 'a', 'b']],
  ] as const)('breaks ties with %s', (ties, order) => {
    const policy = { id: 'always-1', dice: { count: 1, sides: 1 } };
    const { state } = begin(contextWith({ rules: { initiative: { policy, ties } } }));
    expect(state.turns.participants.map(({ participantId }) => participantId)).toEqual(order);
  });

  it('breaks ties with the highest modifier', () => {
    // Totals are 3 for everyone: 1 + 2, or 3 + 0.
    const quick = { ...BANDIT, initiativeModifier: 2 };
    const context = contextWith({
      definitions: { enemies: [quick] },
      rules: {
        initiative: {
          policy: { id: 'one', dice: { count: 1, sides: 1 } },
          ties: 'highest-modifier',
        },
      },
      effects: effectsFrom({
        'enemy-1': {
          modifiers: [
            {
              id: 'slow',
              source: 'status-effect',
              target: { type: 'statistic', id: 'initiativeModifier' },
              value: -2,
            },
          ],
        },
      }),
    });
    const { state } = begin(context);
    expect(state.turns.participants.map(({ participantId }) => participantId)).toEqual([
      'enemy-2',
      'a',
      'b',
      'enemy-1',
    ]);
  });

  it('leaves out who cannot fight, and refuses when nobody can', () => {
    const one = contextWith({ effects: effectsFrom({ a: { condition: 'downed' } }) });
    expect(begin(one).state.turns.participants).toContainEqual({
      participantId: 'a',
      eligible: false,
    });
    const downed = { condition: 'downed' } as const;
    const nobody = contextWith({ effects: effectsFrom({ a: downed, b: downed }) });
    expect(refused(startCombat(armedSession(), startCombatRequest, nobody))).toBe(
      'nobody-able-to-fight',
    );
  });

  it.each([
    ['arena', { arenaId: 'nowhere' }],
    ['enemy', { enemies: [{ participantId: 'x', definitionId: 'hydra' }] }],
    ['character', { characterIds: ['stranger'] }],
    ['enemy that is a character', { enemies: [{ participantId: 'c', definitionId: BANDIT.id }] }],
    [
      'number of places',
      {
        enemies: ['1', '2', '3', '4'].map((participantId) => ({
          participantId,
          definitionId: BANDIT.id,
        })),
      },
    ],
    ['identifier', { combatId: 'x'.repeat(81) }],
  ])('throws for a wrong %s', (_, change) => {
    expect(() =>
      startCombat(armedSession(), { ...startCombatRequest, ...change }, CONTEXT),
    ).toThrow();
  });
});

describe('definitions', () => {
  const arena = DEFINITIONS.arenas[0] as CombatArenaDefinition;
  const [pinch] = DEFINITIONS.abilities;
  if (!pinch) throw new Error('No ability');

  it.each<[string, Partial<CombatDefinitions>]>([
    ['a spawn outside', { arenas: [{ ...arena, enemySpawns: [{ q: 9, r: 9 }] }] }],
    ['a shared spawn', { arenas: [{ ...arena, enemySpawns: arena.characterSpawns }] }],
    [
      'a spawn on a rock',
      { arenas: [{ ...arena, tiles: arena.tiles.map((t) => ({ ...t, traversable: false })) }] },
    ],
    [
      'a cost with a fraction',
      { arenas: [{ ...arena, tiles: arena.tiles.map((t) => ({ ...t, movementCost: 0.5 })) }] },
    ],
    [
      'a feature with an unknown ability',
      {
        arenas: [{ ...arena, features: [{ id: 'x', coordinate: { q: 0, r: 0 }, abilityId: 'y' }] }],
      },
    ],
    ['an ability twice', { abilities: [...DEFINITIONS.abilities, pinch] }],
    ['an unknown ability', { universalAbilityIds: ['fly'] }],
    ['an enemy that makes skill checks', { enemies: [{ ...BANDIT, abilityIds: ['riddle'] }] }],
    ['an enemy without health', { enemies: [{ ...BANDIT, maximumHealth: 0 }] }],
    [
      'a range that is empty',
      {
        abilities: [
          { ...pinch, targeting: { ...pinch.targeting, range: { minimum: 2, maximum: 1 } } },
        ],
      },
    ],
  ])('rejects %s', (_, change) => {
    expect(() => createCombatCatalog({ ...DEFINITIONS, ...change })).toThrow(RangeError);
  });

  it('lists the effects that the effects system has to know', () => {
    expect(combatEffectIds(CONTEXT.catalog)).toEqual([
      'test-burning',
      'test-dazed',
      'test-guarded',
      'test-oiled',
      'test-weakened',
    ]);
  });
});

describe('rounds and turns', () => {
  it('counts rounds on its own clock, and passes turn events on unchanged', () => {
    const start = begin();
    const round = ok(command(start, { type: 'begin-round' }));
    expect(round.events).toEqual([{ type: 'round-started', context: 'combat', round: 1 }]);
    expect(round.session.revision).toBe(start.session.revision + 1);
    expect(refused(command(round, { type: 'begin-round' }))).toBe('round-in-progress');

    const second = turnOf(
      'a',
      ok(command(turnOf('a', round), { type: 'end-turn', characterId: 'a' })),
    );
    expect(second.state.turns).toMatchObject({ round: 2, clock: { elapsedRounds: 1 } });
  });

  it('gives fixed budgets, changed by statistics and effects', () => {
    // The tongs give one more movement point.
    expect(turnOf('a').state.turns.phase).toMatchObject({
      budgets: { movement: { capacity: 4 }, action: { capacity: 2 } },
    });
    const context = contextWith({ effects: effectsFrom({ a: { canMove: false } }) });
    expect(turnOf('a', begin(context), context).state.turns.phase).toMatchObject({
      budgets: { movement: { capacity: 0 }, action: { capacity: 2 } },
    });
  });

  it('only obeys the player of the character, in their turn, once', () => {
    const both = turnOf('a', begin(CONTEXT, armedSession(['ana', 'bo'])));
    const owner = both.session.ownership.owners.a ?? '';
    const end = { type: 'end-turn', characterId: 'a' } as const;
    expect(refused(command(both, end, CONTEXT, owner === 'ana' ? 'bo' : 'ana'))).toBe(
      'not-controlled-by-player',
    );
    expect(refused(command(both, end, CONTEXT, 'eve'))).toBe('unknown-player');
    expect(refused(command(both, { type: 'start-turn', characterId: 'a' }, CONTEXT, owner))).toBe(
      'turn-already-started',
    );
    const ownerOf = (id: string) => both.session.ownership.owners[id] ?? '';
    expect(refused(command(both, { ...end, characterId: 'b' }, CONTEXT, ownerOf('b')))).toBe(
      'not-current-participant',
    );
    expect(refused(command(both, { ...end, characterId: 'c' }, CONTEXT, ownerOf('c')))).toBe(
      'unknown-participant',
    );
    expect(refused(command(both, { type: 'advance-enemy' }, CONTEXT, owner))).toBe('not-an-enemy');
    // The same command twice: the second one names an old revision.
    const { session } = ok(command(both, end, CONTEXT, owner));
    const late = { playerId: owner, expectedRevision: both.session.revision };
    expect(refused(executeCombatCommand(session, both.state, end, late, CONTEXT))).toBe(
      'stale-command',
    );
  });

  it('skips who falls, and lets them return', () => {
    const both = turnOf('a');
    const downed = contextWith({ effects: effectsFrom({ a: { condition: 'downed' } }) });
    const fallen = ok(refreshCombat(both.session, both.state, downed));
    // The turn ends by itself, because nobody else can end it.
    expect(fallen.events.map(({ type }) => type).slice(0, 2)).toEqual([
      'eligibility-changed',
      'turn-ended',
    ]);
    const back = ok(refreshCombat(fallen.session, fallen.state, CONTEXT));
    expect(back.events).toEqual([
      expect.objectContaining({ type: 'eligibility-changed', participantId: 'a', eligible: true }),
    ]);
    expect(ok(refreshCombat(back.session, back.state, CONTEXT)).events).toEqual([]);
  });
});

describe('health of enemies, and the end', () => {
  it('takes final damage without armor or resistances', () => {
    const both = begin();
    const result = ok(applyCombatRequest(both.session, both.state, damage('enemy-1', -5), CONTEXT));
    expect(healthOf(result, 'enemy-1')).toBe(7);
    expect(result.events).toEqual([
      {
        type: 'enemy-health-changed',
        participantId: 'enemy-1',
        from: 12,
        to: 7,
        reason: 'effects:burning-1',
      },
    ]);
    const healed = ok(
      applyCombatRequest(result.session, result.state, damage('enemy-1', 50), CONTEXT),
    );
    expect(healthOf(healed, 'enemy-1')).toBe(12);
  });

  it('rejects requests about others', () => {
    const { session, state } = begin();
    const send = (subject: ChangeHealthRequest['subject']) => () =>
      applyCombatRequest(session, state, { ...damage('enemy-1', -1), subject }, CONTEXT);
    expect(send({ kind: 'character', characterId: 'a' })).toThrow(RangeError);
    expect(send({ kind: 'enemy', combatId: 'other', participantId: 'enemy-1' })).toThrow(
      RangeError,
    );
    expect(send({ kind: 'enemy', combatId: 'combat-1', participantId: 'x' })).toThrow(RangeError);
    expect(send({ kind: 'enemy', combatId: 'combat-1', participantId: 'a' })).toThrow(RangeError);
  });

  it('ends with a victory, and says so exactly once', () => {
    const both = begin();
    const one = ok(applyCombatRequest(both.session, both.state, damage('enemy-1', -99), CONTEXT));
    expect(eventsOf(one, 'enemy-defeated')).toHaveLength(1);
    expect(one.state.outcome).toBeNull();
    // A defeated enemy stays defeated.
    const raised = ok(applyCombatRequest(one.session, one.state, damage('enemy-1', 5), CONTEXT));
    expect(healthOf(raised, 'enemy-1')).toBe(0);

    const two = ok(applyCombatRequest(one.session, one.state, damage('enemy-2', -99), CONTEXT));
    const [ended] = eventsOf(two, 'combat-ended');
    expect(two.events.at(-1)).toEqual({
      type: 'combat-ended',
      combatId: 'combat-1',
      cause: startCombatRequest.cause,
      outcome: 'victory',
      rounds: 0,
      characterIds: ['a', 'b'],
      defeatedEnemyIds: ['enemy-1', 'enemy-2'],
    });
    expect(parseIntegrationMessage(ended)).toEqual(ended);

    for (const again of [
      refreshCombat(two.session, two.state, CONTEXT),
      applyCombatRequest(two.session, two.state, damage('enemy-2', -1), CONTEXT),
    ]) {
      expect(ok(again)).toMatchObject({ events: [], requests: [], state: two.state });
    }
    expect(refused(command(two, { type: 'begin-round' }))).toBe('combat-over');
    expect(refused(command(two, { type: 'advance-enemy' }))).toBe('combat-over');
    expect(refused(withdrawFromCombat(two.session, two.state, CONTEXT))).toBe('combat-over');
  });

  it('is lost when no character can go on, whether downed or incapacitated', () => {
    const { session, state } = begin();
    const context = contextWith({
      effects: effectsFrom({ a: { condition: 'downed' }, b: { condition: 'incapacitated' } }),
    });
    const lost = ok(refreshCombat(session, state, context));
    expect(eventsOf(lost, 'combat-ended')).toMatchObject([
      { outcome: 'defeat', defeatedEnemyIds: [] },
    ]);
    expect(ok(refreshCombat(session, state, CONTEXT)).state.outcome).toBeNull();
  });

  it('can be left when somebody else decides so', () => {
    const { session, state } = begin();
    const left = ok(withdrawFromCombat(session, state, CONTEXT));
    expect(left.events).toMatchObject([{ type: 'combat-ended', outcome: 'withdrawal' }]);
    expect(ok(refreshCombat(left.session, left.state, CONTEXT)).events).toEqual([]);
  });
});
