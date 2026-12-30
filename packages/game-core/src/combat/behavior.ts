import {
  compareHexes,
  findPath,
  hexDistance,
  hexEquals,
  tilesInRadius,
  type HexCoordinate,
} from '../board/index.js';
import type { GameSession } from '../session/index.js';
import { activeTurn, currentParticipant, type TurnParticipantId } from '../turns/index.js';
import { moveCombatant, reachableIn, useCombatAbility } from './actions.js';
import { attackNumbers, averageRoll, damageNumbers, mitigatedDamage } from './calculation.js';
import type { CombatBehaviorDefinition } from './definitions.js';
import { endCombatantTurn, startCombatantTurn } from './lifecycle.js';
import {
  attributeOf,
  canStandOn,
  createScene,
  hasCombatSight,
  movedTo,
  movementPolicy,
  type Combatant,
  type CombatScene,
} from './scene.js';
import { combatAbilities, planAbility, refuseCombat, type AbilityPlan } from './targeting.js';
import type { CombatContext, CombatState, CombatTransition } from './types.js';
import { invalidCombat } from './validation.js';

/** The next thing that an enemy does. Plain data, and never random. */
export type CombatEnemyDecision =
  | { readonly type: 'start-turn' | 'end-turn'; readonly participantId: TurnParticipantId }
  | {
      readonly type: 'move';
      readonly participantId: TurnParticipantId;
      readonly destination: HexCoordinate;
    }
  | {
      readonly type: 'use-ability';
      readonly participantId: TurnParticipantId;
      readonly abilityId: string;
      readonly target: HexCoordinate;
    };

/**
 * What the enemy whose turn it is would do. Null when it is not the turn of an enemy.
 *
 * It judges every ability from every hexagon within reach, and takes the highest score. Equal scores
 * are decided by the shortest way, the order of its abilities, and the canonical order of hexagons.
 */
export function decideForEnemy(
  session: GameSession,
  state: CombatState,
  context: CombatContext,
): CombatEnemyDecision | null {
  const participantId = currentParticipant(state.turns);
  const enemy = state.enemies.find((each) => each.participantId === participantId);
  if (state.outcome || !participantId || !enemy) return null;
  const turn = activeTurn(state.turns);
  if (!turn) return { type: 'start-turn', participantId };

  const scene = createScene(session, state, context);
  const actor = scene.combatants.get(participantId) ?? invalidCombat('unknown enemy');
  const { behavior } =
    context.catalog.enemies.get(enemy.definitionId) ??
    invalidCombat(`unknown enemy ${enemy.definitionId}`);
  const movement = actor.effects.canMove ? turn.budgets.movement.remaining : 0;

  const best = bestOption(session, state, scene, actor, behavior, movement, context);
  if (best) {
    const { position, abilityId, target } = best;
    return hexEquals(position, actor.position)
      ? { type: 'use-ability', participantId, abilityId, target }
      : { type: 'move', participantId, destination: position };
  }
  const destination = approach(session, state, scene, actor, behavior, movement, context);
  return destination
    ? { type: 'move', participantId, destination }
    : { type: 'end-turn', participantId };
}

/**
 * Lets the enemy whose turn it is do one thing. Only one, because its requests have to be carried
 * out before it can judge the next. Repeat until `currentParticipant` is somebody else.
 */
export function advanceEnemy(
  session: GameSession,
  state: CombatState,
  context: CombatContext,
): CombatTransition {
  if (state.outcome) return refuseCombat('combat-over');
  const decision = decideForEnemy(session, state, context);
  if (!decision) {
    return refuseCombat(
      state.turns.phase.status === 'between-rounds' ? 'no-round-in-progress' : 'not-an-enemy',
    );
  }
  const { participantId } = decision;
  switch (decision.type) {
    case 'start-turn':
      return startCombatantTurn(session, state, participantId, context);
    case 'move':
      return moveCombatant(session, state, decision, context);
    case 'use-ability':
      return useCombatAbility(session, state, decision, context);
    case 'end-turn':
      return endCombatantTurn(session, state, participantId, context);
  }
}

interface Option {
  readonly score: number;
  readonly position: HexCoordinate;
  readonly walk: number;
  readonly abilityId: string;
  readonly target: HexCoordinate;
}

function bestOption(
  session: GameSession,
  state: CombatState,
  scene: CombatScene,
  actor: Combatant,
  behavior: CombatBehaviorDefinition,
  movement: number,
  context: CombatContext,
): Option | undefined {
  const { participantId } = actor;
  const abilityIds = readyAbilityIds(session, state, participantId, context);
  if (abilityIds.length === 0) return undefined;
  // Already ordered by cost and then canonically.
  const tiles = reachableIn(scene, actor, movement, context);
  let best: Option | undefined;
  for (const { coordinate: position, cost: walk } of tiles) {
    const there = movedTo(scene, participantId, position);
    for (const abilityId of abilityIds) {
      const ability = context.catalog.abilities.get(abilityId);
      // Walking must leave enough points for an ability that costs movement too.
      if (!ability || walk + (ability.cost.movement ?? 0) > movement) continue;
      const targets =
        ability.targeting.mode === 'self'
          ? [position]
          : tilesInRadius(scene.board, position, ability.targeting.range.maximum).map(
              ({ coordinate }) => coordinate,
            );
      for (const target of targets) {
        const use = { participantId, abilityId, target };
        const plan = planAbility(session, state, there, use, context);
        if (!plan.ok || plan.refusal) continue;
        const score = scoreOf(plan, there, behavior, context);
        // The first of equal scores stays.
        if (score > (best?.score ?? 0)) best = { score, position, walk, abilityId, target };
      }
    }
  }
  return best;
}

function scoreOf(
  plan: AbilityPlan,
  scene: CombatScene,
  { weights }: CombatBehaviorDefinition,
  context: CombatContext,
): number {
  const { ability, actor, affected } = plan;
  const { resolution, healing } = ability;
  const isNew = (target: Combatant) => (effect: { readonly definitionId: string }) =>
    !target.effects.definitionIds.includes(effect.definitionId);
  let score = weights.effect * (ability.effectsOnActor ?? []).filter(isNew(actor)).length;
  for (const target of affected) {
    const chance =
      resolution.kind === 'attack'
        ? attackNumbers(ability, resolution, actor, target, scene, context).hitChance
        : 1;
    const numbers = damageNumbers(ability, actor, target, context);
    const damage = numbers ? mitigatedDamage(averageRoll(numbers.dice), numbers, context.rules) : 0;
    const effects = (ability.effectsOnTarget ?? []).filter(isNew(target)).length;
    const isAlly = target.side === actor.side;
    if (isAlly && ability.damage) {
      score -= chance * damage * weights.friendlyFire;
      continue;
    }
    const { currentHealth, maximumHealth } = target.statistics;
    score += chance * (damage * weights.damage + effects * weights.effect);
    if (damage >= currentHealth) score += chance * weights.defeat;
    if (healing) {
      const amount = averageRoll(healing.dice) + attributeOf(actor, healing.attributeId);
      const healed = Math.max(0, Math.min(amount, maximumHealth - currentHealth));
      // Healing the other side is a mistake.
      score += chance * healed * weights.healing * (isAlly ? 1 : -1);
    }
  }
  return score;
}

/** Null when it is close enough, or no way brings it closer. */
function approach(
  session: GameSession,
  state: CombatState,
  scene: CombatScene,
  actor: Combatant,
  behavior: CombatBehaviorDefinition,
  movement: number,
  context: CombatContext,
): HexCoordinate | null {
  const targets = [...scene.combatants.values()].filter(
    ({ side, condition }) => side !== actor.side && condition === 'able',
  );
  const ready = readyAbilityIds(session, state, actor.participantId, context).flatMap((id) => {
    const targeting = context.catalog.abilities.get(id)?.targeting;
    return targeting?.affects.enemies ? [targeting] : [];
  });
  const reach = Math.max(1, ...ready.map(({ range }) => range.maximum));
  const isClose = ({ position }: Combatant) =>
    hexDistance(actor.position, position) <= reach &&
    hasCombatSight(scene, actor.position, position, context);
  if (movement === 0 || targets.some(isClose)) return null;

  const walk = movementPolicy(scene, actor, context);
  // When others are in the way, it at least queues behind them.
  const ignoringOthers = movementPolicy(
    { ...scene, combatants: new Map([[actor.participantId, actor]]) },
    actor,
    context,
  );
  for (const policy of [walk, ignoringOthers]) {
    const routes = targets.flatMap((target) => {
      const route = findPath(scene.board, actor.position, target.position, {
        // The target is in the way of its own hexagon.
        policy: (step) =>
          hexEquals(step.to.coordinate, target.position) ? step.to.movementCost : policy(step),
      });
      return route.found ? [{ ...route, health: target.statistics.currentHealth }] : [];
    });
    routes.sort(
      (a, b) =>
        (behavior.approach === 'weakest' ? a.health - b.health : 0) ||
        a.cost - b.cost ||
        compareHexes(a.path.at(-1) ?? actor.position, b.path.at(-1) ?? actor.position),
    );
    const reachable = reachableIn(scene, actor, movement, context);
    for (const { path } of routes) {
      const step = path
        .slice(1)
        .findLast(
          (hex) =>
            canStandOn(scene, hex) &&
            reachable.some(({ coordinate }) => hexEquals(coordinate, hex)),
        );
      if (step) return step;
    }
  }
  return null;
}

/** Without cooldown and with uses left. What it costs is checked for each use. */
const readyAbilityIds = (
  session: GameSession,
  state: CombatState,
  participantId: TurnParticipantId,
  context: CombatContext,
): readonly string[] =>
  combatAbilities(session, state, participantId, context)
    .filter(({ featureId, cooldown, usesLeft }) => !featureId && cooldown === 0 && usesLeft !== 0)
    .map(({ abilityId }) => abilityId);
