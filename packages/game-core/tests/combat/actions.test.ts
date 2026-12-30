import { describe, expect, it } from 'vitest';

import {
  combatAbilities,
  combatBoard,
  parseIntegrationMessage,
  previewCombatAbility,
  reachableCombatTiles,
  type CombatAbilityPreview,
  type CombatRefusal,
  type CombatSuccess,
  type SubjectEffects,
} from '../../src/index.js';
import { createTestEffects } from '../integration/fixtures.js';
import { RULES } from '../session/helpers.js';
import {
  armedSession,
  BANDIT,
  begin,
  budgetsOf,
  command,
  COMBAT_RULES,
  CONTEXT,
  contextWith,
  DEFINITIONS,
  effectsFrom,
  endOf,
  eventsOf,
  healthOf,
  ok,
  place,
  refused,
  rolling,
  turnOf,
  use,
  type Both,
} from './helpers.js';

const ENEMY = { q: 0, r: 0 };
/** `a` is next to the first enemy, who stands in the middle. */
const duel = (context = CONTEXT): Both =>
  place(turnOf('a', begin(context), context), { 'enemy-1': ENEMY });
const move = (both: Both, q: number, r: number, context = CONTEXT) =>
  command(both, { type: 'move', characterId: 'a', destination: { q, r } }, context);
const hasEffects = (table: Readonly<Record<string, Partial<SubjectEffects>>>) =>
  contextWith({ effects: effectsFrom(table) });

function preview(
  { session, state }: Both,
  abilityId: string,
  target = ENEMY,
  context = CONTEXT,
): CombatAbilityPreview {
  const result = previewCombatAbility(
    session,
    state,
    { participantId: 'a', abilityId, target },
    context,
  );
  if ('ok' in result) throw new Error(result.reason);
  return result;
}

/** Every request has to pass the shared contract unchanged. */
function requestsOf({ requests }: CombatSuccess) {
  for (const request of requests) expect(parseIntegrationMessage(request)).toEqual(request);
  return requests;
}

describe('movement', () => {
  it('pays for the way, and changes only the arena', () => {
    const both = turnOf('a');
    const result = ok(move(both, 0, -1));
    expect(result.state.positions.a).toEqual({ q: 0, r: -1 });
    expect(budgetsOf(result.state)).toEqual([3, 2]);
    expect(result.session.positions).toBe(both.session.positions);
    expect(result.events.map(({ type }) => type)).toEqual([
      'movement-points-spent',
      'combatant-moved',
    ]);
  });

  it.each<[string, number, number, CombatRefusal['reason']]>([
    ['its own tile', -1, 0, 'already-there'],
    ['an ally', -1, 1, 'tile-occupied'],
    ['an enemy', 1, 0, 'tile-occupied'],
    ['nothing', 5, 5, 'tile-not-on-board'],
  ])('refuses to go to %s', (_, q, r, reason) => {
    expect(refused(move(turnOf('a'), q, r))).toBe(reason);
  });

  it('refuses what is too far, blocked, or not allowed by effects', () => {
    const both = turnOf('a');
    const tired = ok(move(both, 0, -2));
    expect(refused(move(tired, 0, 2))).toBe('insufficient-points');
    expect(refused(move(both, 0, 0, hasEffects({ a: { canMove: false } })))).toBe('cannot-move');
    const cornered = place(both, {
      a: { q: -2, r: 0 },
      b: { q: -2, r: 1 },
      'enemy-1': { q: -1, r: 0 },
      'enemy-2': { q: -1, r: -1 },
    });
    const noCrossing = contextWith({
      rules: { movement: { throughAllies: false, throughEnemies: false } },
    });
    expect(refused(move(cornered, 0, 0, noCrossing))).toBe('no-known-way');
    // Through the ally there is a way.
    expect(move(cornered, -2, 2).ok).toBe(true);
    expect(
      move(
        cornered,
        0,
        0,
        contextWith({
          rules: { movement: { throughAllies: false, throughEnemies: true } },
        }),
      ).ok,
    ).toBe(true);
  });

  it('knows where one can go', () => {
    const { session, state } = turnOf('a');
    const tiles = reachableCombatTiles(session, state, 'a', CONTEXT);
    expect(tiles[0]).toMatchObject({ coordinate: { q: -1, r: 0 }, cost: 0 });
    expect(tiles.every(({ cost }) => cost <= 4)).toBe(true);
    // 19 tiles without the other three participants.
    expect(tiles).toHaveLength(16);
    expect(reachableCombatTiles(session, state, 'b', CONTEXT)).toEqual([]);
  });

  it('asks for the effects of terrain, which can also end the way', () => {
    const both = turnOf('a');
    const thorns = {
      useId: 'x',
      coordinate: { q: 0, r: -1 },
      terrainId: 'thorns',
      traversable: true,
      movementCost: 1,
      duration: null,
    };
    const trapped = { ...both, state: { ...both.state, terrainChanges: [thorns] } };
    const result = ok(move(trapped, 0, -1));
    expect(requestsOf(result)).toEqual([
      {
        type: 'apply-effect',
        effectId: 'combat-1:1:1',
        definitionId: 'test-burning',
        subject: { kind: 'character', characterId: 'a' },
        cause: { system: 'combat', id: 'combat-1:1' },
        duration: { clock: 'combat', rounds: 1 },
      },
    ]);
    // Everyone goes around it.
    const around = ok(move(trapped, 1, -2));
    expect(eventsOf(around, 'combatant-moved')[0]?.path).not.toContainEqual({ q: 0, r: -1 });
  });
});

describe('attacks', () => {
  it('hits, reduces by armor, and changes the enemy but not the session', () => {
    const both = rolling(duel(), [20, 10], [6, 4]);
    const result = ok(use(both, 'a', 'pinch', ENEMY));
    expect(eventsOf(result, 'attack-resolved')).toMatchObject([
      {
        targetId: 'enemy-1',
        // STR 9 gives 2. Smithing is 3, and the tongs add 2, once.
        modifiers: [
          { id: 'attribute.STR', value: 2 },
          { id: 'skill.smithing', value: 5 },
          { id: 'ability.pinch', value: 0 },
        ],
        total: 17,
        defense: 9,
        outcome: 'hit',
      },
    ]);
    // 4 + 2 for STR - 1 for armor.
    expect(eventsOf(result, 'damage-resolved')).toMatchObject([{ bonus: 2, armor: 1, amount: 5 }]);
    expect(healthOf(result, 'enemy-1')).toBe(7);
    expect(budgetsOf(result.state)).toEqual([4, 1]);
    expect(result.session.party).toBe(both.session.party);
    expect(result.session.random).toBe(both.session.random);
  });

  it('does not roll damage for a miss, and natural 1 always misses', () => {
    const missed = ok(use(rolling(duel(), [20, 1]), 'a', 'pinch', ENEMY));
    // 1 + 7 would not reach 9 either, so take away the defense.
    const weak = contextWith({ definitions: { enemies: [{ ...BANDIT, defense: 0 }] } });
    const anyway = ok(use(rolling(duel(weak), [20, 1]), 'a', 'pinch', ENEMY, weak));
    for (const result of [missed, anyway]) {
      expect(eventsOf(result, 'attack-resolved')).toMatchObject([{ outcome: 'miss' }]);
      expect(eventsOf(result, 'damage-resolved')).toEqual([]);
      expect(healthOf(result, 'enemy-1')).toBe(12);
    }
  });

  it('doubles the dice of a critical hit, not the bonus', () => {
    const strong = contextWith({ definitions: { enemies: [{ ...BANDIT, defense: 99 }] } });
    const both = rolling(duel(strong), [20, 20], [6, 3], [6, 2]);
    const result = ok(use(both, 'a', 'pinch', ENEMY, strong));
    expect(eventsOf(result, 'damage-resolved')).toMatchObject([
      { roll: { rolls: [3, 2] }, bonus: 2, amount: 6 },
    ]);
  });

  it.each([
    ['a resistance, then armor', 50, 'percentages-first', 1, 3],
    ['armor, then a resistance', 50, 'armor-first', 1, 3],
    ['a weakness, then armor', 200, 'percentages-first', 2, 14],
    ['armor, then a weakness', 200, 'armor-first', 2, 12],
    ['more armor than damage', 100, 'armor-first', 50, 1],
    ['an immunity', 0, 'percentages-first', 0, 0],
  ] as const)('applies %s', (_, physical, order, armor, amount) => {
    const enemies = [{ ...BANDIT, maximumHealth: 50, armor, damageTaken: { physical } }];
    const context = contextWith({
      definitions: { enemies },
      rules: { damage: { ...COMBAT_RULES.damage, order } },
    });
    const both = rolling(duel(context), [20, 10], [6, 6]);
    const result = ok(use(both, 'a', 'pinch', ENEMY, context));
    expect(eventsOf(result, 'damage-resolved')).toMatchObject([{ amount }]);
    expect(healthOf(result, 'enemy-1')).toBe(50 - amount);
  });

  it.each([
    ['multiply', 'down', 75, 2],
    ['multiply', 'up', 75, 3],
    ['add', 'down', 75, 1],
    // Together they leave nothing, but only a single 0 is an immunity.
    ['add', 'down', 50, 1],
  ] as const)(
    'can %s percentages, rounded %s: 50 and %i',
    (percentages, rounding, other, amount) => {
      const context = contextWith({
        definitions: {
          enemies: [{ ...BANDIT, armor: 0, damageTaken: { physical: 50 } }],
          interactions: [
            { id: 'tough', effectId: 'test-tough', on: 'target', damagePercent: other },
          ],
        },
        rules: { damage: { ...COMBAT_RULES.damage, percentages, rounding } },
        effects: effectsFrom({ 'enemy-1': { definitionIds: ['test-tough'] } }),
      });
      // 5 + 2 for STR.
      const both = rolling(duel(context), [20, 10], [6, 5]);
      const result = ok(use(both, 'a', 'pinch', ENEMY, context));
      expect(eventsOf(result, 'damage-resolved')).toMatchObject([{ amount }]);
    },
  );

  it('affects everyone on a line when the area is one', () => {
    const context = contextWith({
      definitions: {
        abilities: DEFINITIONS.abilities.map((ability) =>
          ability.id === 'throw'
            ? { ...ability, targeting: { ...ability.targeting, area: { shape: 'line' as const } } }
            : ability,
        ),
      },
    });
    const both = place(duel(context), { 'enemy-2': { q: 1, r: 0 } });
    expect(preview(both, 'throw', { q: 1, r: 0 }, context)).toMatchObject({
      refusal: null,
      hexes: [ENEMY, { q: 1, r: 0 }],
      affectedEnemyIds: ['enemy-1', 'enemy-2'],
    });
    const result = ok(use(both, 'a', 'throw', { q: 1, r: 0 }, context));
    expect(eventsOf(result, 'attack-resolved')).toHaveLength(2);
  });

  it('needs the equipped item', () => {
    const { session } = duel();
    const bare = { ...session.inventories.a, equipment: {} } as typeof session.inventories.a;
    const both = duel();
    const unarmed = {
      ...both,
      session: { ...both.session, inventories: { ...both.session.inventories, a: bare } },
    } as Both;
    expect(refused(use(unarmed, 'a', 'pinch', ENEMY))).toBe('ability-not-available');
    expect(refused(use(both, 'a', 'topple', ENEMY))).toBe('ability-not-available');
    expect(refused(use(both, 'a', 'fly', ENEMY))).toBe('unknown-ability');
  });

  it('checks range, sight, target, points and effects', () => {
    const both = duel();
    const east = { q: 1, r: 0 };
    const distant = place(both, { 'enemy-1': east });
    expect(refused(use(distant, 'a', 'pinch', east))).toBe('out-of-range');
    expect(refused(use(both, 'a', 'throw', ENEMY))).toBe('out-of-range');
    expect(use(distant, 'a', 'throw', east).ok).toBe(true);
    expect(refused(use(both, 'a', 'pinch', { q: 0, r: -1 }))).toBe('invalid-target');
    expect(refused(use(both, 'a', 'pinch', { q: -1, r: 1 }))).toBe('invalid-target');
    expect(refused(use(both, 'a', 'pinch', { q: -9, r: 0 }))).toBe('tile-not-on-board');
    expect(refused(use(both, 'a', 'pinch', ENEMY, hasEffects({ a: { canAct: false } })))).toBe(
      'cannot-act',
    );

    const wall = {
      useId: 'x',
      coordinate: ENEMY,
      terrainId: 'wall',
      traversable: false,
      movementCost: 1,
      duration: null,
    };
    const hidden = { ...distant, state: { ...distant.state, terrainChanges: [wall] } };
    expect(refused(use(hidden, 'a', 'throw', east))).toBe('no-line-of-sight');
    const crowded = place(distant, { b: ENEMY });
    const strict = contextWith({ rules: { sight: { blockedByParticipants: true } } });
    expect(use(crowded, 'a', 'throw', east).ok).toBe(true);
    expect(refused(use(crowded, 'a', 'throw', east, strict))).toBe('no-line-of-sight');

    const spent = ok(use(ok(use(both, 'a', 'guard', ENEMY)), 'a', 'guard', ENEMY));
    expect(refused(use(spent, 'a', 'pinch', ENEMY))).toBe('insufficient-points');
  });

  it('gives cover against ranged attacks only', () => {
    const bush = {
      useId: 'x',
      coordinate: { q: 1, r: 0 },
      terrainId: 'bush',
      traversable: true,
      movementCost: 1,
      duration: null,
    };
    const both = turnOf('a');
    const covered = { ...both, state: { ...both.state, terrainChanges: [bush] } };
    expect(preview(covered, 'throw', { q: 1, r: 0 }).attacks).toMatchObject([{ defense: 12 }]);
    const near = place(covered, { a: { q: 0, r: 0 } });
    expect(preview(near, 'pinch', { q: 1, r: 0 }).attacks).toMatchObject([{ defense: 9 }]);
  });
});

describe('modifiers of effects', () => {
  const weakened = {
    'test-weakened': [
      { target: { type: 'skill', id: 'smithing' }, value: -2 },
      { target: { type: 'statistic', id: 'defense' }, value: -3 },
    ],
  } as const;

  it('count once for characters and for enemies', () => {
    const effects = createTestEffects(weakened);
    const apply = (effectId: string, subject: Parameters<typeof effects.receive>[0]) => {
      effects.receive({ ...subject, effectId } as Parameters<typeof effects.receive>[0]);
    };
    const request = {
      type: 'apply-effect',
      effectId: 'x',
      definitionId: 'test-weakened',
      cause: { system: 'combat', id: 'x' },
      duration: null,
    } as const;
    apply('on-a', { ...request, subject: { kind: 'character', characterId: 'a' } });
    apply('on-enemy', {
      ...request,
      subject: { kind: 'enemy', combatId: 'combat-1', participantId: 'enemy-1' },
    });
    const { modifiersOf, effectsOn } = effects.project();
    // The coordinator supplies the same effects to both.
    const context = contextWith({ session: { ...RULES, modifiersOf }, effects: effectsOn });
    const [attack] = preview(duel(context), 'pinch', ENEMY, context).attacks;
    expect(attack).toMatchObject({ bonus: 5, defense: 6 });
  });
});

describe('techniques, effects and interactions', () => {
  it('asks for effects, and does not apply them', () => {
    const both = duel();
    const result = ok(use(both, 'a', 'spark', ENEMY));
    expect(requestsOf(result)).toEqual([
      {
        type: 'apply-effect',
        effectId: 'combat-1:1:1',
        definitionId: 'test-burning',
        subject: { kind: 'enemy', combatId: 'combat-1', participantId: 'enemy-1' },
        cause: { system: 'combat', id: 'combat-1:1' },
        duration: { clock: 'combat', rounds: 2 },
      },
    ]);
    const next = ok(use(result, 'a', 'guard', ENEMY));
    expect(requestsOf(next)).toMatchObject([
      { effectId: 'combat-1:2:1', subject: { kind: 'character', characterId: 'a' } },
    ]);
  });

  it('is ready again when the rounds of the cooldown are completed', () => {
    let both: Both = ok(use(duel(), 'a', 'spark', ENEMY));
    const remaining = () =>
      combatAbilities(both.session, both.state, 'a', CONTEXT).find(
        ({ abilityId }) => abilityId === 'spark',
      )?.cooldown;
    expect(refused(use(both, 'a', 'spark', ENEMY))).toBe('on-cooldown');
    expect(remaining()).toBe(2);
    both = place(turnOf('a', endOf(both, 'a')), { 'enemy-1': ENEMY });
    expect(remaining()).toBe(1);
    expect(refused(use(both, 'a', 'spark', ENEMY))).toBe('on-cooldown');
    both = turnOf('a', endOf(both, 'a'));
    expect(remaining()).toBe(0);
    expect(both.state.cooldowns).toEqual([]);
    expect(use(both, 'a', 'spark', ENEMY).ok).toBe(true);
  });

  it('is not available without the technique', () => {
    const context = contextWith({ definitions: { techniques: [] } });
    expect(refused(use(duel(context), 'a', 'spark', ENEMY, context))).toBe('ability-not-available');
  });

  it('hits friends only where the ability says so, and warns before', () => {
    const both = rolling(duel(), [6, 3], [6, 3], [6, 3]);
    const shown = preview(both, 'blast');
    expect(shown).toMatchObject({
      refusal: null,
      cost: { movement: 0, action: 2 },
      affectedEnemyIds: ['enemy-1'],
      affectedAllyIds: ['a', 'b'],
      excluded: [],
    });
    expect(shown.hexes).toHaveLength(7);
    const result = ok(use(both, 'a', 'blast', ENEMY));
    // Fire ignores armor here.
    expect([healthOf(result, 'enemy-1'), healthOf(result, 'a'), healthOf(result, 'b')]).toEqual([
      9, 10, 10,
    ]);
    expect(eventsOf(result, 'health-changed')).toHaveLength(2);

    expect(preview(both, 'pinch', { q: -1, r: 1 })).toMatchObject({
      refusal: { reason: 'invalid-target' },
      affectedAllyIds: [],
      excluded: [{ participantId: 'b', reason: 'not-affected' }],
    });
    const again = turnOf('a', endOf(result, 'a'));
    expect(refused(use(again, 'a', 'blast', ENEMY))).toBe('no-uses-left');
  });

  it('combines with effects as the content says', () => {
    const oiled = hasEffects({ 'enemy-1': { definitionIds: ['test-oiled'] } });
    const both = rolling(duel(oiled), [4, 3]);
    const result = ok(use(both, 'a', 'spark', ENEMY, oiled));
    expect(eventsOf(result, 'damage-resolved')).toMatchObject([{ percent: 200, amount: 6 }]);
    expect(requestsOf(result)).toMatchObject([
      { type: 'remove-effects', select: { by: 'definition', definitionId: 'test-oiled' } },
      { type: 'apply-effect', duration: { rounds: 2 } },
      { type: 'apply-effect', duration: { rounds: 3 } },
    ]);
    // Not for physical damage.
    expect(
      ok(use(rolling(duel(oiled), [20, 19], [6, 1]), 'a', 'pinch', ENEMY, oiled)).requests,
    ).toEqual([]);
    const dazed = hasEffects({ a: { definitionIds: ['test-dazed'] } });
    expect(preview(duel(dazed), 'pinch', ENEMY, dazed).attacks).toMatchObject([{ bonus: 4 }]);
  });

  it('uses a real skill check, with the generator of the session', () => {
    const both = duel();
    const shown = preview(both, 'riddle');
    // Difficulty 8, INT 4 gives -1: 9 or more on the die.
    expect(shown.check?.fullSuccess).toBe(0.6);
    const result = ok(use(both, 'a', 'riddle', ENEMY));
    const [check] = eventsOf(result, 'check-resolved');
    expect(result.requests).toHaveLength(check?.result.outcome === 'success' ? 1 : 0);
    expect(result.session.random.checks).not.toEqual(both.session.random.checks);
    expect(result.state.random).toEqual(both.state.random);
  });

  it('pushes and pulls in a straight line until something is in the way', () => {
    const pushed = ok(use(duel(), 'a', 'shove', ENEMY));
    expect(eventsOf(pushed, 'combatant-moved')).toMatchObject([{ forced: true }]);
    expect(pushed.state.positions['enemy-1']).toEqual({ q: 2, r: 0 });
    const stopped = ok(use(place(duel(), { 'enemy-2': { q: 1, r: 0 } }), 'a', 'shove', ENEMY));
    expect(stopped.state.positions['enemy-1']).toEqual(ENEMY);

    const far = place(turnOf('a'), { 'enemy-1': { q: 2, r: 0 } });
    const pulled = ok(use(far, 'a', 'hook', { q: 2, r: 0 }));
    expect(pulled.state.positions['enemy-1']).toEqual(ENEMY);
    expect(requestsOf(pulled)).toMatchObject([{ type: 'remove-effects' }]);
  });

  it('changes the arena for some rounds', () => {
    const both = turnOf('a');
    const built = ok(use(both, 'a', 'wall', ENEMY));
    expect(combatBoard(built.state).tiles.get('0,0')).toMatchObject({
      terrainId: 'wall',
      traversable: false,
    });
    expect(built.state.board).toBe(both.state.board);
    expect(refused(move(built, 0, 0))).toBe('no-known-way');
    expect(refused(use(both, 'a', 'wall', { q: 1, r: 0 }))).toBe('tile-occupied');
    const later = turnOf('a', endOf(built, 'a'));
    expect(combatBoard(later.state)).toBe(later.state.board);
    expect(later.state.terrainChanges).toEqual([]);
  });

  it('gives more movement, heals for an item, and lets anyone use what is there', () => {
    const both = duel();
    expect(budgetsOf(ok(use(both, 'a', 'sprint', ENEMY)).state)).toEqual([6, 1]);

    const hurt = rolling(
      ok(use(rolling(both, [6, 6], [6, 6], [6, 6]), 'a', 'blast', ENEMY)),
      [6, 2],
    );
    const ready = rolling(turnOf('a', endOf(hurt, 'a')), [6, 2]);
    const healed = ok(use(ready, 'a', 'mend', { q: -1, r: 1 }));
    expect(healthOf(healed, 'b')).toBe(9);
    expect(eventsOf(healed, 'cost-paid')).toMatchObject([{ items: [{ itemId: 'wood' }] }]);
    const other = turnOf('b', endOf(healed, 'a'));
    expect(refused(use(other, 'b', 'mend', { q: -1, r: 1 }))).toBe('inventory');

    const topple = {
      type: 'use-ability',
      characterId: 'a',
      abilityId: 'topple',
      target: ENEMY,
      featureId: 'brazier',
    } as const;
    const near = turnOf('a');
    expect(refused(command(place(near, { 'enemy-1': { q: 2, r: 1 } }), topple))).toBe(
      'invalid-target',
    );
    const toppled = ok(command(near, topple));
    expect(healthOf(toppled, 'enemy-1')).toBeLessThan(12);
    expect(refused(command(toppled, topple))).toBe('no-uses-left');
    expect(refused(command(place(near, { a: { q: -2, r: 0 } }), topple))).toBe(
      'not-next-to-feature',
    );
  });

  it('charges for stabilizing, and leaves the rest to the effects system', () => {
    const context = hasEffects({ b: { condition: 'downed' } });
    const both = turnOf('a', begin(context), context);
    const target = { q: -1, r: 1 };
    const result = ok(use(both, 'a', 'rescue', target, context));
    expect(result.events.at(-1)).toEqual({
      type: 'stabilization-attempted',
      useId: 'combat-1:1',
      characterId: 'a',
      targetId: 'b',
      abilityId: 'rescue',
    });
    expect(budgetsOf(result.state)).toEqual([4, 1]);
    expect(result.session.party).toBe(both.session.party);
    expect(refused(use(turnOf('a'), 'a', 'rescue', target))).toBe('invalid-target');
    // Whoever is downed is no target for anything else.
    expect(refused(use(both, 'a', 'mend', target, context))).toBe('invalid-target');
  });
});

describe('the end by an attack', () => {
  const weak = contextWith({ definitions: { enemies: [{ ...BANDIT, maximumHealth: 1 }] } });

  it('is a victory when the last enemy falls', () => {
    const both = place(turnOf('a', begin(weak), weak), {
      'enemy-1': ENEMY,
      'enemy-2': { q: 0, r: 1 },
      b: { q: -2, r: 0 },
      a: { q: -2, r: 1 },
    });
    const result = ok(use(both, 'a', 'blast', ENEMY, weak));
    expect(eventsOf(result, 'enemy-defeated')).toHaveLength(2);
    expect(eventsOf(result, 'combat-ended')).toMatchObject([{ outcome: 'victory' }]);
    expect(result.events.at(-1)?.type).toBe('combat-ended');
  });

  it.each(['victory', 'defeat'] as const)(
    'is a %s when all fall, if the rules say so',
    (outcome) => {
      const context = contextWith({
        definitions: {
          enemies: [{ ...BANDIT, maximumHealth: 1 }],
          abilities: DEFINITIONS.abilities.map((ability) =>
            ability.id === 'blast'
              ? {
                  ...ability,
                  damage: {
                    dice: { count: 50, sides: 2 },
                    attributeId: null,
                    type: 'fire' as const,
                  },
                }
              : ability,
          ),
        },
        rules: { mutualDefeat: outcome },
      });
      const both = place(turnOf('a', begin(context), context), {
        'enemy-1': ENEMY,
        'enemy-2': { q: 0, r: 1 },
      });
      const result = ok(use(both, 'a', 'blast', ENEMY, context));
      expect([healthOf(result, 'a'), healthOf(result, 'b')]).toEqual([0, 0]);
      expect(eventsOf(result, 'combat-ended')).toMatchObject([{ outcome }]);
    },
  );
});

it('refuses without changing anything, and gives the same results for the same commands', () => {
  const session = armedSession();
  const both = place(turnOf('a', begin(CONTEXT, session)), { 'enemy-1': ENEMY });
  const before = JSON.stringify([both.session, both.state]);
  const refusal = use(both, 'a', 'pinch', { q: 2, r: 0 });
  expect(refusal).toEqual({ ok: false, reason: 'out-of-range' });
  expect(JSON.stringify([both.session, both.state])).toBe(before);
  const first = ok(use(both, 'a', 'pinch', ENEMY));
  expect(ok(use(both, 'a', 'pinch', ENEMY))).toEqual(first);
  expect(JSON.stringify([both.session, both.state])).toBe(before);
});
