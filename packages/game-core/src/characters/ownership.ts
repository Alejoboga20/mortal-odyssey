import type { CharacterId } from './character.js';
import { CharacterError } from './errors.js';
import { PARTY_SIZE } from './party.js';
import { checkedIdentifier, checkedList, checkedRecord, ownValue } from './validation.js';

/** A person who takes part. An open identifier: neither a device nor an account. */
export type HumanPlayerId = string;

/**
 * Which human player controls each character. Plain JSON-compatible data, separate from the party:
 * changing it cannot change a character, and it says nothing about turns or devices.
 */
export interface CharacterOwnership {
  /** One to four, in a stable order. */
  readonly playerIds: readonly HumanPlayerId[];
  /** One owner per character, so a character cannot have two. */
  readonly owners: Readonly<Record<CharacterId, HumanPlayerId>>;
}

/**
 * Deals the characters in turns: 4, 2 + 2, 2 + 1 + 1 or 1 + 1 + 1 + 1. Use it again when the number of
 * human players changes.
 *
 * @param characterIds Those of the party, in its order.
 * @throws CharacterError when there are not one to four different human players.
 */
export function distributeCharacters(
  characterIds: readonly CharacterId[],
  playerIds: readonly HumanPlayerId[],
): CharacterOwnership {
  const owners = characterIds.map((id, index) => [id, playerIds[index % playerIds.length]]);
  return checkedOwnership(characterIds, playerIds, Object.fromEntries(owners));
}

export function charactersOwnedBy(
  ownership: CharacterOwnership,
  playerId: HumanPlayerId,
): readonly CharacterId[] {
  return Object.keys(ownership.owners).filter((id) => ownership.owners[id] === playerId);
}

/**
 * Gives characters to other human players, all at once. Exchanging two characters takes one call.
 *
 * @throws CharacterError when a character or human player does not exist, or a human player would have
 * no character.
 */
export function reassignCharacters(
  ownership: CharacterOwnership,
  changes: Readonly<Record<CharacterId, HumanPlayerId>>,
): CharacterOwnership {
  return checkedOwnership(Object.keys(ownership.owners), ownership.playerIds, {
    ...ownership.owners,
    ...changes,
  });
}

/**
 * Restores an ownership from parsed JSON, which is not trusted.
 *
 * @param characterIds Those of the party it belongs to.
 * @throws CharacterError when the data does not give each character one of the human players.
 */
export function deserializeOwnership(
  characterIds: readonly CharacterId[],
  data: unknown,
): CharacterOwnership {
  const { playerIds, owners } = checkedRecord(data, 'ownership data');
  return checkedOwnership(characterIds, playerIds, owners);
}

function checkedOwnership(
  characterIds: readonly CharacterId[],
  players: unknown,
  ownersByCharacter: unknown,
): CharacterOwnership {
  const playerIds = checkedList(players, 'human players').map((id) =>
    checkedIdentifier(id, 'human player'),
  );
  const count = playerIds.length;
  if (count < 1 || count > PARTY_SIZE || new Set(playerIds).size !== count) {
    throw invalid(`expected 1 to ${PARTY_SIZE} different human players`);
  }
  if (characterIds.length !== PARTY_SIZE || new Set(characterIds).size !== PARTY_SIZE) {
    throw invalid(`expected ${PARTY_SIZE} different characters`);
  }

  const record = checkedRecord(ownersByCharacter, 'owners');
  for (const id of Object.keys(record)) {
    if (!characterIds.includes(id)) throw invalid(`${id} is not a character of the party`);
  }
  const owners: Record<CharacterId, HumanPlayerId> = {};
  for (const id of characterIds) {
    const owner = ownValue(record, checkedIdentifier(id, 'character'));
    if (typeof owner !== 'string' || !playerIds.includes(owner)) {
      throw invalid(`${id} has no human player who takes part`);
    }
    owners[id] = owner;
  }
  for (const id of playerIds) {
    if (!Object.values(owners).includes(id)) throw invalid(`${id} has no character`);
  }
  return { playerIds, owners };
}

function invalid(reason: string): CharacterError {
  return new CharacterError('invalid-ownership', `Invalid ownership: ${reason}`);
}
