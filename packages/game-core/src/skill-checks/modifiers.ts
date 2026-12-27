import { sumOf } from '../dice/index.js';
import {
  CHECK_MODIFIER_SOURCES,
  type CheckModifier,
  type CheckModifierBreakdown,
  type ModifierStacking,
} from './types.js';
import { MAX_CHECK_VALUE, readInteger, readObject, readOneOf, readText } from './validation.js';

/** A technical limit that keeps untrusted input cheap. It is not a game rule. */
export const MAX_CHECK_MODIFIERS = 1_000;

const STACKING_POLICIES: readonly ModifierStacking[] = ['additive'];

/**
 * Adds up the modifiers and keeps each one, in the order supplied. It cannot know that two entries
 * describe the same benefit under different identifiers: whoever supplies them must not repeat it.
 *
 * @throws TypeError or RangeError when a modifier is invalid or an identifier is repeated.
 */
export function aggregateCheckModifiers(
  modifiers: readonly CheckModifier[],
  stacking: ModifierStacking = 'additive',
): CheckModifierBreakdown {
  const entries = parseModifiers(modifiers);
  const policy = parseStacking(stacking);
  const sumWhere = (matches: (modifier: CheckModifier) => boolean) =>
    sumOf(entries.filter(matches).map(({ value }) => value));

  const attribute = sumWhere(({ source }) => source === 'attribute');
  const skill = sumWhere(({ source }) => source === 'skill');
  const additional = sumWhere(({ source }) => source !== 'attribute' && source !== 'skill');
  return Object.freeze({
    stacking: policy,
    entries,
    attribute,
    skill,
    additional,
    total: attribute + skill + additional,
  });
}

/** Internal. A frozen copy. */
export function parseModifiers(data: unknown): readonly CheckModifier[] {
  if (!Array.isArray(data)) throw new TypeError('Check modifiers must be an array');
  if (data.length > MAX_CHECK_MODIFIERS) {
    throw new RangeError(`A check accepts at most ${MAX_CHECK_MODIFIERS} modifiers`);
  }
  const ids = new Set<string>();
  // Array.from also visits holes, which `map` alone would keep.
  const entries = Array.from<unknown, CheckModifier>(data, (item, index) => {
    const entry = readObject(`Check modifier ${index}`, item);
    const id = readText(`Check modifier ${index} id`, entry.id);
    if (ids.has(id)) throw new RangeError(`Check modifier ${JSON.stringify(id)} is repeated`);
    ids.add(id);
    const name = `Check modifier ${JSON.stringify(id)}`;
    return Object.freeze({
      id,
      source: readOneOf(`${name} source`, entry.source, CHECK_MODIFIER_SOURCES),
      label: readText(`${name} label`, entry.label),
      value: readInteger(`${name} value`, entry.value, -MAX_CHECK_VALUE, MAX_CHECK_VALUE),
    });
  });
  return Object.freeze(entries);
}

/** Internal. */
export function parseStacking(data: unknown): ModifierStacking {
  return readOneOf('Modifier stacking', data, STACKING_POLICIES);
}
