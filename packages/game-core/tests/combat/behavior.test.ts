import { describe, expect, it } from 'vitest';

import {
  changeHealth,
  decideForEnemy,
  deserializeCombat,
  deserializeSession,
  currentParticipant,
  serializeCombat,
  serializeSession,
  type CombatContext,
  type CombatEvent,
} from '../../src/index.js';
import { jsonCopy } from '../characters/helpers.js';
import { RULES } from '../session/helpers.js';
import {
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
  place,
  turnOf,
  type Both,
} from './helpers.js';

const ENEMY_TWO = { q: 0, r: 0 };
const decide = ({ session, state }: Both, context = CONTEXT) =>
  decideForEnemy(session, state, context);
const enemyTurn = (context = CONTEXT) => turnOf('enemy-1', begin(context), context);

/** Everybody fights: characters go for the first enemy with what they have. */
function playOn(both: Both, commands: number, context: CombatContext = CONTEXT) {
  let current = both;
  const events: CombatEvent[] = [];
  for (let count = 0; count < commands && !current.state.outcome; count += 1) {
    const { phase } = current.state.turns;
    const isEnemy =
      phase.status !== 'between-rounds' &&
      !current.state.characterIds.includes(phase.participantId);
    const result = ok(
      command(
        current,
        phase.status === 'between-rounds'
          ? { type: 'begin-round' }
          : isEnemy
            ? { type: 'advance-enemy' }
            : {
                type: phase.status === 'awaiting-turn' ? 'start-turn' : 'end-turn',
                characterId: phase.participantId,
              },
        context,
      ),
    );
    events.push(...result.events);
    current = result;
  }
  return { session: current.session, state: current.state, events };
}

describe('enemies', () => {
  const melee = contextWith({
    definitions: { enemies: [{ ...BANDIT, abilityIds: ['pinch'] }] },
  });

  it('only decide in their own turn', () => {
    expect(decide(turnOf('a'))).toBeNull();
    expect(decide(begin())).toBeNull();
    const both = turnOf('enemy-1');
    expect(currentParticipant(both.state.turns)).toBe('enemy-1');
  });

  it('attack within range, and end the turn when nothing is left', () => {
    let both = place(enemyTurn(melee), { 'enemy-1': { q: 0, r: 0 } });
    expect(decide(both, melee)).toMatchObject({ type: 'use-ability', abilityId: 'pinch' });
    both = ok(command(both, { type: 'advance-enemy' }, melee));
    both = ok(command(both, { type: 'advance-enemy' }, melee));
    expect(decide(both, melee)).toEqual({ type: 'end-turn', participantId: 'enemy-1' });
    const ended = ok(command(both, { type: 'advance-enemy' }, melee));
    expect(eventsOf(ended, 'turn-ended')).toHaveLength(1);
  });

  it('choose a hexagon from which they can attack', () => {
    const both = enemyTurn(melee);
    const decision = decide(both, melee);
    expect(decision).toMatchObject({ type: 'move', participantId: 'enemy-1' });
    const moved = ok(command(both, { type: 'advance-enemy' }, melee));
    expect(decide(moved, melee)).toMatchObject({ type: 'use-ability' });
  });

  it('approach when nobody is within reach, but not when they cannot move', () => {
    const slow = contextWith({
      definitions: {
        enemies: [{ ...BANDIT, abilityIds: ['pinch'], movementModifier: -2 }],
      },
    });
    const both = place(enemyTurn(slow), {
      'enemy-1': { q: 2, r: 0 },
      'enemy-2': { q: 2, r: -2 },
      a: { q: -2, r: 0 },
      b: { q: -2, r: 1 },
    });
    expect(decide(both, slow)).toEqual({
      type: 'move',
      participantId: 'enemy-1',
      destination: { q: 1, r: 0 },
    });
    const stuck = { ...slow, effects: effectsFrom({ 'enemy-1': { canMove: false } }) };
    expect(decide(both, stuck)).toMatchObject({ type: 'end-turn' });
  });

  it('queue behind each other, and can prefer the weakest', () => {
    const strict = (approach: 'nearest' | 'weakest') =>
      contextWith({
        definitions: {
          enemies: [
            {
              ...BANDIT,
              abilityIds: ['pinch'],
              movementModifier: -2,
              behavior: { ...BANDIT.behavior, approach },
            },
          ],
        },
        rules: { movement: { throughAllies: false, throughEnemies: false } },
      });
    // Only a corridor of three tiles is left, and the other enemy stands in it.
    const context = strict('nearest');
    const both = enemyTurn(context);
    const corridor = {
      ...both,
      state: {
        ...both.state,
        terrainChanges: [...both.state.board.tiles.values()]
          .filter(({ coordinate }) => coordinate.r !== 0)
          .map(({ coordinate }) => ({
            useId: 'x',
            coordinate,
            terrainId: 'wall',
            traversable: false,
            movementCost: 1,
            duration: null,
          })),
      },
    };
    const queue = { a: { q: -2, r: 0 }, b: { q: -2, r: 1 }, 'enemy-1': { q: 2, r: 0 } };
    expect(decide(place(corridor, { ...queue, 'enemy-2': ENEMY_TWO }), context)).toMatchObject({
      type: 'move',
      destination: { q: 1, r: 0 },
    });
    expect(decide(place(corridor, { ...queue, 'enemy-2': { q: 1, r: 0 } }), context)).toMatchObject(
      { type: 'end-turn' },
    );

    const open = place(both, {
      'enemy-1': { q: 0, r: 0 },
      'enemy-2': { q: 2, r: -2 },
      a: { q: 0, r: -2 },
      b: { q: -2, r: 2 },
    });
    const weakened = {
      ...open,
      ...changeHealth(open.session, { characterId: 'b', amount: -12, reason: 'test' }, RULES),
    };
    expect(decide(weakened, strict('weakest'))).toMatchObject({ destination: { q: -1, r: 1 } });
    expect(decide(open, strict('nearest'))).toMatchObject({ destination: { q: 0, r: -1 } });
  });

  it('choose between abilities by their score, and respect cooldowns', () => {
    const fiery = contextWith({
      definitions: { enemies: [{ ...BANDIT, abilityIds: ['pinch', 'spark'] }] },
    });
    const both = place(enemyTurn(fiery), { 'enemy-1': { q: 0, r: 0 } });
    // Spark always hits, and burns.
    expect(decide(both, fiery)).toMatchObject({ abilityId: 'spark' });
    const after = ok(command(both, { type: 'advance-enemy' }, fiery));
    expect(decide(after, fiery)).toMatchObject({ abilityId: 'pinch' });
  });

  it('avoid hitting each other', () => {
    const careful = contextWith({
      definitions: { enemies: [{ ...BANDIT, abilityIds: ['blast'] }] },
    });
    const both = place(enemyTurn(careful), {
      'enemy-1': { q: 2, r: 0 },
      'enemy-2': { q: 0, r: 0 },
      a: { q: -1, r: 0 },
      b: { q: 2, r: -2 },
    });
    const decision = decide(both, careful);
    if (decision?.type !== 'use-ability') throw new Error('Expected an ability');
    const { q, r } = decision.target;
    expect(Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r))).toBeGreaterThan(1);
  });

  it('damage characters through the session, until the party is defeated', () => {
    const both = begin();
    const { session, state, events } = playOn(both, 400);
    expect(state.outcome).toBe('defeat');
    expect([healthOf({ session, state }, 'a'), healthOf({ session, state }, 'b')]).toEqual([0, 0]);
    expect(events.filter(({ type }) => type === 'combat-ended')).toHaveLength(1);
    expect(events.some(({ type }) => type === 'health-changed')).toBe(true);
    expect(playOn(both, 400)).toEqual({ session, state, events });
  });
});

describe('saving', () => {
  const save = ({ session, state }: Both): Both => {
    const restored = deserializeSession(jsonCopy(serializeSession(session)), RULES);
    return {
      session: restored,
      state: deserializeCombat(jsonCopy(serializeCombat(state)), restored, CONTEXT.catalog),
    };
  };

  it('continues identically from anywhere, without rolling initiative again', () => {
    const both = begin();
    const expected = playOn(both, 40);
    for (const pause of [0, 1, 2, 5, 11, 23]) {
      const saved = save(playOn(both, pause));
      const { session, state } = playOn(saved, 40 - pause);
      expect(state).toEqual(expected.state);
      expect(session).toEqual(expected.session);
    }
  });

  it('keeps cooldowns, uses, terrain and the outcome', () => {
    const start = place(turnOf('a'), { 'enemy-1': { q: 0, r: 0 } });
    const act = (both: Both, abilityId: string, q: number, r: number) =>
      ok(command(both, { type: 'use-ability', characterId: 'a', abilityId, target: { q, r } }));
    for (const both of [
      act(act(start, 'spark', 0, 0), 'wall', 0, -1),
      act(start, 'blast', 0, 0),
      playOn(begin(), 400),
    ]) {
      expect(save(both).state).toEqual(both.state);
    }
  });

  it.each<[string, Record<string, unknown>]>([
    ['another version', { version: 2 }],
    ['an unknown arena', { arenaId: 'nowhere' }],
    ['an unknown character', { characterIds: ['a', 'x'] }],
    ['a missing position', { positions: { a: { q: 0, r: 0 } } }],
    ['an unknown outcome', { outcome: 'draw' }],
    ['a victory over living enemies', { outcome: 'victory' }],
    ['a broken generator', { random: {} }],
    ['a negative count', { actionCount: -1 }],
    [
      'the cooldown of a stranger',
      {
        cooldowns: [
          {
            owner: { kind: 'participant', id: 'x' },
            abilityId: 'spark',
            duration: { clock: 'combat', startedAt: 0, rounds: 1 },
          },
        ],
      },
    ],
    [
      'a duration from the future',
      {
        cooldowns: [
          {
            owner: { kind: 'participant', id: 'a' },
            abilityId: 'spark',
            duration: { clock: 'combat', startedAt: 7, rounds: 1 },
          },
        ],
      },
    ],
    [
      'a defeated enemy with a turn',
      {
        enemies: ['enemy-1', 'enemy-2'].map((participantId, index) => ({
          participantId,
          definitionId: BANDIT.id,
          health: index,
        })),
      },
    ],
  ])('rejects %s', (_, change) => {
    const { session, state } = begin();
    const data = { ...(jsonCopy(serializeCombat(state)) as object), ...change };
    expect(() => deserializeCombat(data, session, CONTEXT.catalog)).toThrow();
  });

  it('keeps definitions as plain data', () => {
    expect(jsonCopy(DEFINITIONS)).toEqual(DEFINITIONS);
  });
});
