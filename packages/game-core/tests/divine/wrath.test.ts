import { describe, expect, it } from 'vitest';

import {
  activeWraths,
  applySessionRequest,
  currentBoard,
  divineCostMultiplier,
  divineModifiers,
  enemyWrathRequests,
  getHexTile,
  parseIntegrationMessage,
  type ApplyEffectRequest,
  type DivineCommand,
  type DivineSuccess,
  type GameSession,
  type IntegrationRequest,
} from '../../src/index.js';
import {
  applyEffect,
  createTestEffects,
  startCombatRequest,
  storm,
  templeCompleted,
  templeDemolished,
} from '../integration/fixtures.js';
import { RIVER, RULES } from '../session/helpers.js';
import {
  abandon,
  after,
  carryOut,
  CATALOG,
  command,
  completed,
  createWorld,
  demolished,
  EFFECTS,
  granted,
  react,
} from './helpers.js';

const appease = (appeasementId: string, wrathId = 'wrath:1'): DivineCommand => ({
  type: 'appease-wrath',
  characterId: 'a',
  appeasementId,
  wrathId,
});
const typesOf = (messages: readonly { readonly type: string }[]) =>
  messages.map(({ type }) => type);
const crafting = ({ state, session }: DivineSuccess) =>
  divineCostMultiplier(state, session, CATALOG, { category: 'crafting', characterId: 'b' })
    .multiplier;

describe('the collective temple', () => {
  it('blesses all four characters, and leaves their patrons alone', () => {
    const world = createWorld({ patrons: { a: 'sky', b: 'war' } });
    const { state, events, requests } = react(world, completed('sky'));
    expect(events).toEqual([{ type: 'temple-dedicated', buildingId: 'sky-1', deityId: 'sky' }]);
    expect(requests).toEqual([]);
    for (const id of ['a', 'b', 'c', 'd']) {
      expect(divineModifiers(state, CATALOG)(id)).toEqual([
        {
          id: 'divine:temple:sky:0',
          source: 'temple-blessing',
          target: { type: 'skill', id: 'lore' },
          value: 3,
        },
      ]);
    }
    expect(state.patrons).toBe(world.state.patrons);
  });

  it('changes nothing with an upgrade or a repeated event', () => {
    const built = react(createWorld(), completed('sky'));
    const upgraded = react(built, { ...completed('sky'), level: 2 });
    expect(upgraded.state).toBe(built.state);
    expect(upgraded.events).toEqual([]);
  });

  it('is the only one', () => {
    const built = react(createWorld(), completed('sky'));
    expect(() => react(built, completed('war'))).toThrow(RangeError);
  });

  it('is not any other building, nor one away from the settlement', () => {
    const world = createWorld();
    const forge = { ...templeCompleted, definitionId: 'forge' };
    const altar = { ...templeCompleted, place: { kind: 'field', coordinate: RIVER } } as const;
    expect(react(world, forge).state).toBe(world.state);
    expect(react(world, altar).state).toBe(world.state);
  });

  it('works with the shared fixtures, for a god without wrath', () => {
    const built = react(createWorld(), templeCompleted);
    expect(built.state.temple).toEqual({ buildingId: 'temple-1', deityId: 'sea' });
    const gone = react(built, templeDemolished);
    expect(gone.state.temple).toBeNull();
    expect(typesOf(gone.events)).toEqual(['temple-abandoned']);
    expect(gone.requests).toEqual([]);
  });
});

describe('wrath', () => {
  it('does not begin without a temple', () => {
    const world = createWorld();
    expect(world.state.wraths).toEqual([]);
    expect(react(world, demolished('sky')).state).toBe(world.state);
  });

  it('follows a demolition: the blessing goes, effects and a storm are asked for', () => {
    const world = createWorld({ patrons: { b: 'sky' } });
    const { state, session, events, requests } = abandon(world, 'sky');
    expect(divineModifiers(state, CATALOG)('a')).toEqual([]);
    expect(state.patrons).toBe(world.state.patrons);
    expect(typesOf(events)).toEqual(['temple-abandoned', 'wrath-started']);
    expect(typesOf(requests)).toEqual([
      ...Array<string>(4).fill('apply-effect'),
      'change-traversal',
      'change-traversal',
    ]);
    // It asks, and does nothing itself.
    expect(session).toBe(world.session);
    const cause = { system: 'divine', id: 'wrath:1' };
    for (const request of requests) {
      expect(parseIntegrationMessage(request)).toEqual(request);
      expect(request.cause).toEqual(cause);
    }
    expect(requests[4]).toMatchObject({ coordinates: storm.coordinates, effect: storm.effect });

    const random = requests[5];
    if (random?.type !== 'change-traversal') throw new Error('No storm');
    expect(random.coordinates).toHaveLength(3);
    for (const coordinate of random.coordinates) {
      expect(getHexTile(session.board, coordinate)?.traversable).toBe(true);
      expect(Object.values(session.positions)).not.toContainEqual(coordinate);
    }
  });

  it('follows the same demolition only once, even if everything is replayed', () => {
    const angry = abandon(createWorld(), 'sky');
    expect(react(angry, demolished('sky')).state).toBe(angry.state);
    expect(react(angry, completed('sky')).state).toBe(angry.state);
  });

  it('blocks an open bridge, which is usable again afterwards', () => {
    const world = createWorld();
    const bridge = {
      type: 'change-traversal',
      changeId: 'bridge',
      cause: { system: 'construction', id: 'bridge' },
      coordinates: [RIVER],
      effect: { kind: 'open' },
      rounds: null,
    } as const;
    const session = applySessionRequest(world.session, bridge, RULES).session;
    const canCross = (at: GameSession) => getHexTile(currentBoard(at), RIVER)?.traversable;
    const angry = abandon({ ...world, session }, 'sky');
    expect(canCross(session)).toBe(true);
    const stormy = { ...angry, session: carryOut(angry.session, angry.requests).session };
    expect(canCross(stormy.session)).toBe(false);
    expect(canCross(after(stormy, 1).session)).toBe(false);
    expect(canCross(after(stormy, 2).session)).toBe(true);
  });

  it('is not ended by another temple, nor by a new one of the same god', () => {
    const angry = abandon(createWorld(), 'sky');
    for (const temple of [completed('war'), completed('sky', 'sky-2')]) {
      const rebuilt = react(angry, temple);
      expect(rebuilt.state.wraths).toEqual(angry.state.wraths);
      expect(rebuilt.requests).toEqual([]);
    }
  });

  it('expires by itself and is then forgotten', () => {
    const angry = abandon(createWorld(), 'sky');
    expect(activeWraths(angry.state, after(angry, 3).session)).toHaveLength(1);
    const later = after(angry, 4);
    expect(activeWraths(later.state, later.session)).toEqual([]);
    const settled = react(later, {
      type: 'clock-advanced',
      clock: 'world',
      from: 3,
      to: 4,
      reason: 'round-completed',
    });
    expect(settled.state.wraths).toEqual([]);
    expect(settled.events).toEqual([
      { type: 'wrath-ended', wrathId: 'wrath:1', deityId: 'sky', reason: 'expired' },
    ]);
    expect(settled.requests).toEqual([]);
  });

  it('of several gods coexists, and of the same one as configured', () => {
    const twice = abandon(abandon(createWorld(), 'forge', 'f-1'), 'forge', 'f-2');
    expect(twice.state.wraths.map(({ id, buildingId }) => [id, buildingId])).toEqual([
      ['wrath:1', 'f-1'],
      ['wrath:2', 'f-2'],
    ]);

    const war = abandon(abandon(twice, 'war', 'w-1'), 'war', 'w-2');
    expect(war.state.wraths.map(({ id }) => id)).toEqual(['wrath:1', 'wrath:2', 'wrath:4']);
    expect(typesOf(war.events)).toEqual(['temple-abandoned', 'wrath-ended', 'wrath-started']);
    expect(war.requests).toEqual([
      {
        type: 'remove-effects',
        select: { by: 'cause', cause: { system: 'divine', id: 'wrath:3' } },
        cause: { system: 'divine', id: 'wrath:4' },
      },
    ]);
  });
});

describe('wrath over enemies', () => {
  it('strengthens those of combats that begin during it, and no character', () => {
    const angry = abandon(createWorld(), 'war');
    expect(angry.requests).toEqual([]);
    const ask = (world: DivineSuccess) =>
      enemyWrathRequests(world.state, world.session, CATALOG, startCombatRequest);
    const requests = ask(after(angry, 1));
    expect(requests).toEqual(
      ['enemy-1', 'enemy-2'].map((participantId) => ({
        type: 'apply-effect',
        effectId: `divine:wrath:1:enemy:0:combat-1:${participantId}`,
        definitionId: 'test-enemy-fury',
        subject: { kind: 'enemy', combatId: 'combat-1', participantId },
        cause: { system: 'divine', id: 'wrath:1' },
        duration: { clock: 'world', rounds: 2 },
      })),
    );
    for (const request of requests) expect(parseIntegrationMessage(request)).toEqual(request);
    expect(ask(after(angry, 1))).toEqual(requests);
    expect(ask(after(angry, 3))).toEqual([]);
    expect(ask(abandon(createWorld(), 'sky'))).toEqual([]);

    const { effects } = carryOut(angry.session, requests);
    const enemy = (requests[0] as ApplyEffectRequest).subject;
    expect(effects.project().effectsOn(enemy).modifiers).toMatchObject([{ value: 2 }]);
    expect(effects.project().modifiersOf('a')).toEqual([]);
  });
});

describe('costs', () => {
  it('are a multiplier with reasons, never a modifier of a character', () => {
    const built = react(createWorld({ patrons: { a: 'forge' } }), completed('forge'));
    expect(crafting(built)).toBe(0.9);
    const ofFollower = divineCostMultiplier(built.state, built.session, CATALOG, {
      category: 'crafting',
      characterId: 'a',
    });
    expect(ofFollower.multiplier).toBe(0.45);
    expect(ofFollower.sources.map(({ id }) => id)).toEqual([
      'divine:favor:forge:10',
      'divine:temple:forge',
    ]);
    expect(
      divineCostMultiplier(built.state, built.session, CATALOG, {
        category: 'construction',
        characterId: 'a',
      }),
    ).toEqual({ multiplier: 1, sources: [] });

    const angry = react(built, demolished('forge'));
    expect(crafting(angry)).toBe(1.25);
    expect(crafting(react(angry, completed('forge', 'forge-2')))).toBe(1.125);
    expect(crafting(after(angry, 2))).toBe(1);
    expect(divineModifiers(angry.state, CATALOG)('a')).toEqual([]);
  });
});

describe('appeasement', () => {
  const others: readonly IntegrationRequest[] = [
    { ...applyEffect, effectId: 'other', cause: { system: 'divine', id: 'intervention:99' } },
    { type: 'change-traversal', rounds: 9, ...bridgeLike('other', { system: 'divine', id: 'x' }) },
  ];

  it('ends one wrath by its cause, and nothing else', () => {
    const angry = abandon(createWorld(), 'sky');
    const world = carryOut(angry.session, [...angry.requests, ...others]);
    const calmed = granted(command({ ...angry, session: world.session }, appease('calm-sky')));
    expect(calmed.state.wraths).toEqual([]);
    expect(calmed.session.inventories.a?.drachmas).toBe(6);
    expect(typesOf(calmed.events).slice(-2)).toEqual(['appeasement-attempted', 'wrath-ended']);
    const { session, effects } = carryOut(calmed.session, calmed.requests, world.effects);
    expect(effects.project().active.map(({ effectId }) => effectId)).toEqual(['other']);
    expect(session.traversalChanges.map(({ changeId }) => changeId)).toEqual(['other']);
  });

  it('can end a part, but not the same one twice', () => {
    const angry = abandon(createWorld(), 'sky');
    const cleared = granted(command(angry, appease('clear-sky')));
    expect(typesOf(cleared.requests)).toEqual(['end-traversal-changes']);
    expect(cleared.state.wraths).toMatchObject([{ id: 'wrath:1', endedParts: ['traversal'] }]);
    expect(command(cleared, appease('clear-sky'))).toEqual({
      ok: false,
      reason: 'nothing-to-appease',
    });
    const calmed = granted(command(cleared, appease('calm-sky')));
    expect(typesOf(calmed.requests)).toEqual(['remove-effects']);
    expect(calmed.state.wraths).toEqual([]);
  });

  it('is refused for a wrath that is over, unknown or of another god', () => {
    const angry = abandon(abandon(createWorld(), 'sky'), 'war');
    const reason = (wanted: DivineCommand, world = angry) => {
      const result = command(world, wanted);
      return result.ok ? null : result.reason;
    };
    expect(reason(appease('calm-sky', 'wrath:2'))).toBe('wrong-appeasement');
    expect(reason(appease('calm-sky', 'wrath:9'))).toBe('unknown-wrath');
    expect(reason(appease('calm-sky'), after(angry, 4))).toBe('unknown-wrath');
    expect(reason(appease('sky-story'))).toBe('unknown-appeasement');
  });

  it('can come from the story, once', () => {
    const forgiven = {
      type: 'quest-milestone-reached',
      questId: 'test-sky-quest',
      milestoneId: 'test-forgiven',
      line: 'main',
      characterIds: ['a'],
    } as const;
    const angry = abandon(abandon(abandon(createWorld(), 'war'), 'sky'), 'sky', 'sky-2');
    const calmed = react(angry, forgiven);
    expect(calmed.state.wraths.map(({ deityId }) => deityId)).toEqual(['war']);
    expect(calmed.requests).toHaveLength(4);
    const again = abandon(calmed, 'sky', 'sky-3');
    expect(react(again, forgiven).state).toBe(again.state);
  });
});

function bridgeLike(changeId: string, cause: { system: 'divine'; id: string }) {
  return { changeId, cause, coordinates: [{ q: -1, r: 0 }], effect: { kind: 'block' } } as const;
}

it('asks only for effects that the test adapter knows', () => {
  expect(Object.keys(EFFECTS).sort()).toEqual([...CATALOG.effectDefinitionIds].sort());
  expect(createTestEffects(EFFECTS).project().active).toEqual([]);
});
