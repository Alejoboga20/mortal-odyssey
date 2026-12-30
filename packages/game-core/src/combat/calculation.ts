import { getHexTile } from '../board/index.js';
import { sumOf, type DiceSpec } from '../dice/index.js';
import type {
  CombatAbilityDefinition,
  CombatDamageType,
  CombatInteractionDefinition,
  CombatResolution,
  CombatRules,
} from './definitions.js';
import { attributeOf, type Combatant, type CombatScene } from './scene.js';
import type { CombatAttackModifier, CombatContext } from './types.js';

/** Everything about an attack roll except the die. */
export interface CombatAttackNumbers {
  readonly modifiers: readonly CombatAttackModifier[];
  readonly bonus: number;
  /** With cover. */
  readonly defense: number;
  /** From 0 to 1. */
  readonly hitChance: number;
}

export interface CombatDamageNumbers {
  readonly type: CombatDamageType;
  readonly dice: DiceSpec;
  readonly bonus: number;
  /** 0 only for an immunity. */
  readonly percent: number;
  /** 0 for types that armor does not reduce. */
  readonly armor: number;
}

/** Those that apply to an ability that does damage, for one target. */
export function activeInteractions(
  { damage }: CombatAbilityDefinition,
  actor: Combatant,
  target: Combatant,
  { catalog }: CombatContext,
): readonly CombatInteractionDefinition[] {
  if (!damage) return [];
  return catalog.interactions.filter(
    ({ effectId, on, damageType }) =>
      (damageType === undefined || damageType === damage.type) &&
      (on === 'actor' ? actor : target).effects.definitionIds.includes(effectId),
  );
}

export function attackNumbers(
  ability: CombatAbilityDefinition,
  resolution: Extract<CombatResolution, { kind: 'attack' }>,
  actor: Combatant,
  target: Combatant,
  scene: CombatScene,
  context: CombatContext,
): CombatAttackNumbers {
  const { attack, attributeId, skillId, modifier } = resolution;
  const { catalog, rules } = context;
  const modifiers = [
    { id: `attribute.${attributeId}`, value: attributeOf(actor, attributeId) },
    ...(skillId === null
      ? []
      : [{ id: `skill.${skillId}`, value: actor.statistics.skills[skillId] ?? 0 }]),
    { id: `ability.${ability.id}`, value: modifier },
    ...activeInteractions(ability, actor, target, context).flatMap(({ id, attackModifier }) =>
      attackModifier === undefined ? [] : [{ id: `interaction.${id}`, value: attackModifier }],
    ),
  ];
  const bonus = sumOf(modifiers.map(({ value }) => value));
  const terrainId = getHexTile(scene.board, target.position)?.terrainId ?? '';
  const cover = rules.cover.includes(attack) ? (catalog.terrains.get(terrainId)?.cover ?? 0) : 0;
  const defense = target.statistics.defense + cover;
  let hits = 0;
  for (let natural = 1; natural <= rules.attack.sides; natural += 1) {
    if (attackOutcome(natural, bonus, defense, rules) !== 'miss') hits += 1;
  }
  return { modifiers, bonus, defense, hitChance: hits / rules.attack.sides };
}

/** The only place that decides whether an attack hits. */
export function attackOutcome(
  natural: number,
  bonus: number,
  defense: number,
  { attack: { missUpTo, criticalFrom } }: CombatRules,
): 'miss' | 'hit' | 'critical-hit' {
  if (missUpTo !== null && natural <= missUpTo) return 'miss';
  if (criticalFrom !== null && natural >= criticalFrom) return 'critical-hit';
  return natural + bonus >= defense ? 'hit' : 'miss';
}

/** Undefined for abilities that do no damage. */
export function damageNumbers(
  ability: CombatAbilityDefinition,
  actor: Combatant,
  target: Combatant,
  context: CombatContext,
): CombatDamageNumbers | undefined {
  const { damage } = ability;
  if (!damage) return undefined;
  const { type, dice, attributeId } = damage;
  const { armorReduces, percentages } = context.rules.damage;
  const percents = [
    ...target.damageTaken.map((taken) => taken[type] ?? 100),
    ...activeInteractions(ability, actor, target, context).map(
      ({ damagePercent }) => damagePercent ?? 100,
    ),
  ];
  return {
    type,
    dice,
    bonus: attributeOf(actor, attributeId),
    percent: combinePercentages(percents, percentages),
    armor: armorReduces.includes(type) ? target.statistics.armor : 0,
  };
}

/** What is left of what was rolled. */
export function mitigatedDamage(
  rolled: number,
  { bonus, percent, armor }: CombatDamageNumbers,
  { damage: { order, rounding, minimum } }: CombatRules,
): number {
  if (percent === 0) return 0;
  const share = (amount: number) =>
    Math[rounding === 'down' ? 'floor' : 'ceil']((Math.max(0, amount) * percent) / 100);
  const full = rolled + bonus;
  const amount = order === 'armor-first' ? share(full - armor) : share(full) - armor;
  return Math.max(minimum, amount, 0);
}

export const averageRoll = ({ count, sides, modifier = 0 }: DiceSpec): number =>
  (count * (sides + 1)) / 2 + modifier;

function combinePercentages(
  percents: readonly number[],
  policy: CombatRules['damage']['percentages'],
): number {
  if (percents.includes(0)) return 0;
  const combined =
    policy === 'multiply'
      ? percents.reduce((total, percent) => (total * percent) / 100, 100)
      : 100 + sumOf(percents.map((percent) => percent - 100));
  // Resistances that add up to everything are not an immunity.
  return Math.max(1, combined);
}
