import type { CharacterCatalog } from './catalog.js';
import type { Character } from './character.js';
import type { CharacterModifier } from './modifiers.js';
import { resolveMaximumHealth } from './statistics.js';
import { checkedInteger } from './validation.js';

/**
 * Adds to the current health, or subtracts with a negative amount. The result stays between 0 and the
 * maximum. What 0 means is up to combat and recovery.
 *
 * @param modifiers All external modifiers of the character, because they can change the maximum.
 * @throws CharacterError when the amount is not an integer or a modifier is invalid.
 */
export function changeCharacterHealth(
  catalog: CharacterCatalog,
  character: Character,
  amount: number,
  modifiers: readonly CharacterModifier[] = [],
): Character {
  checkedInteger(amount, 'health change');
  const maximum = resolveMaximumHealth(catalog, character, modifiers);
  const current = Math.min(character.currentHealth, maximum);
  const currentHealth = Math.min(maximum, Math.max(0, current + amount));
  return currentHealth === character.currentHealth ? character : { ...character, currentHealth };
}

/**
 * Lowers the current health to the maximum. Call it when external modifiers change. A higher maximum
 * does not heal.
 */
export function limitCharacterHealth(
  catalog: CharacterCatalog,
  character: Character,
  modifiers: readonly CharacterModifier[] = [],
): Character {
  return changeCharacterHealth(catalog, character, 0, modifiers);
}
