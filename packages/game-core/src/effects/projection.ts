import type { CharacterModifier } from '../characters/index.js';
import type { EffectProvider, EffectSubject, SubjectEffects } from '../integration/index.js';
import type { ModifierProvider } from '../session/index.js';
import type { EffectModifier, EffectModifierSource } from './definitions.js';
import { effectUnits } from './instances.js';
import { characterCondition } from './reactions.js';
import type { EffectsRules } from './rules.js';
import { characterState, isSameSubject, type EffectsState } from './state.js';

/**
 * What combat, encounters and others read. A snapshot of this state: create another one after every
 * change. Whoever has no effects is able and has no modifiers.
 */
export const createEffectProvider =
  (state: EffectsState, rules: EffectsRules): EffectProvider =>
  (subject) =>
    effectsOn(state, subject, rules);

/** What the session reads: `rules.modifiersOf`, together with that of other systems. */
export const createEffectsModifierProvider =
  (state: EffectsState, rules: EffectsRules): ModifierProvider =>
  (characterId) =>
    effectsOn(state, { kind: 'character', characterId }, rules).modifiers;

/** Internal. */
export function effectsOn(
  state: EffectsState,
  subject: EffectSubject,
  rules: EffectsRules,
): SubjectEffects {
  const units = effectUnits(
    state.effects.filter((effect) => isSameSubject(effect.subject, subject)),
    rules,
  );
  const isCharacter = subject.kind === 'character';
  const condition = isCharacter ? characterCondition(state, subject.characterId) : 'able';
  const fatigue = isCharacter ? characterState(state, subject.characterId).fatigue : 0;
  const stage = rules.fatigue.stages.findLast(({ from }) => from <= fatigue);
  const restrictions = [...units.map(({ definition }) => definition.prevents), stage?.prevents];
  return {
    condition,
    canAct: condition === 'able' && !restrictions.some((prevents) => prevents?.action),
    canMove: condition === 'able' && !restrictions.some((prevents) => prevents?.movement),
    modifiers: [
      ...units.flatMap(({ definition, instances: [{ sequence }], stacks }) =>
        modifiersOf(
          `effects:${definition.id}:${sequence}`,
          definition.source,
          definition.modifiers,
          stacks,
        ),
      ),
      ...modifiersOf('effects.fatigue', 'fatigue', stage?.modifiers, 1),
    ],
    definitionIds: [...new Set(units.map(({ definition }) => definition.id))],
  };
}

const modifiersOf = (
  id: string,
  source: EffectModifierSource,
  modifiers: readonly EffectModifier[] = [],
  stacks: number,
): CharacterModifier[] =>
  modifiers.map(({ target, value }, index) => ({
    id: `${id}:${index}`,
    source,
    target,
    value: value * stacks,
  }));
