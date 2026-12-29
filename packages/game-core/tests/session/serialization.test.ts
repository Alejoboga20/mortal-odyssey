import { describe, expect, it } from 'vitest';

import {
  changeTraversal,
  createGameSession,
  deserializeSession,
  resolveCheck,
  BINARY_OUTCOME_POLICY,
  serializeSession,
  suspendSession,
  type GameSession,
  type SessionCommand,
} from '../../src/index.js';
import { jsonCopy } from '../characters/helpers.js';
import { createTestSession, done, PILE, play, RIVER, RULES, startedSession } from './helpers.js';

const COMMANDS: readonly SessionCommand[] = [
  { type: 'begin-round' },
  { type: 'start-turn', characterId: 'a' },
  { type: 'move-character', characterId: 'a', destination: PILE },
  { type: 'collect-items', characterId: 'a', cacheId: 'pile', policy: 'partial' },
  { type: 'move-character', characterId: 'a', destination: { q: 0, r: 0 } },
  { type: 'deposit-items', characterId: 'a', items: 'all-resources', policy: 'partial' },
  { type: 'end-turn', characterId: 'a' },
  { type: 'start-turn', characterId: 'b' },
];
const restored = (session: GameSession) =>
  deserializeSession(jsonCopy(serializeSession(session)), RULES);

describe('saving', () => {
  it('gives back the same session after every command', () => {
    let session = createTestSession(['ana', 'bruno']);
    for (const command of COMMANDS) {
      session = play(session, [command]);
      expect(restored(session)).toEqual(session);
    }
  });

  it('continues with the same dice as if it had not been saved', () => {
    const check = {
      checkId: 'test',
      characterId: 'b',
      skillId: 'lore',
      difficulty: 10,
      policy: BINARY_OUTCOME_POLICY,
    };
    const later: SessionCommand[] = [
      { type: 'end-turn', characterId: 'b' },
      { type: 'start-turn', characterId: 'c' },
    ];
    const session = play(createTestSession(), COMMANDS);
    const reloaded = restored(session);
    expect(play(reloaded, later)).toEqual(play(session, later));
    expect(resolveCheck(reloaded, check, RULES)).toEqual(resolveCheck(session, check, RULES));
  });

  it('keeps traversal changes and suspended turns', () => {
    const { session } = changeTraversal(startedSession(), {
      changeId: 'storm',
      cause: { system: 'divine', id: 'wrath' },
      coordinates: [RIVER],
      effect: { kind: 'cost', amount: 2 },
      rounds: 3,
    });
    const suspended = done(suspendSession(session, 'combat')).session;
    expect(restored(suspended)).toEqual(suspended);
  });
});

it('gives the same session for the same seed and commands', () => {
  const run = () => JSON.stringify(serializeSession(play(createTestSession(), COMMANDS)));
  expect(run()).toBe(run());
});

describe('invalid data', () => {
  const data = () => jsonCopy(serializeSession(startedSession())) as Record<string, unknown>;

  it.each<[string, Record<string, unknown>]>([
    ['another version', { version: 2 }],
    ['a negative revision', { revision: -1 }],
    ['no scenario', { scenarioId: '' }],
    ['a missing position', { positions: { a: { q: 0, r: 0 } } }],
    ['a position beside the board', { settlement: { q: 50, r: 0 } }],
    ['knowledge of no tile', { exploration: { '50,0': 'visible' } }],
    ['no generators', { random: {} }],
    ['an empty cache', { caches: [{ id: 'x', position: { q: 0, r: 0 }, items: [] }] }],
    [
      'an item that exists twice',
      {
        caches: [
          {
            id: 'x',
            position: { q: 0, r: 0 },
            items: [{ kind: 'instance', itemId: 'test-tongs', instanceId: 'tongs-1' }],
          },
        ],
      },
    ],
    [
      'a combat duration on the overworld',
      {
        traversalChanges: [
          {
            changeId: 'x',
            cause: { system: 'divine', id: 'x' },
            coordinates: [{ q: 0, r: 0 }],
            effect: { kind: 'block' },
            duration: { clock: 'combat', startedAt: 0, rounds: 1 },
          },
        ],
      },
    ],
  ])('is rejected: %s', (_, changes) => {
    expect(() => deserializeSession({ ...data(), ...changes }, RULES)).toThrow();
    expect(() => deserializeSession(data(), RULES)).not.toThrow();
  });
});

it('rejects parts that do not belong together', () => {
  const session = createTestSession();
  const inventories = { a: { characterId: 'b', slots: [], equipment: {}, drachmas: 0 } };
  expect(() => createGameSession({ ...session, inventories }, RULES)).toThrow('inventory of a');
  const [first] = session.board.tiles.values();
  if (!first) throw new Error('There are no tiles');
  const tiles = new Map(session.board.tiles).set('-4,0', { ...first, movementCost: 0.5 });
  expect(() =>
    createGameSession({ ...session, board: { ...session.board, tiles } }, RULES),
  ).toThrow('the cost of');
});
