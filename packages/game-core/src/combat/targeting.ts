import {
  getHexTile,
  hexDistance,
  hexEquals,
  hexLine,
  tilesInRadius,
  type HexCoordinate,
} from '../board/index.js';
import { eligibleTechniques, getPartyCharacter } from '../characters/index.js';
import {
  checkSpecification,
  payItemCost,
  type CharacterCheck,
  type GameSession,
} from '../session/index.js';
import { calculateOutcomeProbabilities, type CheckProbabilities } from '../skill-checks/index.js';
import {
  remainingRounds,
  spendPoints,
  type PointAmounts,
  type TurnParticipantId,
} from '../turns/index.js';
import { attackNumbers, type CombatAttackNumbers } from './calculation.js';
import type { CombatAbilityDefinition, CombatFeatureDefinition } from './definitions.js';
import {
  createScene,
  hasCombatSight,
  occupantOf,
  positionOf,
  type Combatant,
  type CombatScene,
} from './scene.js';
import type { CombatAbilityOwner, CombatContext, CombatRefusal, CombatState } from './types.js';

/** What someone wants to do. An intention, never a result. */
export interface CombatAbilityUse {
  readonly participantId: TurnParticipantId;
  readonly abilityId: string;
  /** The hexagon that was chosen. Ignored by abilities that are for oneself. */
  readonly target: HexCoordinate;
  /** To use something in the arena instead of an ability of one's own. */
  readonly featureId?: string;
}

/** An ability that a participant has now. */
export interface CombatAbilityOption {
  readonly abilityId: string;
  /** Null for their own. */
  readonly featureId: string | null;
  /** Rounds that must be completed until it can be used. 0 when it is ready. */
  readonly cooldown: number;
  /** Null without a limit. */
  readonly usesLeft: number | null;
}

export interface CombatExclusion {
  readonly participantId: TurnParticipantId;
  /** `not-affected`: this side is spared. `wrong-condition`: such as someone who is downed. */
  readonly reason: 'not-affected' | 'wrong-condition';
}

/** Internal. A use that was understood, allowed or not. */
export interface AbilityPlan {
  readonly ok: true;
  readonly ability: CombatAbilityDefinition;
  readonly actor: Combatant;
  readonly owner: CombatAbilityOwner;
  readonly origin: HexCoordinate;
  readonly target: HexCoordinate;
  readonly hexes: readonly HexCoordinate[];
  readonly affected: readonly Combatant[];
  readonly excluded: readonly CombatExclusion[];
  /** Why it cannot be done, or null. */
  readonly refusal: CombatRefusal | null;
}

/** What would happen, for an interface to show before anyone confirms. Rolls nothing. */
export interface CombatAbilityPreview {
  readonly refusal: CombatRefusal | null;
  readonly cost: PointAmounts;
  readonly consumes: NonNullable<CombatAbilityDefinition['consumes']>;
  readonly hexes: readonly HexCoordinate[];
  readonly affectedEnemyIds: readonly TurnParticipantId[];
  /** Includes whoever uses it. With a harmful ability, warn about friendly fire. */
  readonly affectedAllyIds: readonly TurnParticipantId[];
  /** In the area, but not affected. */
  readonly excluded: readonly CombatExclusion[];
  /** For attacks. One per affected participant. */
  readonly attacks: readonly (CombatAttackNumbers & { readonly targetId: TurnParticipantId })[];
  /** For abilities with a skill check. */
  readonly check: CheckProbabilities | null;
}

/** Internal. */
export const refuseCombat = (
  reason: Exclude<CombatRefusal['reason'], 'inventory' | 'insufficient-points'>,
): CombatRefusal => ({ ok: false, reason }) as CombatRefusal;

/** What a participant could use, their own first, ready or not. Empty for unknown participants. */
export function combatAbilities(
  session: GameSession,
  state: CombatState,
  participantId: TurnParticipantId,
  context: CombatContext,
): readonly CombatAbilityOption[] {
  if (!Object.hasOwn(state.positions, participantId)) return [];
  const position = positionOf(state, participantId);
  const option = (abilityId: string, feature?: CombatFeatureDefinition): CombatAbilityOption => ({
    abilityId,
    featureId: feature?.id ?? null,
    ...readiness(state, ownerOf(participantId, feature?.id), abilityId, context),
  });
  return [
    ...ownAbilityIds(session, state, participantId, context).map((id) => option(id)),
    ...featuresOf(state, context)
      .filter(({ coordinate }) => hexDistance(coordinate, position) <= 1)
      .map((feature) => option(feature.abilityId, feature)),
  ];
}

export function previewCombatAbility(
  session: GameSession,
  state: CombatState,
  use: CombatAbilityUse,
  context: CombatContext,
): CombatAbilityPreview | CombatRefusal {
  const scene = createScene(session, state, context);
  const plan = planAbility(session, state, scene, use, context);
  if (!plan.ok) return plan;
  const { ability, actor, affected } = plan;
  const { resolution } = ability;
  const idsOf = (isAlly: boolean) =>
    affected
      .filter(({ side }) => (side === actor.side) === isAlly)
      .map(({ participantId }) => participantId);
  return {
    refusal: plan.refusal,
    cost: { movement: ability.cost.movement ?? 0, action: ability.cost.action ?? 0 },
    consumes: ability.consumes ?? [],
    hexes: plan.hexes,
    affectedEnemyIds: idsOf(false),
    affectedAllyIds: idsOf(true),
    excluded: plan.excluded,
    attacks:
      resolution.kind === 'attack'
        ? affected.map((target) => ({
            targetId: target.participantId,
            ...attackNumbers(ability, resolution, actor, target, scene, context),
          }))
        : [],
    check:
      resolution.kind === 'check' && actor.side === 'characters'
        ? calculateOutcomeProbabilities(
            checkSpecification(session, characterCheck(plan, resolution), context.session),
          )
        : null,
  };
}

/** Internal. */
export const characterCheck = (
  { ability, actor }: AbilityPlan,
  {
    skillId,
    attributeId,
    difficulty,
    policy,
  }: Extract<CombatAbilityDefinition['resolution'], { kind: 'check' }>,
): CharacterCheck => ({
  checkId: `combat.${ability.id}`,
  characterId: actor.participantId,
  skillId,
  ...(attributeId !== undefined && { attributeId }),
  difficulty,
  policy,
});

/**
 * Internal. The only place that decides who is affected and whether it is allowed, for previews,
 * enemies and the real thing. Rolls and changes nothing.
 */
export function planAbility(
  session: GameSession,
  state: CombatState,
  scene: CombatScene,
  { participantId, abilityId, target: chosen, featureId }: CombatAbilityUse,
  context: CombatContext,
): AbilityPlan | CombatRefusal {
  const actor = scene.combatants.get(participantId);
  if (!actor) return refuseCombat('unknown-participant');
  const ability = context.catalog.abilities.get(abilityId);
  if (!ability) return refuseCombat('unknown-ability');
  const feature = featuresOf(state, context).find(({ id }) => id === featureId);
  if (featureId !== undefined && feature?.abilityId !== abilityId) {
    return refuseCombat('ability-not-available');
  }

  const { targeting, terrain, cost, consumes = [] } = ability;
  const owner = ownerOf(participantId, featureId);
  const origin = feature?.coordinate ?? actor.position;
  const target = targeting.mode === 'self' ? origin : { q: chosen.q, r: chosen.r };
  const hexes = areaOf(ability, scene, origin, target);
  const affected: Combatant[] = [];
  const excluded: CombatExclusion[] = [];
  for (const hex of hexes) {
    const occupant = occupantOf(scene, hex);
    if (!occupant) continue;
    const relation =
      occupant === actor ? 'self' : occupant.side === actor.side ? 'allies' : 'enemies';
    if (!targeting.affects[relation]) {
      excluded.push({ participantId: occupant.participantId, reason: 'not-affected' });
    } else if (occupant.condition !== (targeting.condition ?? 'able')) {
      excluded.push({ participantId: occupant.participantId, reason: 'wrong-condition' });
    } else affected.push(occupant);
  }

  const refusalOf = (): CombatRefusal | null => {
    if (state.outcome) return refuseCombat('combat-over');
    const turn = spendPoints(state.turns, participantId, {});
    if (!turn.ok) return turn;
    if (actor.condition !== 'able' || !actor.effects.canAct) return refuseCombat('cannot-act');

    if (feature) {
      if (hexDistance(feature.coordinate, actor.position) > 1) {
        return refuseCombat('not-next-to-feature');
      }
    } else if (!ownAbilityIds(session, state, participantId, context).includes(abilityId)) {
      return refuseCombat('ability-not-available');
    }
    // Checks, items and stabilizing are those of characters, also when a feature offers them.
    const needsCharacter =
      ability.resolution.kind === 'check' || consumes.length > 0 || ability.stabilizes;
    if (needsCharacter && actor.side !== 'characters') {
      return refuseCombat('ability-not-available');
    }
    const { cooldown, usesLeft } = readiness(state, owner, abilityId, context);
    if (cooldown > 0) return refuseCombat('on-cooldown');
    if (usesLeft === 0) return refuseCombat('no-uses-left');

    const tile = getHexTile(scene.board, target);
    if (!tile) return refuseCombat('tile-not-on-board');
    if (targeting.mode !== 'self') {
      const distance = hexDistance(origin, target);
      if (distance < targeting.range.minimum || distance > targeting.range.maximum) {
        return refuseCombat('out-of-range');
      }
      if (targeting.needsSight && !hasCombatSight(scene, origin, target, context)) {
        return refuseCombat('no-line-of-sight');
      }
    }
    if (terrain) {
      if (!tile.traversable) return refuseCombat('invalid-target');
      if (!terrain.traversable && hexes.some((hex) => occupantOf(scene, hex))) {
        return refuseCombat('tile-occupied');
      }
    } else if (affected.length === 0) return refuseCombat('invalid-target');
    if (
      targeting.mode === 'participant' &&
      !affected.some(({ position }) => hexEquals(position, target))
    ) {
      return refuseCombat('invalid-target');
    }

    const paid = spendPoints(state.turns, participantId, cost);
    if (!paid.ok) return paid;
    if (consumes.length === 0) return null;
    const items = payItemCost(session, itemPayment(ability, participantId));
    return items.ok ? null : items;
  };
  return {
    ok: true,
    ability,
    actor,
    owner,
    origin,
    target,
    hexes,
    affected,
    excluded,
    refusal: refusalOf(),
  };
}

/** Internal. */
export const itemPayment = ({ consumes = [] }: CombatAbilityDefinition, characterId: string) =>
  ({
    characterId,
    source: 'inventory',
    cost: { items: consumes.map((item) => ({ kind: 'stack' as const, ...item })) },
  }) as const;

/** Internal. */
export const isSameOwner = (a: CombatAbilityOwner, b: CombatAbilityOwner): boolean =>
  a.kind === b.kind && a.id === b.id;

const ownerOf = (participantId: string, featureId: string | undefined): CombatAbilityOwner =>
  featureId === undefined
    ? { kind: 'participant', id: participantId }
    : { kind: 'feature', id: featureId };

const featuresOf = (
  { arenaId }: CombatState,
  { catalog }: CombatContext,
): readonly CombatFeatureDefinition[] => catalog.arenas.get(arenaId)?.features ?? [];

/** From the content for enemies. For characters: universal, equipped, and professional techniques. */
function ownAbilityIds(
  session: GameSession,
  { enemies }: CombatState,
  participantId: string,
  { catalog, session: { characters, items } }: CombatContext,
): readonly string[] {
  const enemy = enemies.find((each) => each.participantId === participantId);
  if (enemy) return catalog.enemies.get(enemy.definitionId)?.abilityIds ?? [];
  const equipment = session.inventories[participantId]?.equipment ?? {};
  const character = getPartyCharacter(session.party, participantId);
  return [
    ...new Set([
      ...items.equipmentSlots.flatMap((slot) => {
        const itemId = equipment[slot]?.itemId;
        return itemId === undefined ? [] : (catalog.equipment.get(itemId)?.abilityIds ?? []);
      }),
      ...eligibleTechniques(characters, character).flatMap((techniqueId) => {
        const abilityId = catalog.techniques.get(techniqueId);
        return abilityId === undefined ? [] : [abilityId];
      }),
      ...catalog.universalAbilityIds,
    ]),
  ];
}

function readiness(
  { cooldowns, uses, turns }: CombatState,
  owner: CombatAbilityOwner,
  abilityId: string,
  { catalog }: CombatContext,
): Pick<CombatAbilityOption, 'cooldown' | 'usesLeft'> {
  const isIt = (entry: { readonly owner: CombatAbilityOwner; readonly abilityId: string }) =>
    entry.abilityId === abilityId && isSameOwner(entry.owner, owner);
  const cooldown = cooldowns.find(isIt);
  const limit = catalog.abilities.get(abilityId)?.usesPerCombat;
  return {
    cooldown: cooldown ? remainingRounds(cooldown.duration, turns.clock) : 0,
    usesLeft: limit === undefined ? null : Math.max(0, limit - (uses.find(isIt)?.count ?? 0)),
  };
}

/** Only hexagons that exist. */
function areaOf(
  { targeting: { area } }: CombatAbilityDefinition,
  { board }: CombatScene,
  origin: HexCoordinate,
  target: HexCoordinate,
): readonly HexCoordinate[] {
  if (!getHexTile(board, target)) return [];
  switch (area.shape) {
    case 'single':
      return [target];
    case 'radius':
      return tilesInRadius(board, target, area.radius).map(({ coordinate }) => coordinate);
    case 'line':
      return hexLine(origin, target)
        .slice(1)
        .filter((hex) => getHexTile(board, hex));
  }
}
