import { describe, expect, it } from 'vitest';

import {
  assignCharacter,
  CHARACTER_IDS,
  charactersOf,
  checkedParty,
  createParty,
  nextCharacter,
  PLAYER_COUNTS,
  playersOf,
  type Party,
  type PlayerCount,
} from './party.ts';

const sizes = (party: Party) =>
  playersOf(party).map((player) => charactersOf(party, player).length);

describe('distribution', () => {
  it.each([
    [1, [4]],
    [2, [2, 2]],
    [3, [2, 1, 1]],
    [4, [1, 1, 1, 1]],
  ] as const)('gives %i players four characters in total', (count, expected) => {
    const party = createParty(count);
    expect(sizes(party)).toEqual(expected);
    expect(Object.keys(party.owners)).toEqual([...CHARACTER_IDS]);
  });
});

describe('validation', () => {
  const { owners } = createParty(1);

  it('rejects a character without a participating owner', () => {
    expect(() => checkedParty({ playerCount: 1, owners: { ...owners, 'character-2': 2 } })).toThrow(
      'player 2, who does not play',
    );
  });

  it('rejects a player without a character', () => {
    expect(() => checkedParty({ playerCount: 2, owners })).toThrow('Player 2 has no character');
  });

  it('rejects any other number of characters or players', () => {
    const three = Object.fromEntries(Object.entries(owners).slice(0, 3)) as Party['owners'];
    expect(() => checkedParty({ playerCount: 1, owners: three })).toThrow('expected exactly');
    const five = { ...owners, 'character-5': 1 } as Party['owners'];
    expect(() => checkedParty({ playerCount: 1, owners: five })).toThrow('expected exactly');
    for (const count of [0, 5]) {
      expect(() => checkedParty({ playerCount: count as PlayerCount, owners })).toThrow(RangeError);
    }
  });
});

describe('assignCharacter', () => {
  it('moves a character, so that it never has two owners', () => {
    const party = assignCharacter(createParty(2), 'character-1', 2);
    expect(charactersOf(party, 1)).toEqual(['character-3']);
    expect(charactersOf(party, 2)).toEqual(['character-1', 'character-2', 'character-4']);
  });

  it('exchanges characters when a player would be left without any', () => {
    const party = assignCharacter(createParty(4), 'character-1', 3);
    expect(party.owners).toEqual({
      'character-1': 3,
      'character-2': 2,
      'character-3': 1,
      'character-4': 4,
    });
  });

  it('is valid whatever is assigned to whom', () => {
    for (const count of PLAYER_COUNTS) {
      let party = createParty(count);
      for (const id of [...CHARACTER_IDS, ...CHARACTER_IDS]) {
        for (const player of playersOf(party)) {
          party = assignCharacter(party, id, player);
          expect(party.owners[id]).toBe(player);
          expect(checkedParty(party)).toBe(party);
        }
      }
    }
  });

  it('rejects a player who does not take part', () => {
    expect(() => assignCharacter(createParty(2), 'character-1', 3)).toThrow(RangeError);
  });
});

describe('nextCharacter', () => {
  it('goes round the characters of one player', () => {
    const party = createParty(3);
    expect(nextCharacter(party, 'character-1')).toBe('character-4');
    expect(nextCharacter(party, 'character-4')).toBe('character-1');
    expect(nextCharacter(party, 'character-2')).toBe('character-2');
  });
});
