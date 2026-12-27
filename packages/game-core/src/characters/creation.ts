import type { CharacterCatalog } from './catalog.js';
import {
  checkedCharacter,
  type Character,
  type CharacterIdentity,
  type CharacterPointAllocation,
} from './character.js';
import { resolveMaximumHealth } from './statistics.js';

export interface CharacterCreation extends CharacterIdentity {
  /** May leave points for later. */
  readonly allocation?: CharacterPointAllocation;
}

/**
 * A character of level 1 with full health.
 *
 * @throws CharacterError when the choices are invalid.
 */
export function createCharacter(
  catalog: CharacterCatalog,
  { id, name, professionId, allocation = {} }: CharacterCreation,
): Character {
  const character = checkedCharacter(catalog, {
    id,
    name,
    professionId,
    allocatedAttributes: allocation.attributes ?? {},
    allocatedSkills: allocation.skills ?? {},
    level: 1,
    currentHealth: 0,
  });
  return { ...character, currentHealth: resolveMaximumHealth(catalog, character) };
}
