import {
  addHexes,
  findPath,
  findReachableTiles,
  getHexTile,
  hasHexTile,
  hexCoordinate,
  hexDistance,
  hexEquals,
  hexLine,
  subtractHexes,
  type HexCoordinate,
  type ReachableTile,
} from '../board/index.js';
import { rollDice } from '../dice/index.js';
import { restoreRandom, type RandomGenerator } from '../random/index.js';
import { payItemCost, resolveCheck, type GameSession } from '../session/index.js';
import {
  activeTurn,
  changeBudgets,
  spendPoints,
  startDuration,
  type TurnParticipantId,
} from '../turns/index.js';
import {
  activeInteractions,
  attackNumbers,
  attackOutcome,
  damageNumbers,
  mitigatedDamage,
} from './calculation.js';
import { CombatDraft } from './draft.js';
import {
  attributeOf,
  canStandOn,
  combatantOf,
  createScene,
  movementPolicy,
  occupantOf,
  type Combatant,
  type CombatScene,
} from './scene.js';
import {
  characterCheck,
  isSameOwner,
  itemPayment,
  planAbility,
  refuseCombat,
  type AbilityPlan,
  type CombatAbilityUse,
} from './targeting.js';
import type {
  CombatContext,
  CombatRefusal,
  CombatState,
  CombatTerrainChange,
  CombatTransition,
} from './types.js';

/**
 * Where a participant can go now, with the cost, including where they are. Empty when they cannot
 * move or it is not their turn.
 */
export function reachableCombatTiles(
  session: GameSession,
  state: CombatState,
  participantId: TurnParticipantId,
  context: CombatContext,
): readonly ReachableTile[] {
  const scene = createScene(session, state, context);
  const mover = scene.combatants.get(participantId);
  const turn = activeTurn(state.turns);
  if (!mover || checkMover(state, mover) || !turn) return [];
  return reachableIn(scene, mover, turn.budgets.movement.remaining, context);
}

/** Internal. */
export const reachableIn = (
  scene: CombatScene,
  mover: Combatant,
  budget: number,
  context: CombatContext,
): readonly ReachableTile[] =>
  findReachableTiles(scene.board, mover.position, budget, {
    policy: movementPolicy(scene, mover, context),
  }).filter(
    ({ coordinate }) => hexEquals(coordinate, mover.position) || canStandOn(scene, coordinate),
  );

/** Internal. Walks the cheapest way to a hexagon, all of it or not at all. */
export function moveCombatant(
  session: GameSession,
  state: CombatState,
  { participantId, destination }: { participantId: string; destination: HexCoordinate },
  context: CombatContext,
): CombatTransition {
  const scene = createScene(session, state, context);
  const mover = scene.combatants.get(participantId);
  if (!mover) return refuseCombat('unknown-participant');
  const refusal = checkMover(state, mover);
  if (refusal) return refusal;
  const target = hexCoordinate(destination.q, destination.r);
  if (!hasHexTile(scene.board, target)) return refuseCombat('tile-not-on-board');
  if (hexEquals(target, mover.position)) return refuseCombat('already-there');
  if (occupantOf(scene, target)) return refuseCombat('tile-occupied');
  const route = findPath(scene.board, mover.position, target, {
    policy: movementPolicy(scene, mover, context),
  });
  if (!route.found) return refuseCombat('no-known-way');
  const paid = spendPoints(state.turns, participantId, { movement: route.cost });
  if (!paid.ok) return paid;

  const draft = new CombatDraft(session, state, context);
  draft.beginUse();
  draft.keepTurns(paid);
  draft.moveAlong(mover, route.path, false);
  return draft.settle();
}

/** Internal. Uses an ability, completely or not at all. Nothing is rolled before all is checked. */
export function useCombatAbility(
  session: GameSession,
  state: CombatState,
  use: CombatAbilityUse,
  context: CombatContext,
): CombatTransition {
  const scene = createScene(session, state, context);
  const plan = planAbility(session, state, scene, use, context);
  if (!plan.ok) return plan;
  if (plan.refusal) return plan.refusal;

  const { ability, actor, affected, hexes, target } = plan;
  const draft = new CombatDraft(session, state, context);
  const useId = draft.beginUse();
  pay(draft, plan);
  draft.events.push({
    type: 'ability-used',
    useId,
    participantId: actor.participantId,
    abilityId: ability.id,
    target,
    hexes,
    affectedIds: affected.map(({ participantId }) => participantId),
  });

  const random = restoreRandom(state.random);
  const works = resolutionOf(draft, plan, scene, random, useId, context);
  const hits = affected.flatMap((each) => {
    const outcome = works(each);
    if (outcome === 'miss') return [];
    applyToTarget(draft, plan, each, outcome === 'critical-hit', random, useId, context);
    return [each];
  });
  draft.state = { ...draft.state, random: random.serialize() };

  if (hits.length > 0) draft.applyEffects(ability.effectsOnActor, actor.subject);
  const consumed = new Set(
    hits.flatMap((each) =>
      activeInteractions(ability, actor, each, context)
        .filter(({ on, consumesEffect }) => on === 'actor' && consumesEffect)
        .map(({ effectId }) => effectId),
    ),
  );
  for (const effectId of consumed) draft.removeEffect(effectId, actor.subject);
  // A check that fails also fails to build.
  if (ability.terrain && works(null) !== 'miss') changeTerrain(draft, plan, useId);
  return draft.settle();
}

function checkMover({ outcome, turns }: CombatState, mover: Combatant): CombatRefusal | null {
  if (outcome) return refuseCombat('combat-over');
  const turn = spendPoints(turns, mover.participantId, {});
  if (!turn.ok) return turn;
  const canMove = mover.condition === 'able' && mover.effects.canMove;
  return canMove ? null : refuseCombat('cannot-move');
}

function pay(draft: CombatDraft, { ability, owner, actor }: AbilityPlan): void {
  const { participantId } = actor;
  const { id: abilityId, cost, grants, consumes, cooldownRounds, usesPerCombat } = ability;
  const { turns } = draft.state;
  draft.keepTurns(
    grants
      ? changeBudgets(turns, participantId, { reason: `ability:${abilityId}`, cost, grant: grants })
      : spendPoints(turns, participantId, cost),
  );
  if (consumes) {
    const paid = payItemCost(draft.session, itemPayment(ability, participantId));
    if (!paid.ok) throw new Error('Unexpected refusal of items');
    draft.keepSession(paid);
  }
  const isOther = (entry: { owner: AbilityPlan['owner']; abilityId: string }) =>
    entry.abilityId !== abilityId || !isSameOwner(entry.owner, owner);
  const { state } = draft;
  if (cooldownRounds !== undefined) {
    const duration = startDuration(state.turns.clock, cooldownRounds);
    draft.state = {
      ...draft.state,
      cooldowns: [...state.cooldowns.filter(isOther), { owner, abilityId, duration }],
    };
  }
  if (usesPerCombat !== undefined) {
    const count = (state.uses.find((entry) => !isOther(entry))?.count ?? 0) + 1;
    draft.state = {
      ...draft.state,
      uses: [...state.uses.filter(isOther), { owner, abilityId, count }],
    };
  }
}

type Outcome = ReturnType<typeof attackOutcome>;

/**
 * How the ability works on each target. A check is rolled once, now, by the session. Attacks are
 * rolled one by one when they are asked for. Null asks about the ability as a whole.
 */
function resolutionOf(
  draft: CombatDraft,
  plan: AbilityPlan,
  scene: CombatScene,
  random: RandomGenerator,
  useId: string,
  context: CombatContext,
): (target: Combatant | null) => Outcome {
  const { ability, actor } = plan;
  const { resolution } = ability;
  switch (resolution.kind) {
    case 'automatic':
      return () => 'hit';
    case 'check': {
      const check = resolveCheck(draft.session, characterCheck(plan, resolution), context.session);
      draft.keepSession(check);
      const outcome = resolution.worksOn.includes(check.result.outcome) ? 'hit' : 'miss';
      return () => outcome;
    }
    case 'attack':
      return (target) => {
        if (!target) return 'hit';
        const numbers = attackNumbers(ability, resolution, actor, target, scene, context);
        const { modifiers, bonus, defense } = numbers;
        const roll = rollDice(random, { count: 1, sides: context.rules.attack.sides });
        const outcome = attackOutcome(roll.total, bonus, defense, context.rules);
        draft.events.push({
          type: 'attack-resolved',
          useId,
          participantId: actor.participantId,
          targetId: target.participantId,
          roll,
          modifiers,
          total: roll.total + bonus,
          defense,
          outcome,
        });
        return outcome;
      };
  }
}

function applyToTarget(
  draft: CombatDraft,
  { ability, actor }: AbilityPlan,
  target: Combatant,
  isCritical: boolean,
  random: RandomGenerator,
  useId: string,
  context: CombatContext,
): void {
  const { participantId: targetId, subject, statistics } = target;
  const reason = `combat:${useId}`;
  const interactions = activeInteractions(ability, actor, target, context);
  let isStanding = true;

  const damage = damageNumbers(ability, actor, target, context);
  if (damage) {
    const { type: damageType, dice, bonus, percent, armor } = damage;
    const count = isCritical ? dice.count * context.rules.attack.criticalDice : dice.count;
    const roll = rollDice(random, { ...dice, count });
    const amount = mitigatedDamage(roll.total, damage, context.rules);
    draft.events.push({
      type: 'damage-resolved',
      useId,
      targetId,
      damageType,
      roll,
      bonus,
      percent,
      armor,
      amount,
    });
    draft.changeHealth(target, 0 - amount, reason);
    isStanding = amount < statistics.currentHealth;
  }

  for (const { on, consumesEffect, effectId } of interactions) {
    if (on === 'target' && consumesEffect) draft.removeEffect(effectId, subject);
  }
  // Nothing more happens to whoever just fell. What that means is up to others.
  if (!isStanding) return;

  if (ability.healing) {
    const { dice, attributeId } = ability.healing;
    const roll = rollDice(random, dice);
    const amount = Math.max(0, roll.total + attributeOf(actor, attributeId));
    draft.events.push({ type: 'healing-resolved', useId, targetId, roll, amount });
    draft.changeHealth(target, amount, reason);
  }
  for (const definitionId of ability.removesFromTarget ?? []) {
    draft.removeEffect(definitionId, subject);
  }
  draft.applyEffects(ability.effectsOnTarget, subject);
  for (const { effectsOnTarget } of interactions) draft.applyEffects(effectsOnTarget, subject);
  if (ability.displacement) displace(draft, ability.displacement, actor, target, context);
  if (ability.stabilizes) {
    draft.events.push({
      type: 'stabilization-attempted',
      useId,
      characterId: actor.participantId,
      targetId,
      abilityId: ability.id,
    });
  }
}

/** In a straight line from or to the actor, until something is in the way. */
function displace(
  draft: CombatDraft,
  { direction, distance }: { direction: 'away' | 'toward'; distance: number },
  actor: Combatant,
  target: Combatant,
  { catalog }: CombatContext,
): void {
  const scene = draft.scene();
  const from = combatantOf(scene, actor.participantId).position;
  const start = combatantOf(scene, target.participantId).position;
  const gap = hexDistance(from, start);
  if (gap === 0) return;
  let line: readonly HexCoordinate[];
  if (direction === 'toward') line = hexLine(start, from).slice(1, -1);
  else {
    const offset = subtractHexes(start, from);
    const far = { q: offset.q * distance, r: offset.r * distance };
    line = hexLine(from, addHexes(start, far)).slice(gap + 1);
  }
  const path = [start];
  for (const step of line.slice(0, distance)) {
    if (!canStandOn(scene, step)) break;
    path.push(step);
    if (catalog.terrains.get(getHexTile(scene.board, step)?.terrainId ?? '')?.endsMovement) break;
  }
  draft.moveAlong(target, path, true);
}

function changeTerrain(draft: CombatDraft, { ability, hexes }: AbilityPlan, useId: string): void {
  const { terrain } = ability;
  if (!terrain) return;
  const { terrainId, traversable, movementCost, rounds } = terrain;
  const { board } = draft.scene();
  const { turns, terrainChanges } = draft.state;
  const changes = hexes
    // Rocks stay rocks.
    .filter((hex) => getHexTile(board, hex)?.traversable)
    .map((coordinate): CombatTerrainChange => ({
      useId,
      coordinate,
      terrainId,
      traversable,
      movementCost,
      duration: rounds === null ? null : startDuration(turns.clock, rounds),
    }));
  draft.state = { ...draft.state, terrainChanges: [...terrainChanges, ...changes] };
  draft.events.push({ type: 'arena-changed', changes });
}
