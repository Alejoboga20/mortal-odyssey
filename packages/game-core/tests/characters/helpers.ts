import { expect } from 'vitest';

import {
  createCharacter,
  createCharacterCatalog,
  createParty,
  type CharacterCreation,
  type CharacterDefinitions,
  type CharacterErrorCode,
  type CharacterModifier,
  type CharacterModifierTarget,
} from '../../src/index.js';

/** Invented numbers, so that the tests do not depend on the balance in `game-content`. */
export const DEFINITIONS: CharacterDefinitions = {
  rules: {
    attributeMinimum: 1,
    attributeModifier: { neutralScore: 5, scoresPerStep: 2 },
    statistics: {
      maximumHealth: { base: 10, attributeFactors: { CON: 3 }, minimum: 1 },
      defense: { base: 8, attributeFactors: { DEX: 1 }, minimum: 0 },
      armor: { base: 0, minimum: 0 },
      movementModifier: { base: 0 },
      actionModifier: { base: 0 },
      initiativeModifier: { base: 0, attributeFactors: { DEX: 1 } },
      inventorySlotModifier: { base: 0 },
    },
    levels: [
      { attributePoints: 3, skillPoints: 1, attributeMaximum: 10, skillMaximum: 4 },
      {
        attributePoints: 2,
        skillPoints: 2,
        attributeMaximum: 11,
        skillMaximum: 5,
        statisticBonuses: { maximumHealth: 5 },
      },
      { attributePoints: 0, skillPoints: 1, attributeMaximum: 11, skillMaximum: 5 },
    ],
  },
  skills: [
    { id: 'smithing', name: 'Smithing', attributeId: 'STR' },
    { id: 'lore', name: 'Lore', attributeId: 'INT' },
  ],
  techniques: [
    { id: 'spark', name: 'Spark', minimumLevel: 1 },
    { id: 'blaze', name: 'Blaze', minimumLevel: 2 },
  ],
  professions: [
    {
      id: 'smith',
      name: 'Smith',
      description: 'Works metal.',
      baseAttributes: { STR: 9, DEX: 5, CON: 7, INT: 4, WIS: 5, CHA: 3 },
      affinities: { attributeIds: ['STR'], skillIds: ['smithing'] },
      startingSkills: { smithing: 3 },
      techniqueIds: ['spark', 'blaze'],
      statisticBonuses: { inventorySlotModifier: 2 },
    },
    {
      id: 'scribe',
      name: 'Scribe',
      description: 'Writes.',
      baseAttributes: { STR: 3, DEX: 7, CON: 4, INT: 9, WIS: 6, CHA: 5 },
      affinities: { attributeIds: ['INT'], skillIds: ['lore'] },
      startingSkills: { lore: 3 },
      techniqueIds: [],
    },
  ],
};

export const catalog = createCharacterCatalog(DEFINITIONS);

export const create = (creation: Partial<CharacterCreation> = {}) =>
  createCharacter(catalog, { id: 'a', name: 'Ariston', professionId: 'smith', ...creation });

export const PARTY_IDS = ['a', 'b', 'c', 'd'] as const;

export const fourCharacters = () => PARTY_IDS.map((id) => create({ id }));
export const createTestParty = () => createParty(catalog, fourCharacters());

export const modifier = (
  id: string,
  type: CharacterModifierTarget['type'],
  targetId: string,
  value: number,
): CharacterModifier => ({
  id,
  source: 'equipment',
  target: { type, id: targetId } as CharacterModifierTarget,
  value,
});

/** For `toThrow`: the class and the code, whatever the message says. */
export const rejection = (code: CharacterErrorCode) =>
  expect.objectContaining({ name: 'CharacterError', code }) as Error;

export const jsonCopy = (value: unknown): unknown => JSON.parse(JSON.stringify(value));
