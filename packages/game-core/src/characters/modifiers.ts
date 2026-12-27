import { isAttributeId, type AttributeId } from './attributes.js';
import type { CharacterCatalog } from './catalog.js';
import { getSkill } from './catalog.js';
import { STATISTIC_IDS, type SkillId, type StatisticId } from './definitions.js';
import { CharacterError } from './errors.js';
import { checkedIdentifier, checkedInteger } from './validation.js';

/** Where a modifier comes from. For explanations: every source is treated alike. */
export const CHARACTER_MODIFIER_SOURCES = [
  'equipment',
  'technique',
  'divine-favor',
  'temple-blessing',
  'divine-wrath',
  'injury',
  'fatigue',
  'status-effect',
  'environment',
] as const;
export type CharacterModifierSource = (typeof CHARACTER_MODIFIER_SOURCES)[number];

export type CharacterModifierTarget =
  | { readonly type: 'attribute'; readonly id: AttributeId }
  | { readonly type: 'skill'; readonly id: SkillId }
  | { readonly type: 'statistic'; readonly id: StatisticId };

/** A number that another system adds to one character. Plain data, not stored in the character. */
export interface CharacterModifier {
  /**
   * Unique among the modifiers of one calculation, and stable. Derive it from the instance that
   * causes it, such as an equipped item, so that supplying that twice is detected.
   */
  readonly id: string;
  readonly source: CharacterModifierSource;
  readonly target: CharacterModifierTarget;
  /** An integer, positive or negative. */
  readonly value: number;
}

export interface ModifierTotals {
  readonly attribute: ReadonlyMap<string, number>;
  readonly skill: ReadonlyMap<string, number>;
  readonly statistic: ReadonlyMap<string, number>;
}

/**
 * Adds up the modifiers of each target. The order of the list does not matter.
 *
 * @throws CharacterError when a modifier is invalid, or two of them have the same identifier.
 */
export function totalModifiers(
  catalog: CharacterCatalog,
  modifiers: readonly CharacterModifier[],
): ModifierTotals {
  const ids = new Set<string>();
  const totals = {
    attribute: new Map<string, number>(),
    skill: new Map<string, number>(),
    statistic: new Map<string, number>(),
  };
  for (const { id, source, target, value } of modifiers) {
    checkedIdentifier(id, 'modifier');
    if (ids.has(id)) {
      throw new CharacterError('duplicate-modifier', `Modifier ${id} was supplied twice`);
    }
    ids.add(id);
    if (!CHARACTER_MODIFIER_SOURCES.includes(source)) {
      throw new CharacterError('invalid-data', `Modifier ${id} has an unknown source`);
    }
    checkTarget(catalog, id, target);
    const total = totals[target.type];
    total.set(target.id, (total.get(target.id) ?? 0) + checkedInteger(value, `modifier ${id}`));
  }
  return totals;
}

function checkTarget(
  catalog: CharacterCatalog,
  modifierId: string,
  target: CharacterModifierTarget,
): void {
  switch (target.type) {
    case 'attribute':
      if (isAttributeId(target.id)) return;
      break;
    case 'skill':
      getSkill(catalog, target.id);
      return;
    case 'statistic':
      if (STATISTIC_IDS.includes(target.id)) return;
      break;
  }
  throw new CharacterError('invalid-data', `Modifier ${modifierId} has an unknown target`);
}
