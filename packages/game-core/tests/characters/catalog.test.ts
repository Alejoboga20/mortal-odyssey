import { describe, expect, it } from 'vitest';

import {
  attributeModifier,
  createCharacter,
  createCharacterCatalog,
  type CharacterDefinitions,
  type CharacterErrorCode,
  type LevelDefinition,
  type ProfessionDefinition,
} from '../../src/index.js';
import { DEFINITIONS, rejection } from './helpers.js';

const [smith, scribe] = DEFINITIONS.professions as [ProfessionDefinition, ProfessionDefinition];
const [firstLevel, secondLevel] = DEFINITIONS.rules.levels as [LevelDefinition, LevelDefinition];

const withSmith = (changes: Partial<ProfessionDefinition>): CharacterDefinitions => ({
  ...DEFINITIONS,
  professions: [{ ...smith, ...changes }, scribe],
});
const withRules = (changes: Partial<CharacterDefinitions['rules']>): CharacterDefinitions => ({
  ...DEFINITIONS,
  rules: { ...DEFINITIONS.rules, ...changes },
});

describe('attribute modifiers', () => {
  it('rounds down on both sides of the neutral score', () => {
    const rule = { neutralScore: 5, scoresPerStep: 2 };
    expect([1, 4, 5, 6, 7, 10].map((score) => attributeModifier(rule, score))).toEqual([
      -2, -1, 0, 0, 1, 2,
    ]);
  });

  it('follows another rule', () => {
    expect(attributeModifier({ neutralScore: 10, scoresPerStep: 3 }, 16)).toBe(2);
  });
});

describe('definitions', () => {
  it('accepts a new profession as data alone', () => {
    const potter = { ...scribe, id: 'potter', name: 'Potter', startingSkills: { smithing: 1 } };
    const catalog = createCharacterCatalog({
      ...DEFINITIONS,
      professions: [...DEFINITIONS.professions, potter],
    });
    expect(
      createCharacter(catalog, { id: 'x', name: 'X', professionId: 'potter' }).professionId,
    ).toBe('potter');
  });

  it.each<[string, CharacterErrorCode, CharacterDefinitions]>([
    [
      'a repeated profession',
      'invalid-definition',
      { ...DEFINITIONS, professions: [smith, smith] },
    ],
    ['an invalid identifier', 'invalid-identifier', withSmith({ id: '__proto__' })],
    ['an empty name', 'invalid-definition', withSmith({ name: ' ' })],
    ['an unknown skill', 'unknown-skill', withSmith({ startingSkills: { dancing: 1 } })],
    ['an unknown technique', 'unknown-technique', withSmith({ techniqueIds: ['dance'] })],
    ['a repeated technique', 'invalid-definition', withSmith({ techniqueIds: ['spark', 'spark'] })],
    ['a skill above the maximum', 'invalid-definition', withSmith({ startingSkills: { lore: 5 } })],
    [
      'an attribute below the minimum',
      'invalid-value',
      withSmith({ baseAttributes: { ...smith.baseAttributes, STR: 0 } }),
    ],
    [
      'an attribute above the maximum',
      'invalid-definition',
      withSmith({ baseAttributes: { ...smith.baseAttributes, STR: 11 } }),
    ],
    [
      'a missing attribute',
      'invalid-value',
      withSmith({ baseAttributes: { STR: 5 } as ProfessionDefinition['baseAttributes'] }),
    ],
    [
      'an unknown statistic',
      'invalid-definition',
      withSmith({ statisticBonuses: { luck: 1 } as ProfessionDefinition['statisticBonuses'] & {} }),
    ],
    ['no levels', 'invalid-definition', withRules({ levels: [] })],
    [
      'a maximum that falls',
      'invalid-value',
      withRules({ levels: [firstLevel, { ...secondLevel, attributeMaximum: 9 }] }),
    ],
    [
      'a division by zero',
      'invalid-value',
      withRules({ attributeModifier: { neutralScore: 5, scoresPerStep: 0 } }),
    ],
    [
      'maximum health without a minimum',
      'invalid-definition',
      withRules({ statistics: { ...DEFINITIONS.rules.statistics, maximumHealth: { base: 10 } } }),
    ],
  ])('rejects %s', (_, code, definitions) => {
    expect(() => createCharacterCatalog(definitions)).toThrow(rejection(code));
  });
});
