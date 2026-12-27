import {
  attributeModifier,
  createCharacter,
  createCharacterCatalog,
  createParty,
  eligibleTechniques,
  resolveCharacterStatistics,
  skillModifiers,
} from '@mortal-odyssey/game-core';
import { expect, it } from 'vitest';

import { CHARACTER_DEFINITIONS } from '../../src/index.js';

const catalog = createCharacterCatalog(CHARACTER_DEFINITIONS);
const professionIds = CHARACTER_DEFINITIONS.professions.map(({ id }) => id);

it('defines the eight initial professions', () => {
  expect(professionIds).toEqual([
    'engineer',
    'physician',
    'philosopher',
    'soldier',
    'hunter',
    'priest',
    'merchant',
    'navigator',
  ]);
});

it('is plain data', () => {
  expect(JSON.parse(JSON.stringify(CHARACTER_DEFINITIONS))).toEqual(CHARACTER_DEFINITIONS);
});

it('follows the provisional modifier table of the GDD', () => {
  const modifiers = Array.from({ length: 14 }, (_, index) =>
    attributeModifier(CHARACTER_DEFINITIONS.rules.attributeModifier, index + 1),
  );
  expect(modifiers).toEqual([-2, -2, -1, -1, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4]);
});

it.each(professionIds)('creates a %s with one technique of its own and every skill', (id) => {
  const character = createCharacter(catalog, { id: 'c', name: 'C', professionId: id });
  const statistics = resolveCharacterStatistics(catalog, character);
  expect(eligibleTechniques(catalog, character)).toHaveLength(1);
  expect(Object.keys(statistics.skills)).toHaveLength(18);
  expect(statistics.currentHealth).toBe(statistics.maximumHealth);
});

it('starts the skills of affinity, and only those, above 0', () => {
  for (const { affinities, startingSkills } of CHARACTER_DEFINITIONS.professions) {
    expect(Object.keys(startingSkills)).toEqual(affinities.skillIds);
    expect(Math.min(...Object.values(startingSkills))).toBeGreaterThan(0);
  }
});

it('gives an engineer the numbers of the example check in the GDD', () => {
  const engineer = createCharacter(catalog, { id: 'c', name: 'C', professionId: 'engineer' });
  const statistics = resolveCharacterStatistics(catalog, engineer);
  expect(skillModifiers(catalog, statistics, 'engineering')).toEqual({
    skillId: 'engineering',
    attributeId: 'INT',
    attributeModifier: 1,
    skillValue: 4,
  });
});

it('allows a party of one profession', () => {
  const characters = ['a', 'b', 'c', 'd'].map((id) =>
    createCharacter(catalog, { id, name: id, professionId: 'philosopher' }),
  );
  expect(createParty(catalog, characters).characters).toHaveLength(4);
});
