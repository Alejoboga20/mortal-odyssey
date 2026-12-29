import { describe, expect, it } from 'vitest';

import {
  applySessionRequest,
  characterStatistics,
  createCombatTurns,
  createRandom,
  deliverReward,
  isSameCause,
  parseIntegrationMessage,
  payItemCost,
  PROVISIONAL_INITIATIVE_POLICY,
  resolveCheck,
  runSteps,
  type BuildingDemolishedEvent,
  type EndTraversalChangesRequest,
  type GameSession,
  type IntegrationEvent,
  type IntegrationMessage,
  type SessionRefusal,
  type SystemTransition,
} from '../../src/index.js';
import { jsonCopy } from '../characters/helpers.js';
import {
  createTestSession,
  done,
  refusal,
  RIVER,
  RULES,
  startedSession,
} from '../session/helpers.js';
import {
  applyEffect,
  burning,
  checkWithRoll,
  combatEnded,
  createTestEffects,
  materials,
  removeEffects,
  sideMilestone,
  startCombatRequest,
  templeCompleted,
  templeDemolished,
} from './fixtures.js';

const MESSAGES: readonly IntegrationMessage[] = [
  startCombatRequest,
  combatEnded,
  templeCompleted,
  { ...templeCompleted, place: { kind: 'field', coordinate: RIVER } },
  templeDemolished,
  sideMilestone,
  applyEffect,
  { ...applyEffect, duration: null },
  {
    ...applyEffect,
    subject: { kind: 'enemy', combatId: 'combat-1', participantId: 'enemy-1' },
    duration: { clock: 'combat', rounds: 1 },
  },
  removeEffects,
  burning,
  { ...removeEffects, select: { by: 'effect', effectId: 'effect-1' } },
  {
    ...removeEffects,
    select: { by: 'definition', definitionId: 'x', subject: applyEffect.subject },
  },
  {
    type: 'change-traversal',
    changeId: 'bridge-1',
    cause: { system: 'construction', id: 'bridge-1' },
    coordinates: [RIVER],
    effect: { kind: 'open' },
    rounds: null,
  },
  { type: 'end-traversal-changes', cause: applyEffect.cause },
];

describe('messages', () => {
  it.each(MESSAGES.map((message) => [message.type, message] as const))(
    '%s survives JSON, and loses unknown fields',
    (_, message) => {
      const data = { ...(jsonCopy(message) as object), extra: true };
      expect(parseIntegrationMessage(data)).toEqual(message);
    },
  );

  it.each<[string, unknown]>([
    ['nothing', null],
    ['an unknown type', { type: 'win' }],
    ['an empty identifier', { ...applyEffect, effectId: '' }],
    ['a forbidden identifier', { ...applyEffect, effectId: '__proto__' }],
    ['no duration', { ...applyEffect, duration: undefined }],
    ['0 rounds', { ...applyEffect, duration: { clock: 'world', rounds: 0 } }],
    ['an unknown clock', { ...applyEffect, duration: { clock: 'real', rounds: 1 } }],
    ['an unknown system', { ...applyEffect, cause: { system: 'weather', id: 'x' } }],
    ['a change of nothing', { ...burning, amount: 0 }],
    ['nobody', { ...startCombatRequest, characterIds: [] }],
    ['no enemies', { ...startCombatRequest, enemies: [] }],
    ['a participant twice', { ...startCombatRequest, characterIds: ['a', 'enemy-1'] }],
    ['an unknown outcome', { ...combatEnded, outcome: 'draw' }],
    ['level 0', { ...templeCompleted, level: 0 }],
    ['an unknown line', { ...sideMilestone, line: 'secret' }],
  ])('rejects %s', (_, data) => {
    expect(() => parseIntegrationMessage(data)).toThrow(RangeError);
  });
});

/*
 * How each future system can use the contracts and fixtures without the others. The functions here
 * are examples in a test, not the beginning of those systems.
 */
describe('working without the other systems', () => {
  it('combat: takes a request, and applies an effect through the test adapter', () => {
    const { characterIds, enemies } = startCombatRequest;
    const ids = [...characterIds, ...enemies.map(({ participantId }) => participantId)];
    const { state } = createCombatTurns(
      ids.map((participantId) => ({ participantId, eligible: true })),
      PROVISIONAL_INITIATIVE_POLICY,
      createRandom('combat'),
    );
    expect(state.participants).toHaveLength(4);

    const effects = createTestEffects({
      'test-weakened': [{ target: { type: 'statistic', id: 'defense' }, value: -2 }],
    });
    const session = createTestSession();
    const defense = () =>
      characterStatistics(session, 'a', { ...RULES, ...effects.project() }).defense;
    const before = defense();
    effects.receive(applyEffect);
    expect(defense()).toBe(before - 2);
    expect(effects.project().effectsOn(applyEffect.subject)).toMatchObject({
      condition: 'able',
      definitionIds: ['test-weakened'],
    });
    effects.receive(removeEffects);
    expect(defense()).toBe(before);
    expect(() => {
      effects.receive({ ...applyEffect, definitionId: 'unknown' });
    }).toThrow('does not know');
  });

  it('divine: answers a demolished temple with requests, and changes nothing itself', () => {
    interface Example {
      readonly temple: string | null;
    }
    const react = (
      state: Example,
      session: GameSession,
      event: BuildingDemolishedEvent,
    ): SystemTransition<Example, IntegrationEvent> => {
      const unchanged = { ok: true, session, events: [], requests: [] } as const;
      if (state.temple !== event.buildingId) return { ...unchanged, state };
      const cause = { system: 'divine', id: `wrath:${event.buildingId}` } as const;
      return {
        ...unchanged,
        state: { temple: null },
        requests: [
          {
            type: 'change-traversal',
            changeId: cause.id,
            cause,
            coordinates: [{ q: 0, r: 1 }],
            effect: { kind: 'block' },
            rounds: 2,
          },
          { ...burning, cause },
        ],
      };
    };
    const before = createTestSession();
    const result = react({ temple: 'temple-1' }, before, templeDemolished);
    if (!result.ok) throw new Error('Refused');
    expect(result.session).toBe(before);

    // The coordinator carries every request out, in order.
    const { session, events } = done(
      runSteps(
        result.session,
        ...result.requests.map((request) => (current: GameSession) => {
          if (request.type !== 'change-traversal' && request.type !== 'change-health') {
            throw new Error('Unexpected request');
          }
          return applySessionRequest(current, request, RULES);
        }),
      ),
    );
    expect(session.traversalChanges).toMatchObject([
      { changeId: 'wrath:temple-1', duration: { clock: 'world', startedAt: 0, rounds: 2 } },
    ]);
    expect(events.at(-1)).toEqual({
      type: 'health-changed',
      characterId: 'a',
      from: 13,
      to: 11,
      reason: 'divine:wrath:temple-1',
    });
    const enemy = { kind: 'enemy', combatId: 'combat-1', participantId: 'enemy-1' } as const;
    expect(() => applySessionRequest(session, { ...burning, subject: enemy }, RULES)).toThrow(
      'does not own',
    );
    const end = {
      type: 'end-traversal-changes',
      cause: { system: 'divine', id: 'wrath:temple-1' },
    };
    expect(
      applySessionRequest(session, end as EndTraversalChangesRequest, RULES).session
        .traversalChanges,
    ).toEqual([]);
  });

  it('quests: ask for a combat, and recognize its result', () => {
    expect(isSameCause(combatEnded.cause, startCombatRequest.cause)).toBe(true);
    expect(isSameCause(combatEnded.cause, { system: 'encounters', id: 'other' })).toBe(false);
    const { session } = deliverReward(
      startedSession(),
      { rewardId: 'quest-1', characterId: 'a', items: materials },
      RULES,
    );
    expect(session.caches.map(({ id }) => id)).toEqual(['pile']);
  });

  it('crafting: pays, checks and produces in one step, or not at all', () => {
    const craft = (wood: number) =>
      runSteps(
        startedSession(),
        (session) =>
          payItemCost(session, {
            characterId: 'a',
            source: 'inventory',
            cost: { items: [{ kind: 'stack', itemId: 'wood', quantity: wood }] },
          }),
        (session) => {
          const check = resolveCheck(
            session,
            {
              checkId: 'craft',
              characterId: 'a',
              skillId: 'smithing',
              difficulty: 1,
              policy: checkWithRoll(1).policy,
            },
            RULES,
          );
          return check.result.outcome === 'success'
            ? deliverReward(
                check.session,
                {
                  rewardId: 'craft-1',
                  characterId: 'a',
                  items: [{ kind: 'instance', itemId: 'test-tongs', instanceId: 'tongs-2' }],
                },
                RULES,
              )
            : check;
        },
      );
    expect(done(craft(4)).session.inventories.a?.slots).toHaveLength(3);
    const refused: SessionRefusal = refusal(craft(5));
    expect(refused.reason).toBe('inventory');
    expect([checkWithRoll(10).outcome, checkWithRoll(11).outcome]).toEqual(['failure', 'success']);
  });
});
