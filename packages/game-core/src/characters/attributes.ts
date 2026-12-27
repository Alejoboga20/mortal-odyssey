import { CharacterError } from './errors.js';
import { checkedInteger, checkedRecord, ownValue } from './validation.js';

/** Strength, dexterity, constitution, intellect, wisdom and charisma. */
export const ATTRIBUTE_IDS = ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'] as const;
export type AttributeId = (typeof ATTRIBUTE_IDS)[number];

/** One number per attribute: scores, modifiers or allocated points, depending on the name. */
export type AttributeValues = Readonly<Record<AttributeId, number>>;

/**
 * How a score becomes a modifier: 0 at `neutralScore`, and one more or less for each `scoresPerStep`
 * above or below, rounded down.
 */
export interface AttributeModifierRule {
  readonly neutralScore: number;
  /** An integer from 1. */
  readonly scoresPerStep: number;
}

export function isAttributeId(value: unknown): value is AttributeId {
  return (ATTRIBUTE_IDS as readonly unknown[]).includes(value);
}

export function mapAttributes(valueOf: (id: AttributeId) => number): AttributeValues {
  return {
    STR: valueOf('STR'),
    DEX: valueOf('DEX'),
    CON: valueOf('CON'),
    INT: valueOf('INT'),
    WIS: valueOf('WIS'),
    CHA: valueOf('CHA'),
  };
}

/** The modifier of a raw score, which is what checks use. */
export function attributeModifier(rule: AttributeModifierRule, score: number): number {
  return Math.floor((score - rule.neutralScore) / rule.scoresPerStep);
}

/**
 * Reads values by attribute that are not trusted. Attributes that are left out are 0.
 *
 * @throws CharacterError when an attribute is unknown or a value is not an integer from `minimum`.
 */
export function checkedAttributeValues(
  value: unknown,
  what: string,
  minimum?: number,
): AttributeValues {
  const record = checkedRecord(value, what);
  for (const id of Object.keys(record)) {
    if (!isAttributeId(id)) {
      throw new CharacterError('invalid-data', `Invalid ${what}: unknown attribute "${id}"`);
    }
  }
  return mapAttributes((id) => {
    const entry = ownValue(record, id);
    return entry === undefined ? 0 : checkedInteger(entry, `${what} of ${id}`, minimum);
  });
}
