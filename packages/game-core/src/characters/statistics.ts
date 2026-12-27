import {
  ATTRIBUTE_IDS,
  attributeModifier,
  mapAttributes,
  type AttributeId,
  type AttributeValues,
} from './attributes.js';
import { getProfession, getSkill, levelsUpTo, type CharacterCatalog } from './catalog.js';
import {
  permanentAttributes,
  permanentSkills,
  type Character,
  type CharacterId,
  type SkillValues,
} from './character.js';
import type { ProfessionId, SkillId, StatisticId } from './definitions.js';
import { totalModifiers, type CharacterModifier } from './modifiers.js';

/**
 * What other systems get to see of a character: resolved numbers as plain data. Calculated, never
 * stored. See docs/CHARACTER_AND_PROFESSION_SYSTEM.md#integration-contracts.
 */
export interface CharacterStatisticsView extends Readonly<Record<StatisticId, number>> {
  readonly characterId: CharacterId;
  readonly professionId: ProfessionId;
  readonly level: number;
  /** Effective scores, including external modifiers. */
  readonly attributes: AttributeValues;
  readonly attributeModifiers: AttributeValues;
  /** Effective values of every skill, which are added to a check as they are. */
  readonly skills: SkillValues;
  /** Never above `maximumHealth`. */
  readonly currentHealth: number;
}

/** The two numbers of a character that a skill check adds, kept apart for explanations. */
export interface SkillModifiers {
  readonly skillId: SkillId;
  readonly attributeId: AttributeId;
  readonly attributeModifier: number;
  readonly skillValue: number;
}

/**
 * Order: attributes with their external modifiers, attribute modifiers, skills, and then each
 * statistic as formula + profession + levels + external modifiers, raised to its minimum.
 *
 * @param modifiers All external modifiers of this character. The result includes them, so do not add
 * them again.
 * @throws CharacterError when a modifier is invalid or supplied twice.
 */
export function resolveCharacterStatistics(
  catalog: CharacterCatalog,
  character: Character,
  modifiers: readonly CharacterModifier[] = [],
): CharacterStatisticsView {
  const totals = totalModifiers(catalog, modifiers);
  const { rules } = catalog;
  const profession = getProfession(catalog, character.professionId);
  const levels = levelsUpTo(catalog, character.level);

  const permanent = permanentAttributes(catalog, character);
  const attributes = mapAttributes((id) => permanent[id] + (totals.attribute.get(id) ?? 0));
  const attributeModifiers = mapAttributes((id) =>
    attributeModifier(rules.attributeModifier, attributes[id]),
  );

  const skills: Record<SkillId, number> = { ...permanentSkills(catalog, character) };
  for (const [id, total] of totals.skill) skills[id] = (skills[id] ?? 0) + total;

  const statistic = (id: StatisticId): number => {
    const { base, attributeFactors = {}, minimum = -Infinity } = rules.statistics[id];
    let value = base + (profession.statisticBonuses?.[id] ?? 0) + (totals.statistic.get(id) ?? 0);
    for (const attributeId of ATTRIBUTE_IDS) {
      value += (attributeFactors[attributeId] ?? 0) * attributeModifiers[attributeId];
    }
    for (const level of levels) value += level.statisticBonuses?.[id] ?? 0;
    return Math.max(minimum, value);
  };

  const maximumHealth = statistic('maximumHealth');
  return {
    characterId: character.id,
    professionId: character.professionId,
    level: character.level,
    attributes,
    attributeModifiers,
    skills,
    currentHealth: Math.min(character.currentHealth, maximumHealth),
    maximumHealth,
    defense: statistic('defense'),
    armor: statistic('armor'),
    movementModifier: statistic('movementModifier'),
    actionModifier: statistic('actionModifier'),
    initiativeModifier: statistic('initiativeModifier'),
    inventorySlotModifier: statistic('inventorySlotModifier'),
  };
}

export function resolveMaximumHealth(
  catalog: CharacterCatalog,
  character: Character,
  modifiers: readonly CharacterModifier[] = [],
): number {
  return resolveCharacterStatistics(catalog, character, modifiers).maximumHealth;
}

/**
 * What a character brings to a check of a skill. Resolves nothing: rolls and difficulty belong to the
 * skill checks.
 *
 * @param attributeId Instead of the usual attribute of the skill.
 * @throws CharacterError when the skill does not exist.
 */
export function skillModifiers(
  catalog: CharacterCatalog,
  statistics: CharacterStatisticsView,
  skillId: SkillId,
  attributeId: AttributeId = getSkill(catalog, skillId).attributeId,
): SkillModifiers {
  getSkill(catalog, skillId);
  return {
    skillId,
    attributeId,
    attributeModifier: statistics.attributeModifiers[attributeId],
    skillValue: statistics.skills[skillId] ?? 0,
  };
}
