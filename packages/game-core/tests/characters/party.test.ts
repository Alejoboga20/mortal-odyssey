import { describe, expect, it } from 'vitest';

import {
  allocatePoints,
  applyLevelMilestone,
  availablePoints,
  changeCharacterHealth,
  charactersOwnedBy,
  createParty,
  deserializeOwnership,
  deserializeParty,
  distributeCharacters,
  getPartyCharacter,
  partyLevel,
  reassignCharacters,
  resolveCharacterStatistics,
  serializeParty,
  updatePartyCharacter,
  type CharacterErrorCode,
} from '../../src/index.js';
import {
  catalog,
  create,
  createTestParty,
  fourCharacters,
  jsonCopy,
  PARTY_IDS,
  rejection,
} from './helpers.js';

describe('composition', () => {
  it('keeps four characters in order, also of one profession', () => {
    const party = createTestParty();
    expect(party.characters.map(({ id }) => id)).toEqual(PARTY_IDS);
    expect(getPartyCharacter(party, 'c').id).toBe('c');
    expect(partyLevel(party)).toBe(1);
  });

  it('rejects any other number, repeated identifiers and characters of a higher level', () => {
    const characters = fourCharacters();
    const invalid = [
      [],
      characters.slice(1),
      [...characters, create({ id: 'e' })],
      [...characters.slice(1), create({ id: 'b' })],
      [...characters.slice(1), { ...create(), level: 2 }],
    ];
    for (const list of invalid) {
      expect(() => createParty(catalog, list)).toThrow(rejection('invalid-party'));
    }
  });

  it('replaces the state of one character', () => {
    const party = createTestParty();
    const hurt = changeCharacterHealth(catalog, getPartyCharacter(party, 'b'), -3);
    const updated = updatePartyCharacter(catalog, party, hurt);
    expect(updated.characters.map(({ currentHealth }) => currentHealth)).toEqual([13, 10, 13, 13]);
    expect(getPartyCharacter(party, 'b').currentHealth).toBe(13);
  });

  it('rejects strangers, another profession and a level of its own', () => {
    const party = createTestParty();
    const update = (character: ReturnType<typeof create>) => () =>
      updatePartyCharacter(catalog, party, character);
    expect(update(create({ id: 'e' }))).toThrow(rejection('unknown-character'));
    expect(update(create({ professionId: 'scribe' }))).toThrow(rejection('invalid-party'));
    expect(update({ ...create(), level: 2 })).toThrow(rejection('invalid-party'));
  });
});

describe('milestones', () => {
  it('raise the level of everyone and grant what the level defines', () => {
    const before = createTestParty();
    const party = applyLevelMilestone(catalog, before, 'act-1');
    expect(party.milestoneIds).toEqual(['act-1']);
    expect(partyLevel(before)).toBe(1);
    for (const character of party.characters) {
      expect(character.level).toBe(2);
      expect(availablePoints(catalog, character)).toEqual({ attributes: 5, skills: 3 });
      // The maximum rises. Nobody is healed.
      expect(resolveCharacterStatistics(catalog, character)).toMatchObject({
        currentHealth: 13,
        maximumHealth: 18,
      });
    }
  });

  it('allow values that level 1 does not', () => {
    const party = applyLevelMilestone(catalog, createTestParty(), 'act-1');
    const strong = allocatePoints(catalog, getPartyCharacter(party, 'a'), {
      attributes: { STR: 2 },
    });
    expect(getPartyCharacter(updatePartyCharacter(catalog, party, strong), 'a')).toEqual(strong);
  });

  it('count once, and stop at the highest level', () => {
    const party = applyLevelMilestone(catalog, createTestParty(), 'act-1');
    expect(() => applyLevelMilestone(catalog, party, 'act-1')).toThrow(
      rejection('duplicate-milestone'),
    );
    const highest = applyLevelMilestone(catalog, party, 'act-2');
    expect(() => applyLevelMilestone(catalog, highest, 'act-3')).toThrow(
      rejection('maximum-level'),
    );
    expect(() => applyLevelMilestone(catalog, party, '')).toThrow(rejection('invalid-identifier'));
  });

  it('are the only thing that is recorded: there is no experience', () => {
    expect(Object.keys(createTestParty())).toEqual(['characters', 'milestoneIds']);
  });
});

describe('serialization of a party', () => {
  const party = applyLevelMilestone(catalog, createTestParty(), 'act-1');

  it('survives JSON', () => {
    const data = jsonCopy(serializeParty(party));
    expect(deserializeParty(catalog, data)).toEqual(party);
  });

  it.each<[string, CharacterErrorCode, object]>([
    ['another version', 'invalid-data', { version: 2 }],
    ['three characters', 'invalid-party', { characters: party.characters.slice(1) }],
    ['a level without its milestone', 'invalid-party', { milestoneIds: [] }],
    ['a repeated milestone', 'duplicate-milestone', { milestoneIds: ['act-1', 'act-1'] }],
    ['no list of milestones', 'invalid-data', { milestoneIds: undefined }],
  ])('rejects %s', (_, code, changes) => {
    const data = { ...serializeParty(party), ...changes };
    expect(() => deserializeParty(catalog, data)).toThrow(rejection(code));
  });
});

describe('ownership', () => {
  const players = ['p1', 'p2', 'p3', 'p4'];

  it.each([
    [1, [4]],
    [2, [2, 2]],
    [3, [2, 1, 1]],
    [4, [1, 1, 1, 1]],
  ])('deals four characters to %i human players', (count, expected) => {
    const playerIds = players.slice(0, count);
    const ownership = distributeCharacters(PARTY_IDS, playerIds);
    expect(playerIds.map((id) => charactersOwnedBy(ownership, id).length)).toEqual(expected);
  });

  it('rejects no, too many and repeated human players', () => {
    for (const playerIds of [[], [...players, 'p5'], ['p1', 'p1']]) {
      expect(() => distributeCharacters(PARTY_IDS, playerIds)).toThrow(
        rejection('invalid-ownership'),
      );
    }
    expect(() => distributeCharacters(['a', 'b', 'c'], ['p1'])).toThrow(
      rejection('invalid-ownership'),
    );
  });

  it('reassigns without touching the party', () => {
    const party = createTestParty();
    const before = jsonCopy(party);
    const ownership = distributeCharacters(PARTY_IDS, ['p1', 'p2']);
    const changed = reassignCharacters(ownership, { a: 'p2' });
    expect(charactersOwnedBy(changed, 'p1')).toEqual(['c']);
    expect(charactersOwnedBy(changed, 'p2')).toEqual(['a', 'b', 'd']);
    expect(charactersOwnedBy(ownership, 'p1')).toEqual(['a', 'c']);
    expect(party).toEqual(before);
  });

  it('exchanges characters in one step', () => {
    const ownership = distributeCharacters(PARTY_IDS, players);
    expect(reassignCharacters(ownership, { a: 'p2', b: 'p1' }).owners).toEqual({
      a: 'p2',
      b: 'p1',
      c: 'p3',
      d: 'p4',
    });
  });

  it('rejects a player without characters, strangers and unknown characters', () => {
    const ownership = distributeCharacters(PARTY_IDS, players);
    for (const changes of [{ a: 'p2' }, { a: 'p5' }, { e: 'p1' }]) {
      expect(() => reassignCharacters(ownership, changes)).toThrow(rejection('invalid-ownership'));
    }
  });

  it('survives JSON, and rejects data that leaves a character without a player', () => {
    const ownership = distributeCharacters(PARTY_IDS, ['p1', 'p2', 'p3']);
    expect(deserializeOwnership(PARTY_IDS, jsonCopy(ownership))).toEqual(ownership);
    const { a, b, c } = ownership.owners;
    expect(() => deserializeOwnership(PARTY_IDS, { ...ownership, owners: { a, b, c } })).toThrow(
      rejection('invalid-ownership'),
    );
  });
});
