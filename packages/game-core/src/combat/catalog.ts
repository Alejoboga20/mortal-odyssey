import {
  createHexBoard,
  hexCoordinate,
  hexKey,
  getHexTile,
  type HexBoard,
  type TerrainId,
} from '../board/index.js';
import { ATTRIBUTE_IDS, isAttributeId, type TechniqueId } from '../characters/index.js';
import { assertDiceSpec } from '../dice/roll.js';
import { CHECK_OUTCOMES } from '../skill-checks/index.js';
import {
  COMBAT_DAMAGE_TYPES,
  type CombatAbilityDefinition,
  type CombatAmount,
  type CombatArenaDefinition,
  type CombatDamageTaken,
  type CombatDefinitions,
  type CombatEffectApplication,
  type CombatEnemyDefinition,
  type CombatEquipmentDefinition,
  type CombatInteractionDefinition,
  type CombatTerrainDefinition,
} from './definitions.js';
import { checkedDistinct, checkedId, checkedNumber, invalidCombat } from './validation.js';

/** Definitions that were checked together. It holds Maps and is never saved. */
export interface CombatCatalog {
  readonly abilities: ReadonlyMap<string, CombatAbilityDefinition>;
  readonly universalAbilityIds: readonly string[];
  readonly equipment: ReadonlyMap<string, CombatEquipmentDefinition>;
  /** The ability of each technique. */
  readonly techniques: ReadonlyMap<TechniqueId, string>;
  readonly enemies: ReadonlyMap<string, CombatEnemyDefinition>;
  readonly terrains: ReadonlyMap<TerrainId, CombatTerrainDefinition>;
  readonly arenas: ReadonlyMap<string, CombatArenaDefinition & { readonly board: HexBoard }>;
  readonly interactions: readonly CombatInteractionDefinition[];
}

/**
 * Items, skills and effects belong to other catalogs and are not checked here: see
 * `combatEffectIds`.
 *
 * @throws RangeError when a definition is invalid, repeated or refers to a missing one.
 */
export function createCombatCatalog(definitions: CombatDefinitions): CombatCatalog {
  const { universalAbilityIds, interactions } = definitions;
  const abilities = byKey('ability', definitions.abilities, ({ id }) => id);
  const ability = (id: string): CombatAbilityDefinition =>
    abilities.get(id) ?? invalidCombat(`unknown ability ${id}`);

  for (const each of abilities.values()) checkAbility(each);
  checkedDistinct('universal ability', universalAbilityIds);
  universalAbilityIds.forEach(ability);

  const equipment = byKey('equipment', definitions.equipment, ({ itemId }) => itemId);
  for (const { itemId, abilityIds, damageTaken } of equipment.values()) {
    abilityIds.forEach(ability);
    checkDamageTaken(itemId, damageTaken);
  }

  const techniques = byKey('technique', definitions.techniques, ({ techniqueId }) => techniqueId);
  for (const { abilityId } of techniques.values()) ability(abilityId);

  const enemies = byKey('enemy', definitions.enemies, ({ id }) => id);
  for (const enemy of enemies.values()) {
    checkEnemy(enemy);
    checkedDistinct(`ability of ${enemy.id}`, enemy.abilityIds);
    for (const id of enemy.abilityIds) {
      const { resolution, consumes, stabilizes } = ability(id);
      if (resolution.kind === 'check' || consumes || stabilizes) {
        invalidCombat(`${enemy.id} cannot use ${id}, which needs a character`);
      }
    }
  }

  const terrains = byKey('terrain', definitions.terrains, ({ terrainId }) => terrainId);
  for (const { terrainId, cover = 0, effectsOnEntering } of terrains.values()) {
    checkedNumber(`cover of ${terrainId}`, cover);
    checkEffects(terrainId, effectsOnEntering);
  }

  checkedDistinct(
    'interaction',
    interactions.map(({ id }) => checkedId('interaction', id)),
  );
  for (const interaction of interactions) {
    const { id, effectId, damageType, attackModifier, damagePercent } = interaction;
    checkedId(`effect of ${id}`, effectId);
    if (damageType !== undefined) checkDamageType(id, damageType);
    checkedNumber(`attack modifier of ${id}`, attackModifier ?? 0);
    checkedNumber(`damage of ${id}`, damagePercent ?? 100, 0);
    checkEffects(id, interaction.effectsOnTarget);
  }

  const arenas = byKey('arena', definitions.arenas, ({ id }) => id);
  return {
    abilities,
    universalAbilityIds,
    equipment,
    techniques: new Map(
      Array.from(techniques.values(), ({ techniqueId, abilityId }) => [techniqueId, abilityId]),
    ),
    enemies,
    terrains,
    arenas: new Map(
      Array.from(arenas.values(), (arena) => {
        for (const { abilityId } of arena.features ?? []) ability(abilityId);
        return [arena.id, { ...arena, board: checkedArenaBoard(arena) }];
      }),
    ),
    interactions,
  };
}

/**
 * Every effect that combat could ask for, remove or react to. Compare it with the content of the
 * effects system when both are loaded, so that an unknown one is not found in the middle of a combat.
 */
export function combatEffectIds(catalog: CombatCatalog): readonly string[] {
  const named = (effects: readonly CombatEffectApplication[] = []) =>
    effects.map(({ definitionId }) => definitionId);
  return [
    ...new Set([
      ...Array.from(catalog.abilities.values()).flatMap((ability) => [
        ...named(ability.effectsOnTarget),
        ...named(ability.effectsOnActor),
        ...(ability.removesFromTarget ?? []),
      ]),
      ...Array.from(catalog.terrains.values()).flatMap((terrain) =>
        named(terrain.effectsOnEntering),
      ),
      ...catalog.interactions.flatMap((interaction) => [
        interaction.effectId,
        ...named(interaction.effectsOnTarget),
      ]),
    ]),
  ].sort();
}

function byKey<T>(
  what: string,
  definitions: readonly T[],
  keyOf: (definition: T) => string,
): ReadonlyMap<string, T> {
  const keys = definitions.map((definition) => checkedId(what, keyOf(definition)));
  checkedDistinct(what, keys);
  return new Map(definitions.map((definition) => [keyOf(definition), definition]));
}

function checkAbility(ability: CombatAbilityDefinition): void {
  const { id, cost, grants = {}, targeting, resolution, displacement, terrain } = ability;
  for (const points of [cost, grants]) {
    checkedNumber(`action points of ${id}`, points.action ?? 0, 0);
    checkedNumber(`movement points of ${id}`, points.movement ?? 0, 0);
  }
  checkedNumber(`cooldown of ${id}`, ability.cooldownRounds ?? 1, 1);
  checkedNumber(`uses of ${id}`, ability.usesPerCombat ?? 1, 1);
  for (const { itemId, quantity } of ability.consumes ?? []) {
    checkedId(`item of ${id}`, itemId);
    checkedNumber(`quantity of ${itemId}`, quantity, 1);
  }

  const { minimum, maximum } = targeting.range;
  checkedNumber(`minimum range of ${id}`, minimum, 0);
  checkedNumber(`maximum range of ${id}`, maximum, minimum);
  if (targeting.area.shape === 'radius') {
    checkedNumber(`radius of ${id}`, targeting.area.radius, 0, 100);
  }

  if (resolution.kind === 'attack') {
    checkAttribute(id, resolution.attributeId);
    checkedNumber(`accuracy of ${id}`, resolution.modifier);
  }
  if (resolution.kind === 'check') {
    if (resolution.attributeId !== undefined) checkAttribute(id, resolution.attributeId);
    checkedNumber(`difficulty of ${id}`, resolution.difficulty);
    if (resolution.worksOn.some((outcome) => !CHECK_OUTCOMES.includes(outcome))) {
      invalidCombat(`${id} works on an unknown outcome`);
    }
  }
  if (ability.damage) {
    checkAmount(id, ability.damage);
    checkDamageType(id, ability.damage.type);
  }
  if (ability.healing) {
    checkAmount(id, ability.healing);
    if (targeting.condition === 'downed') invalidCombat(`${id} cannot heal who is downed`);
  }
  checkEffects(id, ability.effectsOnTarget);
  checkEffects(id, ability.effectsOnActor);
  for (const effectId of ability.removesFromTarget ?? []) checkedId(`effect of ${id}`, effectId);
  if (displacement) checkedNumber(`displacement of ${id}`, displacement.distance, 1, 100);
  if (terrain) {
    checkedId(`terrain of ${id}`, terrain.terrainId);
    checkedNumber(`movement cost of ${id}`, terrain.movementCost, 0);
    if (terrain.rounds !== null) checkedNumber(`rounds of ${id}`, terrain.rounds, 1);
  }
  if (ability.stabilizes && targeting.condition !== 'downed') {
    invalidCombat(`${id} stabilizes, so it must be for those who are downed`);
  }
}

function checkEnemy(enemy: CombatEnemyDefinition): void {
  const { id, behavior } = enemy;
  for (const attributeId of ATTRIBUTE_IDS) {
    checkedNumber(`${attributeId} of ${id}`, enemy.attributes[attributeId]);
  }
  for (const [skillId, value] of Object.entries(enemy.skills)) {
    checkedNumber(`${skillId} of ${id}`, value);
  }
  checkedNumber(`health of ${id}`, enemy.maximumHealth, 1);
  checkedNumber(`defense of ${id}`, enemy.defense);
  checkedNumber(`armor of ${id}`, enemy.armor, 0);
  checkedNumber(`movement of ${id}`, enemy.movementModifier);
  checkedNumber(`actions of ${id}`, enemy.actionModifier);
  checkedNumber(`initiative of ${id}`, enemy.initiativeModifier);
  checkDamageTaken(id, enemy.damageTaken);
  for (const weight of Object.values(behavior.weights)) {
    if (!Number.isFinite(weight)) invalidCombat(`a weight of ${id}`);
  }
}

function checkedArenaBoard(arena: CombatArenaDefinition): HexBoard {
  const { id, tiles, characterSpawns, enemySpawns, features = [] } = arena;
  const board = createHexBoard(tiles);
  for (const { coordinate, movementCost } of board.tiles.values()) {
    // Movement points have no fractions.
    checkedNumber(`movement cost at ${hexKey(coordinate)} of ${id}`, movementCost, 0);
  }
  const spawns = [...characterSpawns, ...enemySpawns].map(({ q, r }) => hexCoordinate(q, r));
  checkedDistinct(`spawn of ${id}`, spawns.map(hexKey));
  for (const spawn of spawns) {
    if (!getHexTile(board, spawn)?.traversable) {
      invalidCombat(`nobody can stand at the spawn ${hexKey(spawn)} of ${id}`);
    }
  }
  checkedDistinct(
    `feature of ${id}`,
    features.map((feature) => checkedId('feature', feature.id)),
  );
  for (const { coordinate } of features) {
    if (!getHexTile(board, coordinate)) {
      invalidCombat(`there is no tile for the feature at ${hexKey(coordinate)} of ${id}`);
    }
  }
  return board;
}

function checkAttribute(what: string, attributeId: string): void {
  if (!isAttributeId(attributeId)) invalidCombat(`unknown attribute ${attributeId} of ${what}`);
}

function checkAmount(what: string, { dice, attributeId }: CombatAmount): void {
  assertDiceSpec(dice);
  if (attributeId !== null) checkAttribute(what, attributeId);
}

function checkDamageType(what: string, type: string): void {
  if (!(COMBAT_DAMAGE_TYPES as readonly string[]).includes(type)) {
    invalidCombat(`unknown damage type ${type} of ${what}`);
  }
}

function checkDamageTaken(what: string, damageTaken: CombatDamageTaken = {}): void {
  for (const [type, percent] of Object.entries(damageTaken)) {
    checkDamageType(what, type);
    checkedNumber(`${type} damage taken by ${what}`, percent, 0);
  }
}

function checkEffects(what: string, effects: readonly CombatEffectApplication[] = []): void {
  for (const { definitionId, duration } of effects) {
    checkedId(`effect of ${what}`, definitionId);
    if (duration) checkedNumber(`rounds of ${definitionId}`, duration.rounds, 1);
  }
}
