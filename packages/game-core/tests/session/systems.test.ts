import { describe, expect, it } from 'vitest';

import {
  aggregateCheckModifiers,
  BINARY_OUTCOME_POLICY,
  calculateOutcomeProbabilities,
  changeHealth,
  changeTraversal,
  characterStatistics,
  checkSpecification,
  currentBoard,
  deliverReward,
  endTraversalChanges,
  explorationStatus,
  getHexTile,
  payForAction,
  payItemCost,
  resolveCheck,
  resumeSession,
  revealTiles,
  runCommand,
  runSteps,
  skillModifiers,
  suspendSession,
  type CharacterCheck,
  type GameSession,
  type SessionCommand,
  type SessionRules,
} from '../../src/index.js';
import { catalog, PARTY_IDS } from '../characters/helpers.js';
import {
  BELT,
  createTestSession,
  done,
  execute,
  play,
  refusal,
  RIVER,
  RULES,
  stack,
  startedSession,
  TONGS,
} from './helpers.js';

/** What other systems use besides the commands of players. */

const CHECK: CharacterCheck = {
  checkId: 'test',
  characterId: 'a',
  skillId: 'smithing',
  difficulty: 14,
  policy: BINARY_OUTCOME_POLICY,
};
const equipped = (): GameSession =>
  play(startedSession(), [
    { type: 'equip-item', characterId: 'a', ...TONGS, equipmentSlot: 'secondary' },
    { type: 'equip-item', characterId: 'a', ...BELT, equipmentSlot: 'accessory' },
  ]);
const INJURED: SessionRules = {
  ...RULES,
  modifiersOf: (characterId) =>
    characterId === 'a'
      ? [
          {
            id: 'injury-1',
            source: 'injury',
            target: { type: 'skill', id: 'smithing' },
            value: -4,
          },
        ]
      : [],
};

describe('checks', () => {
  it('counts every modifier once, and names the equipment', () => {
    const session = equipped();
    const { modifiers } = checkSpecification(session, CHECK, INJURED);
    expect(modifiers.map(({ source, value }) => [source, value])).toEqual([
      ['attribute', 3],
      ['skill', 3],
      ['equipment', 2],
      ['injury', -4],
    ]);
    const view = characterStatistics(session, 'a', INJURED);
    const { attributeModifier, skillValue } = skillModifiers(catalog, view, 'smithing');
    expect(aggregateCheckModifiers(modifiers).total).toBe(attributeModifier + skillValue);
  });

  it('leaves out equipment for other skills and other characters', () => {
    const session = equipped();
    const lore = checkSpecification(session, { ...CHECK, skillId: 'lore' }, INJURED);
    expect(lore.modifiers.map(({ source }) => source)).toEqual(['attribute', 'skill']);
    const other = checkSpecification(session, { ...CHECK, characterId: 'b' }, INJURED);
    expect(other.modifiers.map(({ value }) => value)).toEqual([2, 3]);
    expect(calculateOutcomeProbabilities(other).fullSuccess).toBe(0.6);
  });

  it('rolls from the state of the session, and does not touch the movement dice', () => {
    const session = startedSession();
    const first = resolveCheck(session, CHECK, RULES);
    expect(resolveCheck(session, CHECK, RULES)).toEqual(first);
    expect(first.session).toEqual({
      ...session,
      random: { movement: session.random.movement, checks: first.session.random.checks },
    });
    expect(first.session.random.checks).not.toEqual(session.random.checks);
  });

  it('draws nothing when an earlier step refuses, and undoes a later refusal', () => {
    const session = startedSession();
    const attempt = (cost: number, price: number) =>
      runCommand(session, { playerId: 'ana', expectedRevision: session.revision }, (current) =>
        runSteps(
          current,
          (each) =>
            payForAction(each, { playerId: 'ana', characterId: 'a', cost: { action: cost } }),
          (each) => resolveCheck(each, CHECK, RULES),
          (each) =>
            payItemCost(each, {
              characterId: 'a',
              source: 'inventory',
              cost: { items: [stack('wood', price)] },
            }),
        ),
      );
    expect(refusal(attempt(3, 1)).reason).toBe('insufficient-points');
    expect(refusal(attempt(1, 5)).reason).toBe('inventory');
    const { session: after } = done(attempt(1, 4));
    // The refused attempts left the generator alone.
    expect(after.random).toEqual(resolveCheck(session, CHECK, RULES).session.random);
    expect(after.revision).toBe(session.revision + 1);
  });
});

describe('costs and rewards', () => {
  it('pays from the storage at the settlement only', () => {
    const session = { ...startedSession(), storage: { items: [stack('wood', 5)] } };
    const pay = (characterId: string, drachmas = 0) =>
      payItemCost(session, {
        characterId,
        source: 'storage',
        cost: { items: [stack('wood', 4)], drachmas },
      });
    const paid = done(pay('a', 10)).session;
    expect(paid.storage.items).toEqual([stack('wood', 1)]);
    expect(paid.inventories.a?.drachmas).toBe(0);
    expect(refusal(pay('d'))).toMatchObject({ failures: [{ reason: 'unauthorized' }] });
    expect(refusal(pay('a', 11))).toMatchObject({ failures: [{ reason: 'insufficient-funds' }] });
  });

  it('keeps what does not fit where the character is', () => {
    const { session, events } = deliverReward(
      startedSession(),
      { rewardId: 'bridge', characterId: 'd', items: [stack('metal', 12)], drachmas: 3 },
      RULES,
    );
    expect(events).toEqual([
      {
        type: 'reward-delivered',
        rewardId: 'bridge',
        characterId: 'd',
        accepted: [stack('metal', 10)],
        remaining: [stack('metal', 2)],
        cacheId: 'reward:bridge',
        drachmas: 3,
      },
    ]);
    expect(session.caches.at(-1)).toEqual({
      id: 'reward:bridge',
      position: { q: -2, r: 0 },
      items: [stack('metal', 2)],
    });
    expect(session.inventories.d?.drachmas).toBe(3);
    // The same item twice is a mistake of the content.
    const duplicate = { rewardId: 'x', characterId: 'd', items: [TONGS] };
    expect(() => deliverReward(session, duplicate, RULES)).toThrow('exists twice');
  });

  it('changes health within its bounds', () => {
    const hurt = changeHealth(
      startedSession(),
      { characterId: 'a', amount: -99, reason: 'test' },
      RULES,
    );
    expect(hurt.events).toEqual([
      { type: 'health-changed', characterId: 'a', from: 13, to: 0, reason: 'test' },
    ]);
    const nothing = changeHealth(
      hurt.session,
      { characterId: 'b', amount: 5, reason: 'test' },
      RULES,
    );
    expect(nothing).toEqual({ ok: true, session: hurt.session, events: [] });
  });
});

describe('world', () => {
  const bridge = { system: 'construction', id: 'bridge' } as const;
  const storm = { system: 'divine', id: 'wrath-1' } as const;
  const isOpen = (session: GameSession) => getHexTile(currentBoard(session), RIVER)?.traversable;
  const build = (session: GameSession) =>
    changeTraversal(session, {
      changeId: 'bridge',
      cause: bridge,
      coordinates: [RIVER],
      effect: { kind: 'open' },
      rounds: null,
    }).session;
  const round = PARTY_IDS.flatMap((characterId): SessionCommand[] => [
    { type: 'start-turn', characterId },
    { type: 'end-turn', characterId },
  ]);

  it('opens a way for good', () => {
    const session = startedSession();
    expect(isOpen(session)).toBe(false);
    const built = build(session);
    expect(isOpen(built)).toBe(true);
    const move = { type: 'move-character', characterId: 'a', destination: RIVER } as const;
    expect(play(built, [move]).positions.a).toEqual(RIVER);
    expect(isOpen(endTraversalChanges(built, storm).session)).toBe(true);
    expect(isOpen(endTraversalChanges(built, bridge).session)).toBe(false);
  });

  it('blocks it for some rounds, whichever came first', () => {
    const block = (session: GameSession) =>
      changeTraversal(session, {
        changeId: 'storm',
        cause: storm,
        coordinates: [RIVER],
        effect: { kind: 'block' },
        rounds: 1,
      }).session;
    const session = createTestSession();
    expect(isOpen(block(build(session)))).toBe(false);
    const blocked = build(block(session));
    expect(isOpen(blocked)).toBe(false);
    const later = play(blocked, [{ type: 'begin-round' }, ...round]);
    expect(isOpen(later)).toBe(true);
    const next = done(execute(later, { type: 'begin-round' }));
    expect(next.events.map(({ type }) => type)).toEqual([
      'round-started',
      'traversal-change-ended',
    ]);
    expect(next.session.traversalChanges.map(({ changeId }) => changeId)).toEqual(['bridge']);
  });

  it('adds up costs, down to 0', () => {
    const cost = (amount: number, changeId: string) => (session: GameSession) =>
      changeTraversal(session, {
        changeId,
        cause: storm,
        coordinates: [{ q: 0, r: 0 }],
        effect: { kind: 'cost', amount },
        rounds: null,
      });
    const tile = (amounts: readonly number[]) => {
      const steps = amounts.map((amount, index) => cost(amount, `cost-${index}`));
      return getHexTile(currentBoard(done(runSteps(createTestSession(), ...steps)).session), {
        q: 0,
        r: 0,
      })?.movementCost;
    };
    expect(tile([2, -1])).toBe(2);
    expect(tile([-5])).toBe(0);
    expect(() => tile([1]) && cost(1, 'x')(cost(1, 'x')(createTestSession()).session)).toThrow(
      'Duplicate',
    );
  });

  it('reveals tiles without making them visible', () => {
    const { session, events } = revealTiles(createTestSession(), [
      { q: 4, r: 0 },
      { q: 0, r: 0 },
    ]);
    expect(events).toEqual([{ type: 'tiles-discovered', coordinates: [{ q: 4, r: 0 }] }]);
    expect(explorationStatus(session.exploration, { q: 4, r: 0 })).toBe('discovered');
  });
});

describe('suspension', () => {
  it('refuses commands until exploration is resumed, exactly as it was', () => {
    const session = startedSession();
    const suspended = done(suspendSession(session, 'combat')).session;
    const move = {
      type: 'move-character',
      characterId: 'a',
      destination: { q: -1, r: 0 },
    } as const;
    expect(refusal(execute(suspended, move)).reason).toBe('exploration-suspended');
    expect(refusal(suspendSession(suspended, 'again')).reason).toBe('exploration-suspended');
    expect(done(resumeSession(suspended)).session).toEqual(session);
    expect(refusal(resumeSession(session)).reason).toBe('exploration-not-suspended');
  });
});
