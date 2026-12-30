import {
  getHexTile,
  hexEquals,
  hexKey,
  hexLine,
  updateHexTiles,
  type HexBoard,
  type HexCoordinate,
  type TraversalPolicy,
} from '../board/index.js';
import {
  attributeModifier,
  type AttributeId,
  type AttributeValues,
  type SkillId,
  type SkillValues,
  type StatisticId,
} from '../characters/index.js';
import { mapAttributes } from '../characters/attributes.js';
import { totalModifiers } from '../characters/modifiers.js';
import type { EffectSubject, SubjectEffects } from '../integration/index.js';
import { characterStatistics, type GameSession } from '../session/index.js';
import { remainingRounds, type TurnParticipantId } from '../turns/index.js';
import type { CombatDamageTaken } from './definitions.js';
import type { CombatContext, CombatEnemy, CombatState } from './types.js';
import { invalidCombat } from './validation.js';

/** The numbers of a participant now, with every modifier. The same for characters and enemies. */
export interface CombatStatistics extends Readonly<Record<StatisticId, number>> {
  readonly attributeModifiers: AttributeValues;
  readonly skills: SkillValues;
  readonly currentHealth: number;
}

/** A participant as others see them now. Calculated, never stored. */
export interface Combatant {
  readonly participantId: TurnParticipantId;
  readonly side: 'characters' | 'enemies';
  readonly subject: EffectSubject;
  readonly position: HexCoordinate;
  /** `gone` is a defeated enemy or an incapacitated character. They occupy nothing. */
  readonly condition: 'able' | 'downed' | 'gone';
  readonly statistics: CombatStatistics;
  readonly effects: SubjectEffects;
  /** One per source, such as the kind of enemy or each piece of equipment. */
  readonly damageTaken: readonly CombatDamageTaken[];
}

/** Internal. Everything that targeting and calculations read. A snapshot. */
export interface CombatScene {
  readonly board: HexBoard;
  readonly combatants: ReadonlyMap<TurnParticipantId, Combatant>;
}

export function createScene(
  session: GameSession,
  state: CombatState,
  context: CombatContext,
): CombatScene {
  const all = createCombatants(session, state, context);
  return {
    board: combatBoard(state),
    combatants: new Map(all.map((combatant) => [combatant.participantId, combatant])),
  };
}

/** What has to be known of a combat to know its participants. Turns are not part of it. */
type Placement = Pick<CombatState, 'combatId' | 'characterIds' | 'enemies' | 'positions'>;

/** Characters first, each side in the order of the request. */
export const createCombatants = (
  session: GameSession,
  state: Placement,
  context: CombatContext,
): readonly Combatant[] => [
  ...state.characterIds.map((id) => characterCombatant(session, state, id, context)),
  ...state.enemies.map((enemy) => enemyCombatant(state, enemy, context)),
];

/** The arena with the changes that apply now. */
export function combatBoard({ board, terrainChanges, turns }: CombatState): HexBoard {
  const active = terrainChanges.filter(
    ({ duration }) => !duration || remainingRounds(duration, turns.clock) > 0,
  );
  if (active.length === 0) return board;
  return updateHexTiles(
    board,
    active.map(({ coordinate, terrainId, traversable, movementCost }) => ({
      coordinate,
      terrainId,
      traversable,
      movementCost,
    })),
  );
}

function characterCombatant(
  session: GameSession,
  state: Placement,
  characterId: string,
  { catalog, effects: effectsOn, session: rules }: CombatContext,
): Combatant {
  // Includes equipment and effects, so `effects.modifiers` must not be added.
  const statistics = characterStatistics(session, characterId, rules);
  const subject = { kind: 'character', characterId } as const;
  const effects = effectsOn(subject);
  const { condition } = effects;
  const equipped = Object.values(session.inventories[characterId]?.equipment ?? {});
  return {
    participantId: characterId,
    side: 'characters',
    subject,
    position: positionOf(state, characterId),
    // The effects system hears about 0 health only after this command.
    condition:
      condition === 'incapacitated'
        ? 'gone'
        : condition === 'able' && statistics.currentHealth > 0
          ? 'able'
          : 'downed',
    statistics,
    effects,
    damageTaken: equipped.flatMap(({ itemId }) => catalog.equipment.get(itemId)?.damageTaken ?? []),
  };
}

function enemyCombatant(
  state: Placement,
  { participantId, definitionId, health }: CombatEnemy,
  { catalog, effects: effectsOn, session: { characters } }: CombatContext,
): Combatant {
  const definition =
    catalog.enemies.get(definitionId) ?? invalidCombat(`unknown enemy ${definitionId}`);
  const subject = { kind: 'enemy', combatId: state.combatId, participantId } as const;
  const effects = effectsOn(subject);
  const totals = totalModifiers(characters, effects.modifiers);
  const statistic = (id: StatisticId, base: number, minimum = -Infinity) =>
    Math.max(minimum, base + (totals.statistic.get(id) ?? 0));
  const skills: Record<SkillId, number> = { ...definition.skills };
  for (const [id, total] of totals.skill) skills[id] = (skills[id] ?? 0) + total;
  const maximumHealth = statistic('maximumHealth', definition.maximumHealth, 1);
  return {
    participantId,
    side: 'enemies',
    subject,
    position: positionOf(state, participantId),
    condition: health > 0 ? 'able' : 'gone',
    statistics: {
      attributeModifiers: mapAttributes((id) =>
        attributeModifier(
          characters.rules.attributeModifier,
          definition.attributes[id] + (totals.attribute.get(id) ?? 0),
        ),
      ),
      skills,
      currentHealth: Math.min(health, maximumHealth),
      maximumHealth,
      defense: statistic('defense', definition.defense),
      armor: statistic('armor', definition.armor, 0),
      movementModifier: statistic('movementModifier', definition.movementModifier),
      actionModifier: statistic('actionModifier', definition.actionModifier),
      initiativeModifier: statistic('initiativeModifier', definition.initiativeModifier),
      inventorySlotModifier: 0,
    },
    effects,
    damageTaken: definition.damageTaken ? [definition.damageTaken] : [],
  };
}

export const attributeOf = ({ statistics }: Combatant, id: AttributeId | null): number =>
  id === null ? 0 : statistics.attributeModifiers[id];

export function combatantOf(scene: CombatScene, participantId: string): Combatant {
  return scene.combatants.get(participantId) ?? invalidCombat(`unknown participant`);
}

export function positionOf({ positions }: Placement, participantId: string): HexCoordinate {
  return positions[participantId] ?? invalidCombat(`${participantId} has no position`);
}

/** The same scene with someone somewhere else. */
export function movedTo(
  scene: CombatScene,
  participantId: string,
  position: HexCoordinate,
): CombatScene {
  const combatants = new Map(scene.combatants);
  combatants.set(participantId, { ...combatantOf(scene, participantId), position });
  return { ...scene, combatants };
}

/** Whoever stands or lies there. */
export function occupantOf(scene: CombatScene, coordinate: HexCoordinate): Combatant | undefined {
  for (const combatant of scene.combatants.values()) {
    if (combatant.condition !== 'gone' && hexEquals(combatant.position, coordinate)) {
      return combatant;
    }
  }
  return undefined;
}

/**
 * How one participant can walk. Occupied hexagons can be crossed as the rules say, but never be the
 * end of a way: see `canStandOn`.
 */
export function movementPolicy(
  scene: CombatScene,
  mover: Combatant,
  { catalog, rules: { movement } }: CombatContext,
): TraversalPolicy {
  const occupied = new Map<string, boolean>();
  for (const other of scene.combatants.values()) {
    if (other === mover || other.condition === 'gone') continue;
    const canCross = other.side === mover.side ? movement.throughAllies : movement.throughEnemies;
    occupied.set(hexKey(other.position), canCross);
  }
  return ({ from, to }) => {
    const isStop = catalog.terrains.get(from.terrainId)?.endsMovement;
    if (isStop && !hexEquals(from.coordinate, mover.position)) return null;
    if (!to.traversable || occupied.get(hexKey(to.coordinate)) === false) return null;
    return to.movementCost;
  };
}

export const canStandOn = (scene: CombatScene, coordinate: HexCoordinate): boolean =>
  getHexTile(scene.board, coordinate)?.traversable === true && !occupantOf(scene, coordinate);

/** Whether nothing between two hexagons blocks sight. Both ends never do, and neither do holes. */
export function hasCombatSight(
  scene: CombatScene,
  from: HexCoordinate,
  to: HexCoordinate,
  { catalog, rules: { sight } }: CombatContext,
): boolean {
  return hexLine(from, to)
    .slice(1, -1)
    .every((coordinate) => {
      const terrainId = getHexTile(scene.board, coordinate)?.terrainId;
      if (terrainId !== undefined && catalog.terrains.get(terrainId)?.blocksSight) return false;
      return !sight.blockedByParticipants || occupantOf(scene, coordinate)?.condition !== 'able';
    });
}
