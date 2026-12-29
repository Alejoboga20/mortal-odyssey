import { describe, expect, it } from 'vitest';

import {
  activeTurn,
  countItem,
  currentParticipant,
  explorationStatus,
  findPath,
  knownBoard,
  planMovement,
  serializeSession,
  type GameSession,
  type SessionCommand,
} from '../../src/index.js';
import { PARTY_IDS } from '../characters/helpers.js';
import {
  BELT,
  createTestSession,
  done,
  execute,
  PILE,
  play,
  refusal,
  RIVER,
  RULES,
  stack,
  startedSession,
  TONGS,
} from './helpers.js';

const running = ({ turns }: GameSession) => {
  if (turns.context !== 'exploration') throw new Error('Suspended');
  return turns;
};
const budgets = (session: GameSession) => {
  const turn = activeTurn(running(session));
  return { movement: turn?.budgets.movement.remaining, action: turn?.budgets.action.remaining };
};
const wood = (session: GameSession, id: string) => {
  const inventory = session.inventories[id];
  return inventory ? countItem(inventory, 'wood') : undefined;
};
const move = (characterId: string, q: number, r: number): SessionCommand => ({
  type: 'move-character',
  characterId,
  destination: { q, r },
});

describe('turns', () => {
  it('plays a round in the order of the party, and begins the next', () => {
    let session = play(createTestSession(), [{ type: 'begin-round' }]);
    for (const characterId of PARTY_IDS) {
      expect(currentParticipant(running(session))).toBe(characterId);
      session = play(session, [
        { type: 'start-turn', characterId },
        { type: 'end-turn', characterId },
      ]);
    }
    expect(running(session)).toMatchObject({
      round: 1,
      phase: { status: 'between-rounds' },
      clock: { elapsedRounds: 1 },
    });
    expect(running(play(session, [{ type: 'begin-round' }]))).toMatchObject({ round: 2 });
  });

  it('allocates movement from the die of the session and the modifiers of the character', () => {
    const plain = startedSession();
    const turn = activeTurn(running(plain));
    expect(turn?.allocations.movement).toMatchObject({
      points: turn?.allocations.movement.roll?.total,
    });
    expect(budgets(plain)).toMatchObject({ action: 2 });

    // The tongs add one point, but only from the next turn.
    const equip = { type: 'equip-item', characterId: 'a', ...TONGS, equipmentSlot: 'secondary' };
    const equipped = play(plain, [equip as SessionCommand]);
    expect(budgets(equipped).movement).toBe(budgets(plain).movement);
    const others = PARTY_IDS.slice(1).flatMap((characterId): SessionCommand[] => [
      { type: 'start-turn', characterId },
      { type: 'end-turn', characterId },
    ]);
    const next = play(equipped, [
      { type: 'end-turn', characterId: 'a' },
      ...others,
      { type: 'begin-round' },
      { type: 'start-turn', characterId: 'a' },
    ]);
    expect(activeTurn(running(next))?.allocations.movement.modifiers).toEqual([
      { source: 'character', amount: 1 },
    ]);
  });
});

describe('authority', () => {
  it('needs the player of the character, whose turn it is', () => {
    const session = startedSession(['ana', 'bruno']);
    expect(refusal(execute(session, move('a', -1, 0), 'bruno')).reason).toBe(
      'not-controlled-by-player',
    );
    expect(refusal(execute(session, move('b', -1, 0), 'bruno')).reason).toBe(
      'not-current-participant',
    );
    expect(refusal(execute(session, move('a', -1, 0), 'carla')).reason).toBe('unknown-player');
    expect(refusal(execute(session, move('z', -1, 0), 'ana')).reason).toBe('unknown-character');
    expect(execute(session, move('a', -1, 0), 'ana').ok).toBe(true);
  });

  it('refuses a command that was already carried out', () => {
    const session = startedSession();
    const authority = { playerId: 'ana', expectedRevision: session.revision };
    const moved = done(execute(session, move('a', -1, 0))).session;
    expect(moved.revision).toBe(authority.expectedRevision + 1);
    // The same message again, as a client could send it.
    const back = done(execute(moved, move('a', 0, 0))).session;
    expect(refusal(execute({ ...back, revision: 99 }, move('a', 0, 0))).reason).toBe(
      'already-there',
    );
    expect(back.revision).not.toBe(authority.expectedRevision);
  });

  it.each([
    [['ana'], [4]],
    [
      ['ana', 'bruno'],
      [2, 2],
    ],
    [
      ['ana', 'bruno', 'carla'],
      [2, 1, 1],
    ],
    [
      ['ana', 'bruno', 'carla', 'dario'],
      [1, 1, 1, 1],
    ],
  ])('lets %j control the party', (players, sizes) => {
    let session = createTestSession(players);
    const { owners } = session.ownership;
    expect(
      players.map((id) => Object.values(owners).filter((owner) => owner === id).length),
    ).toEqual(sizes);
    session = play(session, [{ type: 'begin-round' }]);
    for (const characterId of PARTY_IDS) {
      session = play(session, [
        { type: 'start-turn', characterId },
        { type: 'end-turn', characterId },
      ]);
    }
    expect(running(session).clock.elapsedRounds).toBe(1);
  });

  it('hands characters over without touching them', () => {
    const session = startedSession(['ana', 'bruno']);
    const owners = { ...session.ownership.owners, a: 'bruno', b: 'ana' };
    const ownership = { ...session.ownership, owners };
    const changed = done(execute(session, { type: 'assign-characters', ownership })).session;
    expect(changed).toEqual({ ...session, ownership, revision: session.revision + 1 });
    const nobody = { ...ownership, owners: { a: 'ana', b: 'ana', c: 'ana', d: 'ana' } };
    expect(refusal(execute(session, { type: 'assign-characters', ownership: nobody })).reason).toBe(
      'invalid-ownership',
    );
  });
});

describe('movement', () => {
  it('pays for the path of the engine, and lifts the fog on the way', () => {
    const session = startedSession();
    const route = findPath(knownBoard(session), { q: 0, r: 0 }, { q: -3, r: 0 });
    expect(planMovement(session, 'a', { q: -3, r: 0 })).toEqual(route);
    const { session: moved, events } = done(execute(session, move('a', -3, 0)));
    expect(moved.positions).toEqual({ ...session.positions, a: { q: -3, r: 0 } });
    expect(budgets(moved).movement).toBe((budgets(session).movement ?? 0) - 3);
    expect(events.map(({ type }) => type)).toEqual([
      'movement-points-spent',
      'character-moved',
      'tiles-discovered',
    ]);
    expect(explorationStatus(moved.exploration, { q: -4, r: 0 })).toBe('visible');
    expect(explorationStatus(session.exploration, { q: -4, r: 0 })).toBe('unknown');
    expect(session.positions.a).toEqual({ q: 0, r: 0 });
  });

  it.each([
    ['tile-not-on-board', { q: 9, r: 0 }],
    ['tile-not-discovered', { q: 0, r: 4 }],
    ['no-known-way', RIVER],
    ['already-there', { q: 0, r: 0 }],
  ])('refuses with %s', (reason, { q, r }) => {
    const session = startedSession();
    const before = JSON.stringify(serializeSession(session));
    expect(refusal(execute(session, move('a', q, r))).reason).toBe(reason);
    expect(JSON.stringify(serializeSession(session))).toBe(before);
  });

  it('refuses a way that is too long, and says what is missing', () => {
    let session = startedSession();
    const points = budgets(session).movement ?? 0;
    for (let step = 0; step < points; step += 1) {
      session = play(session, [move('a', step % 2 === 0 ? -1 : 0, 0)]);
    }
    expect(budgets(session).movement).toBe(0);
    const to = points % 2 === 0 ? -1 : 0;
    expect(refusal(execute(session, move('a', to, 0)))).toEqual({
      ok: false,
      reason: 'insufficient-points',
      missing: { movement: 1, action: 0 },
    });
  });
});

describe('items', () => {
  const atPile = () => play(startedSession(), [move('a', PILE.q, PILE.r)]);
  const collect = (policy: 'partial' | 'all-or-nothing'): SessionCommand => ({
    type: 'collect-items',
    characterId: 'a',
    cacheId: 'pile',
    policy,
  });

  it('takes what fits, and leaves the rest where it was', () => {
    const { session, events } = done(execute(atPile(), collect('partial')));
    expect(wood(session, 'a')).toBe(20);
    expect(session.caches).toEqual([{ id: 'pile', position: PILE, items: [stack('wood', 14)] }]);
    expect(events.at(-1)).toMatchObject({
      type: 'items-collected',
      accepted: [stack('wood', 16), stack('metal', 3)],
      remaining: [stack('wood', 14)],
    });
    expect(budgets(session).action).toBe(1);
  });

  it('refuses everything together, and charges nothing', () => {
    const session = atPile();
    expect(refusal(execute(session, collect('all-or-nothing')))).toMatchObject({
      reason: 'inventory',
      failures: [{ reason: 'carry-limit', itemId: 'wood', quantity: 14 }],
    });
    expect(budgets(session).action).toBe(2);
    expect(refusal(execute(startedSession(), collect('partial'))).reason).toBe('not-at-cache');
  });

  it('is finite', () => {
    const rich = {
      ...RULES,
      carryingCapacity: {
        maximumSlots: 16,
        resourceLimits: { ...RULES.carryingCapacity.resourceLimits, wood: 99 },
      },
    };
    const emptied = play(atPile(), [collect('partial')], rich);
    expect(emptied.caches).toEqual([]);
    expect(refusal(execute(emptied, collect('partial'), 'ana', rich)).reason).toBe('unknown-cache');
  });

  it('is given on the same tile only', () => {
    const give = (toCharacterId: string, quantity = 3): SessionCommand => ({
      type: 'give-items',
      characterId: 'a',
      toCharacterId,
      items: [stack('wood', quantity)],
      policy: 'all-or-nothing',
    });
    const session = startedSession();
    const given = play(session, [give('b')]);
    expect([wood(given, 'a'), wood(given, 'b')]).toEqual([1, 3]);
    expect(refusal(execute(session, give('d')))).toMatchObject({
      failures: [{ reason: 'unauthorized' }],
    });
    expect(refusal(execute(session, give('b', 5)))).toMatchObject({
      failures: [{ reason: 'insufficient-items', quantity: 1 }],
    });
    expect(refusal(execute(session, give('nobody'))).reason).toBe('unknown-character');
    expect(() => execute(session, give('b', -1))).toThrow(RangeError);
  });

  it('gives drachmas that exist', () => {
    const give = (toCharacterId: string, amount: number): SessionCommand => ({
      type: 'give-drachmas',
      characterId: 'a',
      toCharacterId,
      amount,
    });
    const session = play(startedSession(), [give('b', 4)]);
    expect(session.inventories).toMatchObject({ a: { drachmas: 6 }, b: { drachmas: 14 } });
    expect(refusal(execute(session, give('b', 7)))).toMatchObject({
      failures: [{ reason: 'insufficient-funds', quantity: 1 }],
    });
    expect(refusal(execute(session, give('d', 1)))).toMatchObject({
      failures: [{ reason: 'unauthorized' }],
    });
  });

  it('is stored at the settlement only, and withdrawn within the limits', () => {
    const deposit: SessionCommand = {
      type: 'deposit-items',
      characterId: 'a',
      items: 'all-resources',
      policy: 'partial',
    };
    const withdraw = (quantity: number, policy: 'partial' | 'all-or-nothing'): SessionCommand => ({
      type: 'withdraw-items',
      characterId: 'a',
      items: [stack('wood', quantity)],
      policy,
    });
    const loaded = play(atPile(), [collect('partial')]);
    expect(refusal(execute(loaded, deposit))).toMatchObject({
      failures: [{ reason: 'unauthorized' }],
    });
    const stored = play(loaded, [move('a', 0, 0), deposit]);
    expect(stored.storage.items).toEqual([stack('metal', 3), stack('wood', 20)]);
    expect(wood(stored, 'a')).toBe(0);

    const twice = play(stored, [
      withdraw(5, 'all-or-nothing'),
      { ...deposit, items: [stack('wood', 5)] },
    ]);
    expect(twice.storage).toEqual(stored.storage);
    const more = { ...stored, storage: { items: [stack('wood', 50)] } };
    expect(refusal(execute(more, withdraw(21, 'all-or-nothing')))).toMatchObject({
      failures: [{ reason: 'carry-limit', quantity: 1 }],
    });
    const partial = play(more, [withdraw(21, 'partial')]);
    expect(partial.storage.items).toEqual([stack('wood', 30)]);
    expect(wood(partial, 'a')).toBe(20);
  });

  it('changes health limits and capacity while equipped', () => {
    const equipped = play(startedSession(), [
      { type: 'equip-item', characterId: 'a', ...BELT, equipmentSlot: 'accessory' },
    ]);
    expect(Object.keys(equipped.inventories.a?.equipment ?? {})).toEqual(['accessory']);
    // Two more CON give three more health, once healed.
    const [first] = equipped.party.characters;
    const healthy = {
      ...equipped,
      party: {
        ...equipped.party,
        characters: [{ ...first, currentHealth: 16 }, ...equipped.party.characters.slice(1)],
      },
    } as unknown as GameSession;
    const { session } = done(
      execute(healthy, { type: 'unequip-item', characterId: 'a', equipmentSlot: 'accessory' }),
    );
    expect(session.party.characters[0].currentHealth).toBe(13);
    expect(
      refusal(
        execute(session, { type: 'unequip-item', characterId: 'a', equipmentSlot: 'accessory' }),
      ).reason,
    ).toBe('insufficient-points');
  });
});

it('rejects a command that it does not know', () => {
  const command = { type: 'win', characterId: 'a' } as unknown as SessionCommand;
  expect(() => execute(startedSession(), command)).toThrow(RangeError);
});
