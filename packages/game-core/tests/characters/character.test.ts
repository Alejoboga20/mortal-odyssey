import { describe, expect, it } from 'vitest';

import {
  allocatePoints,
  availablePoints,
  baseAttributes,
  changeCharacterHealth,
  createCharacter,
  createCharacterCatalog,
  deserializeCharacter,
  eligibleTechniques,
  limitCharacterHealth,
  permanentAttributes,
  permanentSkills,
  resolveCharacterStatistics,
  skillModifiers,
  type CharacterErrorCode,
  type CharacterModifier,
  type CharacterPointAllocation,
} from '../../src/index.js';
import { catalog, create, DEFINITIONS, jsonCopy, modifier, rejection } from './helpers.js';

describe('creation', () => {
  it('combines the profession with the choices', () => {
    const character = create({ allocation: { attributes: { CON: 2 }, skills: { lore: 1 } } });
    expect(character).toEqual({
      id: 'a',
      name: 'Ariston',
      professionId: 'smith',
      allocatedAttributes: { STR: 0, DEX: 0, CON: 2, INT: 0, WIS: 0, CHA: 0 },
      allocatedSkills: { lore: 1 },
      level: 1,
      // CON 9 has a modifier of 2.
      currentHealth: 16,
    });
    expect(baseAttributes(catalog, character).CON).toBe(7);
    expect(permanentAttributes(catalog, character).CON).toBe(9);
    // `lore` is not an affinity of the profession.
    expect(permanentSkills(catalog, character)).toEqual({ smithing: 3, lore: 1 });
    expect(availablePoints(catalog, character)).toEqual({ attributes: 1, skills: 0 });
  });

  it('gives the same result for the same choices', () => {
    expect(create()).toEqual(create());
  });

  it('distinguishes two characters of one profession by their choices', () => {
    const strong = create({ allocation: { attributes: { STR: 1 } } });
    const wise = create({ allocation: { attributes: { WIS: 3 } } });
    expect(permanentAttributes(catalog, strong)).not.toEqual(permanentAttributes(catalog, wise));
  });

  it.each<[string, CharacterErrorCode, CharacterPointAllocation]>([
    ['too many attribute points', 'budget-exceeded', { attributes: { CON: 2, WIS: 2 } }],
    ['too many skill points', 'budget-exceeded', { skills: { lore: 2 } }],
    ['an attribute above the maximum', 'limit-exceeded', { attributes: { STR: 2 } }],
    ['negative points', 'invalid-value', { attributes: { CON: 4, STR: -1 } }],
    ['fractional points', 'invalid-value', { attributes: { CON: 0.5 } }],
    ['NaN', 'invalid-value', { attributes: { CON: NaN } }],
    ['an unknown skill', 'unknown-skill', { skills: { dancing: 1 } }],
    [
      'an unknown attribute',
      'invalid-data',
      { attributes: { LUCK: 1 } as CharacterPointAllocation['attributes'] & {} },
    ],
  ])('rejects %s', (_, code, allocation) => {
    expect(() => create({ allocation })).toThrow(rejection(code));
  });

  it('rejects an unknown profession, an invalid identifier and an empty name', () => {
    expect(() => create({ professionId: 'king' })).toThrow(rejection('unknown-profession'));
    expect(() => create({ professionId: 'constructor' })).toThrow(rejection('unknown-profession'));
    expect(() => create({ id: '' })).toThrow(rejection('invalid-identifier'));
    expect(() => create({ name: ' ' })).toThrow(rejection('invalid-name'));
  });

  it('respects a skill maximum', () => {
    const generous = createCharacterCatalog({
      ...DEFINITIONS,
      rules: {
        ...DEFINITIONS.rules,
        levels: [{ attributePoints: 0, skillPoints: 9, attributeMaximum: 10, skillMaximum: 4 }],
      },
    });
    const creation = { id: 'a', name: 'A', professionId: 'smith' };
    expect(() =>
      createCharacter(generous, { ...creation, allocation: { skills: { smithing: 2 } } }),
    ).toThrow(rejection('limit-exceeded'));
  });
});

describe('allocating points later', () => {
  it('adds to earlier choices', () => {
    const character = create({ allocation: { attributes: { CON: 1 } } });
    const changed = allocatePoints(catalog, character, {
      attributes: { CON: 1 },
      skills: { smithing: 1 },
    });
    expect(changed.allocatedAttributes.CON).toBe(2);
    expect(changed.allocatedSkills).toEqual({ smithing: 1 });
    expect(availablePoints(catalog, changed)).toEqual({ attributes: 1, skills: 0 });
  });

  it('applies nothing when a part is invalid, and never takes points back', () => {
    const character = create({ allocation: { attributes: { CON: 1 } } });
    const before = jsonCopy(character);
    expect(() =>
      allocatePoints(catalog, character, { attributes: { CON: 1 }, skills: { lore: 2 } }),
    ).toThrow(rejection('budget-exceeded'));
    expect(() => allocatePoints(catalog, character, { attributes: { CON: -1 } })).toThrow(
      rejection('invalid-value'),
    );
    expect(character).toEqual(before);
  });
});

describe('statistics', () => {
  it('resolves plain numbers', () => {
    const statistics = resolveCharacterStatistics(catalog, create());
    expect(statistics).toEqual({
      characterId: 'a',
      professionId: 'smith',
      level: 1,
      attributes: { STR: 9, DEX: 5, CON: 7, INT: 4, WIS: 5, CHA: 3 },
      attributeModifiers: { STR: 2, DEX: 0, CON: 1, INT: -1, WIS: 0, CHA: -1 },
      skills: { smithing: 3, lore: 0 },
      currentHealth: 13,
      maximumHealth: 13,
      defense: 8,
      armor: 0,
      movementModifier: 0,
      actionModifier: 0,
      initiativeModifier: 0,
      inventorySlotModifier: 2,
    });
    expect(jsonCopy(statistics)).toEqual(statistics);
  });

  it('applies external modifiers to attributes before what follows from them', () => {
    const modifiers = [
      modifier('sandals', 'attribute', 'DEX', 4),
      modifier('shield', 'statistic', 'defense', 3),
      modifier('mail', 'statistic', 'armor', 2),
      modifier('curse', 'skill', 'lore', -1),
      modifier('blessing', 'skill', 'smithing', 2),
    ];
    const statistics = resolveCharacterStatistics(catalog, create(), modifiers);
    expect(statistics).toMatchObject({
      attributes: { DEX: 9 },
      attributeModifiers: { DEX: 2 },
      skills: { smithing: 5, lore: -1 },
      defense: 13,
      armor: 2,
      initiativeModifier: 2,
    });
    expect(resolveCharacterStatistics(catalog, create(), modifiers.toReversed())).toEqual(
      statistics,
    );
  });

  it('adds modifiers of one target before it applies the minimum', () => {
    const armor = (...values: number[]) =>
      resolveCharacterStatistics(
        catalog,
        create(),
        values.map((value, index) => modifier(`m${index}`, 'statistic', 'armor', value)),
      ).armor;
    expect(armor(-5)).toBe(0);
    expect(armor(-5, 6)).toBe(1);
  });

  it.each<[string, CharacterErrorCode, CharacterModifier[]]>([
    [
      'one that is supplied twice',
      'duplicate-modifier',
      [modifier('ring', 'attribute', 'STR', 1), modifier('ring', 'attribute', 'STR', 1)],
    ],
    ['a fraction', 'invalid-value', [modifier('m', 'attribute', 'STR', 0.5)]],
    ['an unknown attribute', 'invalid-data', [modifier('m', 'attribute', 'LUCK', 1)]],
    ['an unknown skill', 'unknown-skill', [modifier('m', 'skill', 'dancing', 1)]],
    ['an unknown statistic', 'invalid-data', [modifier('m', 'statistic', 'luck', 1)]],
    [
      'an unknown source',
      'invalid-data',
      [{ ...modifier('m', 'attribute', 'STR', 1), source: 'luck' as 'equipment' }],
    ],
  ])('rejects %s', (_, code, modifiers) => {
    expect(() => resolveCharacterStatistics(catalog, create(), modifiers)).toThrow(rejection(code));
  });

  it('tells what a character adds to a check, with the usual or another attribute', () => {
    const statistics = resolveCharacterStatistics(catalog, create());
    expect(skillModifiers(catalog, statistics, 'lore')).toEqual({
      skillId: 'lore',
      attributeId: 'INT',
      attributeModifier: -1,
      skillValue: 0,
    });
    expect(skillModifiers(catalog, statistics, 'smithing', 'CHA').attributeModifier).toBe(-1);
    expect(() => skillModifiers(catalog, statistics, 'dancing', 'CHA')).toThrow(
      rejection('unknown-skill'),
    );
  });

  it('lists techniques by profession and level', () => {
    expect(eligibleTechniques(catalog, create())).toEqual(['spark']);
    expect(eligibleTechniques(catalog, { ...create(), level: 2 })).toEqual(['spark', 'blaze']);
    expect(eligibleTechniques(catalog, create({ professionId: 'scribe' }))).toEqual([]);
  });
});

describe('health', () => {
  it('stays between 0 and the maximum', () => {
    const character = create();
    const hurt = changeCharacterHealth(catalog, character, -4);
    expect(hurt.currentHealth).toBe(9);
    expect(changeCharacterHealth(catalog, hurt, 100).currentHealth).toBe(13);
    expect(changeCharacterHealth(catalog, hurt, -100).currentHealth).toBe(0);
    expect(character.currentHealth).toBe(13);
  });

  it('rejects amounts that are not integers', () => {
    expect(() => changeCharacterHealth(catalog, create(), NaN)).toThrow(rejection('invalid-value'));
    expect(() => changeCharacterHealth(catalog, create(), 1.5)).toThrow(rejection('invalid-value'));
  });

  it('follows a maximum that rises and falls', () => {
    const belt = [modifier('belt', 'statistic', 'maximumHealth', 5)];
    const raised = limitCharacterHealth(catalog, create(), belt);
    expect(raised.currentHealth).toBe(13);

    const healed = changeCharacterHealth(catalog, raised, 5, belt);
    expect(healed.currentHealth).toBe(18);
    // Without the belt the view is already right, and limiting makes it permanent.
    expect(resolveCharacterStatistics(catalog, healed).currentHealth).toBe(13);
    const limited = limitCharacterHealth(catalog, healed);
    expect(limited.currentHealth).toBe(13);
    expect(resolveCharacterStatistics(catalog, limited, belt).currentHealth).toBe(13);
  });

  it('keeps a maximum of at least the configured minimum', () => {
    const curse = [modifier('curse', 'statistic', 'maximumHealth', -100)];
    expect(resolveCharacterStatistics(catalog, create(), curse).maximumHealth).toBe(1);
  });
});

describe('serialization', () => {
  it('survives JSON with the same statistics', () => {
    const character = create({ allocation: { attributes: { CON: 3 }, skills: { lore: 1 } } });
    const restored = deserializeCharacter(catalog, jsonCopy(character));
    expect(restored).toEqual(character);
    expect(resolveCharacterStatistics(catalog, restored)).toEqual(
      resolveCharacterStatistics(catalog, character),
    );
  });

  it('drops unknown fields', () => {
    expect(deserializeCharacter(catalog, { ...create(), gamepad: 1 })).toEqual(create());
  });

  it.each<[string, CharacterErrorCode, unknown]>([
    ['null', 'invalid-data', null],
    ['a list', 'invalid-data', []],
    ['missing points', 'invalid-data', { ...create(), allocatedAttributes: undefined }],
    ['negative health', 'invalid-value', { ...create(), currentHealth: -1 }],
    ['health as text', 'invalid-value', { ...create(), currentHealth: '5' }],
    ['level 0', 'invalid-value', { ...create(), level: 0 }],
    ['a level that does not exist', 'invalid-value', { ...create(), level: 4 }],
    ['points nobody granted', 'budget-exceeded', { ...create(), allocatedAttributes: { WIS: 4 } }],
    ['another profession', 'unknown-profession', { ...create(), professionId: 'king' }],
  ])('rejects %s', (_, code, data) => {
    expect(() => deserializeCharacter(catalog, data)).toThrow(rejection(code));
  });
});
