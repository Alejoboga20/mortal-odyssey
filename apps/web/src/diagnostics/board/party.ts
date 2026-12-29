import {
  charactersOwnedBy,
  distributeCharacters,
  reassignCharacters,
  type CharacterOwnership,
} from '@mortal-odyssey/game-core';

import { LOCAL_PLAYER_SLOTS, type LocalPlayerSlot } from '../../input/index.ts';

/*
 * Relates the human players of game-core, which are identifiers, to the local player slots of the
 * input system. The session never mentions slots or devices.
 */

/** A party always begins with exactly four characters, however many people play. */
export const CHARACTER_IDS = ['character-1', 'character-2', 'character-3', 'character-4'] as const;
export type CharacterId = (typeof CHARACTER_IDS)[number];

export const PLAYER_COUNTS = [1, 2, 3, 4] as const;
export type PlayerCount = (typeof PLAYER_COUNTS)[number];

export const playerIdOf = (slot: LocalPlayerSlot): string => `player-${slot}`;

/** The slots that take part, in order. */
export const playersOf = ({ playerIds }: CharacterOwnership): readonly LocalPlayerSlot[] =>
  LOCAL_PLAYER_SLOTS.filter((slot) => playerIds.includes(playerIdOf(slot)));

export function ownerOf({ owners }: CharacterOwnership, id: CharacterId): LocalPlayerSlot {
  const slot = LOCAL_PLAYER_SLOTS.find((each) => playerIdOf(each) === owners[id]);
  if (slot === undefined) throw new RangeError(`${id} belongs to nobody who has a slot`);
  return slot;
}

/** Deals the characters in turns: 4, 2 + 2, 2 + 1 + 1 or 1 + 1 + 1 + 1. */
export const dealCharacters = (count: PlayerCount): CharacterOwnership =>
  distributeCharacters(CHARACTER_IDS, LOCAL_PLAYER_SLOTS.slice(0, count).map(playerIdOf));

/**
 * Gives a character to another player. If the previous owner would be left without any, they get
 * the new owner's first character in exchange, like devices that swap slots.
 *
 * @throws RangeError when the new owner does not take part.
 */
export function assignCharacter(
  ownership: CharacterOwnership,
  id: CharacterId,
  slot: LocalPlayerSlot,
): CharacterOwnership {
  const next = playerIdOf(slot);
  const previous = playerIdOf(ownerOf(ownership, id));
  if (previous === next) return ownership;
  const [exchanged] = charactersOwnedBy(ownership, next);
  const isLast = charactersOwnedBy(ownership, previous).length === 1;
  return reassignCharacters(ownership, {
    [id]: next,
    ...(exchanged !== undefined && isLast && { [exchanged]: previous }),
  });
}

/** The same player's next character, or the same one if there is no other. */
export function nextCharacter(ownership: CharacterOwnership, id: CharacterId): CharacterId {
  const own = CHARACTER_IDS.filter((each) => ownership.owners[each] === ownership.owners[id]);
  return own[(own.indexOf(id) + 1) % own.length] ?? id;
}
