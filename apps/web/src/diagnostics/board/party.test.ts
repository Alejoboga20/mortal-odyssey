import { charactersOwnedBy, type CharacterOwnership } from '@mortal-odyssey/game-core';
import { describe, expect, it } from 'vitest';

import {
  assignCharacter,
  CHARACTER_IDS,
  dealCharacters,
  nextCharacter,
  ownerOf,
  PLAYER_COUNTS,
  playersOf,
} from './party.ts';

const ownersOf = (ownership: CharacterOwnership) =>
  CHARACTER_IDS.map((id) => ownerOf(ownership, id));

describe('dealing', () => {
  it.each([
    [1, [1, 1, 1, 1]],
    [2, [1, 2, 1, 2]],
    [3, [1, 2, 3, 1]],
    [4, [1, 2, 3, 4]],
  ] as const)('gives %i players four characters in total', (count, expected) => {
    const ownership = dealCharacters(count);
    expect(ownersOf(ownership)).toEqual(expected);
    expect(playersOf(ownership)).toHaveLength(count);
  });
});

describe('assignCharacter', () => {
  it('moves a character, so that it never has two owners', () => {
    const ownership = assignCharacter(dealCharacters(2), 'character-1', 2);
    expect(ownersOf(ownership)).toEqual([2, 2, 1, 2]);
  });

  it('exchanges characters when a player would be left without any', () => {
    const ownership = assignCharacter(dealCharacters(4), 'character-1', 3);
    expect(ownersOf(ownership)).toEqual([3, 2, 1, 4]);
  });

  it('leaves everyone with a character, whatever is assigned to whom', () => {
    for (const count of PLAYER_COUNTS) {
      let ownership = dealCharacters(count);
      for (const id of [...CHARACTER_IDS, ...CHARACTER_IDS]) {
        for (const slot of playersOf(ownership)) {
          ownership = assignCharacter(ownership, id, slot);
          expect(ownerOf(ownership, id)).toBe(slot);
          for (const playerId of ownership.playerIds) {
            expect(charactersOwnedBy(ownership, playerId)).not.toHaveLength(0);
          }
        }
      }
    }
  });

  it('rejects a player who does not take part', () => {
    expect(() => assignCharacter(dealCharacters(2), 'character-1', 3)).toThrow(RangeError);
  });
});

it('goes round the characters of one player', () => {
  const ownership = dealCharacters(3);
  expect(nextCharacter(ownership, 'character-1')).toBe('character-4');
  expect(nextCharacter(ownership, 'character-4')).toBe('character-1');
  expect(nextCharacter(ownership, 'character-2')).toBe('character-2');
});
