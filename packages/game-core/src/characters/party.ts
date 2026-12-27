import type { CharacterCatalog } from './catalog.js';
import { checkedCharacter, type Character, type CharacterId } from './character.js';
import { CharacterError } from './errors.js';
import { checkedIdentifier, checkedList, checkedRecord } from './validation.js';

/** However many people play. */
export const PARTY_SIZE = 4;

export type MilestoneId = string;
export type PartyCharacters = readonly [Character, Character, Character, Character];

/** Plain JSON-compatible data. Who controls the characters is kept apart, in `CharacterOwnership`. */
export interface Party {
  /** In a stable order, which is not the order of turns. */
  readonly characters: PartyCharacters;
  /** The milestones that raised the level, in order. The level is their number plus 1. */
  readonly milestoneIds: readonly MilestoneId[];
}

export const PARTY_DATA_VERSION = 1;

export interface PartyData extends Party {
  readonly version: typeof PARTY_DATA_VERSION;
}

/**
 * The party that begins a campaign.
 *
 * @throws CharacterError unless there are exactly four valid characters of level 1 with different
 * identifiers. Professions may repeat.
 */
export function createParty(catalog: CharacterCatalog, characters: readonly Character[]): Party {
  return checkedParty(catalog, { characters, milestoneIds: [] });
}

/** The level that all characters share. */
export function partyLevel(party: Party): number {
  return party.milestoneIds.length + 1;
}

/** @throws CharacterError when the character is not in the party. */
export function getPartyCharacter(party: Party, id: CharacterId): Character {
  const character = party.characters.find((candidate) => candidate.id === id);
  if (!character) {
    throw new CharacterError('unknown-character', `Character ${id} is not in the party`);
  }
  return character;
}

/**
 * Replaces the character with the same identifier by its new state. The order does not change.
 *
 * @throws CharacterError when there is no such character, the new state is invalid, or it changes the
 * profession or the level.
 */
export function updatePartyCharacter(
  catalog: CharacterCatalog,
  party: Party,
  character: Character,
): Party {
  if (getPartyCharacter(party, character.id).professionId !== character.professionId) {
    throw new CharacterError('invalid-party', `The profession of ${character.id} cannot change`);
  }
  return checkedParty(catalog, {
    ...party,
    characters: party.characters.map((current) =>
      current.id === character.id ? character : current,
    ),
  });
}

/**
 * Raises the whole party by one level for a milestone of the main narrative. This is the only way to
 * gain levels. Points become available and permanent bonuses apply; current health does not change.
 *
 * @throws CharacterError when the milestone was applied before or the party has the highest level.
 */
export function applyLevelMilestone(
  catalog: CharacterCatalog,
  party: Party,
  milestoneId: MilestoneId,
): Party {
  if (party.milestoneIds.includes(milestoneId)) {
    throw new CharacterError('duplicate-milestone', `Milestone ${milestoneId} was applied before`);
  }
  const level = partyLevel(party) + 1;
  if (level > catalog.rules.levels.length) {
    throw new CharacterError('maximum-level', 'The party already has the highest level');
  }
  return checkedParty(catalog, {
    characters: party.characters.map((character) => ({ ...character, level })),
    milestoneIds: [...party.milestoneIds, milestoneId],
  });
}

export function serializeParty({ characters, milestoneIds }: Party): PartyData {
  return { version: PARTY_DATA_VERSION, characters, milestoneIds };
}

/**
 * Restores a party from parsed JSON, which is not trusted.
 *
 * @throws CharacterError when the data is not a valid party of a supported version.
 */
export function deserializeParty(catalog: CharacterCatalog, data: unknown): Party {
  const record = checkedRecord(data, 'party data');
  if (record.version !== PARTY_DATA_VERSION) {
    throw new CharacterError(
      'invalid-data',
      `Unsupported party data version ${JSON.stringify(record.version)}`,
    );
  }
  return checkedParty(catalog, record);
}

function checkedParty(
  catalog: CharacterCatalog,
  data: { readonly characters?: unknown; readonly milestoneIds?: unknown },
): Party {
  const milestoneIds = checkedList(data.milestoneIds, 'milestones').map((id) =>
    checkedIdentifier(id, 'milestone'),
  );
  if (new Set(milestoneIds).size !== milestoneIds.length) {
    throw new CharacterError('duplicate-milestone', 'Invalid party: a milestone is repeated');
  }

  const characters = checkedList(data.characters, 'characters').map((character) =>
    checkedCharacter(catalog, character),
  );
  if (!isFour(characters)) {
    throw new CharacterError(
      'invalid-party',
      `Invalid party: expected exactly ${PARTY_SIZE} characters, got ${characters.length}`,
    );
  }
  if (new Set(characters.map(({ id }) => id)).size !== PARTY_SIZE) {
    throw new CharacterError('invalid-party', 'Invalid party: a character identifier is repeated');
  }

  const party: Party = { characters, milestoneIds };
  for (const { id, level } of characters) {
    if (level !== partyLevel(party)) {
      throw new CharacterError(
        'invalid-party',
        `Invalid party: ${id} has level ${level}, but its milestones give ${partyLevel(party)}`,
      );
    }
  }
  return party;
}

function isFour(
  characters: readonly Character[],
): characters is readonly [Character, Character, Character, Character] {
  return characters.length === PARTY_SIZE;
}
