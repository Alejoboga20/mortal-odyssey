import type { LocalPlayerSlot } from '../../input/index.ts';

/*
 * Who controls whom. Diagnostic, and separate from devices: a human player is a local player slot
 * of the input system, which knows the device of that slot. Characters never mention either.
 */

/** A party always begins with exactly four characters, however many people play. */
export const CHARACTER_IDS = ['character-1', 'character-2', 'character-3', 'character-4'] as const;
export type CharacterId = (typeof CHARACTER_IDS)[number];

export const PLAYER_COUNTS = [1, 2, 3, 4] as const;
export type PlayerCount = (typeof PLAYER_COUNTS)[number];

/** One owner per character, so a character cannot have two. */
export type CharacterOwners = Readonly<Record<CharacterId, LocalPlayerSlot>>;

export interface Party {
  /** The human players are slots 1 to this number. */
  readonly playerCount: PlayerCount;
  readonly owners: CharacterOwners;
}

/** The slots that take part, in order. */
export const playersOf = ({ playerCount }: Pick<Party, 'playerCount'>): readonly PlayerCount[] =>
  PLAYER_COUNTS.slice(0, playerCount);

export const charactersOf = ({ owners }: Party, player: LocalPlayerSlot): readonly CharacterId[] =>
  CHARACTER_IDS.filter((id) => owners[id] === player);

/** Deals the characters in turns: 4, 2 + 2, 2 + 1 + 1 or 1 + 1 + 1 + 1. */
export function createParty(playerCount: PlayerCount): Party {
  const players = playersOf({ playerCount });
  const ownerAt = (index: number) => players[index % players.length] ?? 1;
  return checkedParty({
    playerCount,
    owners: {
      'character-1': ownerAt(0),
      'character-2': ownerAt(1),
      'character-3': ownerAt(2),
      'character-4': ownerAt(3),
    },
  });
}

/**
 * Returns the party if every character has one participating owner and every player has a character.
 *
 * @throws RangeError otherwise.
 */
export function checkedParty(party: Party): Party {
  const players: readonly unknown[] = playersOf(party);
  if (players.length !== party.playerCount) {
    throw new RangeError(`Invalid number of players ${String(party.playerCount)}: expected 1 to 4`);
  }
  const ids = Object.keys(party.owners);
  if (ids.length !== CHARACTER_IDS.length || !CHARACTER_IDS.every((id) => ids.includes(id))) {
    throw new RangeError(`Invalid party: expected exactly ${CHARACTER_IDS.join(', ')}`);
  }
  for (const id of CHARACTER_IDS) {
    if (!players.includes(party.owners[id])) {
      throw new RangeError(
        `${id} belongs to player ${String(party.owners[id])}, who does not play`,
      );
    }
  }
  for (const player of playersOf(party)) {
    if (charactersOf(party, player).length === 0) {
      throw new RangeError(`Player ${player} has no character`);
    }
  }
  return party;
}

/**
 * Gives a character to another player. If the previous owner would be left without any, they get
 * the new owner's first character in exchange, like devices that swap slots.
 *
 * @throws RangeError when the new owner does not take part.
 */
export function assignCharacter(party: Party, id: CharacterId, player: LocalPlayerSlot): Party {
  const previous = party.owners[id];
  if (previous === player) return party;
  const owners = { ...party.owners, [id]: player };
  const [exchanged] = charactersOf(party, player);
  if (exchanged && charactersOf(party, previous).length === 1) owners[exchanged] = previous;
  return checkedParty({ ...party, owners });
}

/** The same player's next character, or the same one if there is no other. */
export function nextCharacter(party: Party, active: CharacterId): CharacterId {
  const own = charactersOf(party, party.owners[active]);
  return own[(own.indexOf(active) + 1) % own.length] ?? active;
}
