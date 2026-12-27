import {
  ATTRIBUTE_IDS,
  checkedAttributeValues,
  mapAttributes,
  type AttributeId,
  type AttributeValues,
} from './attributes.js';
import { getLevel, getProfession, getSkill, levelsUpTo, type CharacterCatalog } from './catalog.js';
import type { ProfessionId, SkillId, TechniqueId } from './definitions.js';
import { CharacterError } from './errors.js';
import {
  checkedIdentifier,
  checkedInteger,
  checkedRecord,
  checkedText,
  ownValue,
  sumOfValues,
} from './validation.js';

/** Stable, and unique in a party. Knows neither a human player nor a device. */
export type CharacterId = string;

/** One number per skill. Skills that are left out have 0. */
export type SkillValues = Readonly<Record<SkillId, number>>;

/** Who the character is. The identifier and the profession never change. */
export interface CharacterIdentity {
  readonly id: CharacterId;
  readonly name: string;
  readonly professionId: ProfessionId;
}

/** The player's choices. Points are only ever added. Base values stay in the profession. */
export interface CharacterBuild {
  readonly allocatedAttributes: AttributeValues;
  /** Only skills with points, in the order of the catalog. */
  readonly allocatedSkills: SkillValues;
}

/** What changes during a campaign. */
export interface CharacterCampaignState {
  /** From 1. The same for the whole party. */
  readonly level: number;
  /** From 0. May exceed the maximum until `limitCharacterHealth` is called: see the documentation. */
  readonly currentHealth: number;
}

/**
 * Plain JSON-compatible data. Whatever can be calculated is not in it: values, statistics and points
 * that are left all follow from this and the catalog.
 */
export interface Character extends CharacterIdentity, CharacterBuild, CharacterCampaignState {}

/** Points to add. Whatever is left out gets none. */
export interface CharacterPointAllocation {
  readonly attributes?: Readonly<Partial<Record<AttributeId, number>>>;
  readonly skills?: SkillValues;
}

export interface AvailablePoints {
  readonly attributes: number;
  readonly skills: number;
}

/**
 * Adds points to a character, all of them or none. Health does not change.
 *
 * @throws CharacterError when there are not enough points or a value would exceed its limit.
 */
export function allocatePoints(
  catalog: CharacterCatalog,
  character: Character,
  allocation: CharacterPointAllocation,
): Character {
  const attributes = checkedAttributeValues(allocation.attributes ?? {}, 'attribute points', 0);
  const skills = checkedSkillValues(catalog, allocation.skills ?? {}, 'skill points');
  const allocatedSkills: Record<SkillId, number> = { ...character.allocatedSkills };
  for (const [id, points] of Object.entries(skills)) {
    allocatedSkills[id] = (ownValue(allocatedSkills, id) ?? 0) + points;
  }
  return checkedCharacter(catalog, {
    ...character,
    allocatedAttributes: mapAttributes((id) => character.allocatedAttributes[id] + attributes[id]),
    allocatedSkills,
  });
}

/** Points granted so far that are not allocated yet. */
export function availablePoints(catalog: CharacterCatalog, character: Character): AvailablePoints {
  let attributes = -sumOfValues(character.allocatedAttributes);
  let skills = -sumOfValues(character.allocatedSkills);
  for (const level of levelsUpTo(catalog, character.level)) {
    attributes += level.attributePoints;
    skills += level.skillPoints;
  }
  // `+ 0` turns -0 into 0.
  return { attributes: attributes + 0, skills: skills + 0 };
}

/** The scores of the profession, before the player's choices. */
export function baseAttributes(catalog: CharacterCatalog, character: Character): AttributeValues {
  return getProfession(catalog, character.professionId).baseAttributes;
}

/** Base scores plus allocated points, without external modifiers. */
export function permanentAttributes(
  catalog: CharacterCatalog,
  character: Character,
): AttributeValues {
  const base = baseAttributes(catalog, character);
  return mapAttributes((id) => base[id] + character.allocatedAttributes[id]);
}

/** Every skill of the catalog: starting value plus allocated points, without external modifiers. */
export function permanentSkills(catalog: CharacterCatalog, character: Character): SkillValues {
  const { startingSkills } = getProfession(catalog, character.professionId);
  const values: Record<SkillId, number> = {};
  for (const id of catalog.skills.keys()) {
    values[id] =
      (ownValue(startingSkills, id) ?? 0) + (ownValue(character.allocatedSkills, id) ?? 0);
  }
  return values;
}

/** The professional techniques for which a character is eligible, in the order of the profession. */
export function eligibleTechniques(
  catalog: CharacterCatalog,
  character: Character,
): readonly TechniqueId[] {
  return getProfession(catalog, character.professionId).techniqueIds.filter(
    (id) => (catalog.techniques.get(id)?.minimumLevel ?? Infinity) <= character.level,
  );
}

/**
 * Restores a character from parsed JSON, which is not trusted. A character is already plain data, so
 * there is no function to serialize one.
 *
 * @throws CharacterError when the data is not a character that the catalog allows.
 */
export function deserializeCharacter(catalog: CharacterCatalog, data: unknown): Character {
  return checkedCharacter(catalog, data);
}

/** Copies the known fields of a character that satisfies every rule, or throws. */
export function checkedCharacter(catalog: CharacterCatalog, data: unknown): Character {
  const record = checkedRecord(data, 'character');
  const id = checkedIdentifier(record.id, 'character');
  const what = `of character ${id}`;
  const professionId = checkedIdentifier(record.professionId, 'profession');
  getProfession(catalog, professionId);
  const level = checkedInteger(record.level, `level ${what}`, 1);
  const { attributeMaximum, skillMaximum } = getLevel(catalog, level);

  const character: Character = {
    id,
    name: checkedText(record.name, `name ${what}`, 'invalid-name'),
    professionId,
    allocatedAttributes: checkedAttributeValues(
      record.allocatedAttributes,
      `attribute points ${what}`,
      0,
    ),
    allocatedSkills: checkedSkillValues(catalog, record.allocatedSkills, `skill points ${what}`),
    level,
    currentHealth: checkedInteger(record.currentHealth, `current health ${what}`, 0),
  };

  const available = availablePoints(catalog, character);
  for (const kind of ['attributes', 'skills'] as const) {
    if (available[kind] < 0) {
      throw new CharacterError(
        'budget-exceeded',
        `The points for ${kind} ${what} exceed the budget by ${-available[kind]}`,
      );
    }
  }
  const attributes = permanentAttributes(catalog, character);
  for (const attributeId of ATTRIBUTE_IDS) {
    checkLimit(attributes[attributeId], attributeMaximum, `${attributeId} ${what}`);
  }
  for (const [skillId, value] of Object.entries(permanentSkills(catalog, character))) {
    checkLimit(value, skillMaximum, `${skillId} ${what}`);
  }
  return character;
}

function checkLimit(value: number, maximum: number, what: string): void {
  if (value > maximum) {
    throw new CharacterError(
      'limit-exceeded',
      `${what} would be ${value}, which exceeds the maximum of ${maximum}`,
    );
  }
}

function checkedSkillValues(catalog: CharacterCatalog, value: unknown, what: string): SkillValues {
  const record = checkedRecord(value, what);
  for (const id of Object.keys(record)) getSkill(catalog, id);
  const values: Record<SkillId, number> = {};
  for (const id of catalog.skills.keys()) {
    const entry = ownValue(record, id);
    if (entry === undefined) continue;
    const points = checkedInteger(entry, `${what} for ${id}`, 0);
    if (points > 0) values[id] = points;
  }
  return values;
}
