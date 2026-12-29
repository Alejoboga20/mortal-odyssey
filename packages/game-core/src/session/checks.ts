import {
  getPartyCharacter,
  resolveCharacterStatistics,
  skillModifiers,
  type AttributeId,
  type CharacterId,
  type CharacterModifierSource,
  type SkillId,
} from '../characters/index.js';
import { restoreRandom } from '../random/index.js';
import {
  resolveSkillCheck,
  type CheckModifier,
  type CheckModifierSource,
  type OutcomePolicy,
  type SkillCheckResult,
  type SkillCheckSpecification,
} from '../skill-checks/index.js';
import { characterModifiers, characterStatistics } from './statistics.js';
import { succeed } from './transitions.js';
import type { GameSession, SessionRules, SessionSuccess } from './types.js';

/** A check of one skill by one character. Difficulty and policy come from content, not from players. */
export interface CharacterCheck {
  readonly checkId: string;
  readonly characterId: CharacterId;
  readonly skillId: SkillId;
  /** Instead of the usual attribute of the skill. */
  readonly attributeId?: AttributeId;
  readonly difficulty: number;
  readonly policy: OutcomePolicy;
  /** Of the situation, not of the character: those are found by the session. */
  readonly situation?: readonly CheckModifier[];
}

/** Skill checks use a D20: section 07 of the Game Design Document. */
const CHECK_DICE = { count: 1, sides: 20 } as const;

/**
 * Everything about a check except the roll, for `calculateOutcomeProbabilities` and for rolling.
 *
 * Modifiers of the skill are listed one by one. Those of the attribute are inside its modifier,
 * because it changes in steps and cannot be divided among them. So each counts once.
 */
export function checkSpecification(
  session: GameSession,
  check: CharacterCheck,
  rules: SessionRules,
): SkillCheckSpecification {
  const { checkId, characterId, skillId, attributeId, difficulty, policy, situation = [] } = check;
  const { characters: catalog } = rules;
  const own = resolveCharacterStatistics(catalog, getPartyCharacter(session.party, characterId));
  const { skillValue } = skillModifiers(catalog, own, skillId);
  const effective = skillModifiers(
    catalog,
    characterStatistics(session, characterId, rules),
    skillId,
    attributeId,
  );
  const ofSkill = characterModifiers(session, characterId, rules).flatMap(
    ({ id, source, target, value }): CheckModifier[] =>
      target.type === 'skill' && target.id === skillId
        ? [{ id, source: checkSource(source), label: id, value }]
        : [],
  );
  return {
    checkId,
    dice: CHECK_DICE,
    difficulty,
    modifiers: [
      modifierOf('attribute', effective.attributeId, effective.attributeModifier),
      modifierOf('skill', skillId, skillValue),
      ...ofSkill,
      ...situation,
    ],
    policy,
  };
}

/**
 * Rolls a check. Changes the generator of the session and nothing else: charge for the action
 * before, and apply the consequences after, in the same command.
 */
export function resolveCheck(
  session: GameSession,
  check: CharacterCheck,
  rules: SessionRules,
): SessionSuccess & { readonly result: SkillCheckResult } {
  const random = restoreRandom(session.random.checks);
  const result = resolveSkillCheck(random, checkSpecification(session, check, rules));
  const { characterId } = check;
  return {
    ...succeed({ ...session, random: { ...session.random, checks: random.serialize() } }, [
      { type: 'check-resolved', characterId, result },
    ]),
    result,
  };
}

const modifierOf = (source: 'attribute' | 'skill', id: string, value: number): CheckModifier => ({
  id: `${source}.${id}`,
  source,
  label: `${source}.${id}`,
  value,
});

/** Checks know every source of characters except techniques. */
const checkSource = (source: CharacterModifierSource): CheckModifierSource =>
  source === 'technique' ? 'other' : source;
