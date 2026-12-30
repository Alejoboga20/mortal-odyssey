import type { HexCoordinate } from '../board/index.js';
import {
  parseIntegrationMessage,
  type ChangeHealthRequest,
  type StartCombatRequest,
} from '../integration/index.js';
import { createRandomStream } from '../random/index.js';
import type { GameSession } from '../session/index.js';
import {
  beginRound,
  createCombatTurns,
  endTurn,
  remainingRounds,
  startCombatTurn,
  type CombatParticipant,
  type CombatTurns,
  type PointAdjustments,
  type TurnParticipantId,
  type TurnTransition,
} from '../turns/index.js';
import { CombatDraft } from './draft.js';
import { createCombatants, createScene, type Combatant } from './scene.js';
import { refuseCombat } from './targeting.js';
import {
  COMBAT_DATA_VERSION,
  type CombatContext,
  type CombatState,
  type CombatTransition,
} from './types.js';
import { invalidCombat } from './validation.js';

/** Leaves room for the numbers that make identifiers of moves and effects from it. */
const MAX_COMBAT_ID_LENGTH = 80;

/**
 * Creates the combat that was asked for, and rolls initiative. The coordinator suspends exploration
 * before, because this never touches the turns of the session.
 *
 * @throws RangeError when the request is malformed, or names an arena, an enemy or a character that
 * does not exist, or when the arena has too few places. Those are mistakes of content.
 */
export function startCombat(
  session: GameSession,
  request: StartCombatRequest,
  context: CombatContext,
): CombatTransition {
  const checked = parseIntegrationMessage(request);
  if (checked.type !== 'start-combat') return invalidCombat(`request ${checked.type}`);
  const { combatId, cause, characterIds, arenaId } = checked;
  if (combatId.length > MAX_COMBAT_ID_LENGTH) invalidCombat(`identifier ${combatId} is too long`);
  const { catalog, rules } = context;
  const arena = catalog.arenas.get(arenaId) ?? invalidCombat(`unknown arena ${arenaId}`);

  const enemies = checked.enemies.map(({ participantId, definitionId }) => {
    const definition =
      catalog.enemies.get(definitionId) ?? invalidCombat(`unknown enemy ${definitionId}`);
    if (Object.hasOwn(session.positions, participantId)) {
      invalidCombat(`${participantId} is a character, not an enemy`);
    }
    return { participantId, definitionId, health: definition.maximumHealth };
  });
  const enemyIds = enemies.map(({ participantId }) => participantId);
  const positions = Object.fromEntries([
    ...placed(characterIds, arena.characterSpawns, arenaId),
    ...placed(enemyIds, arena.enemySpawns, arenaId),
  ]);

  const random = createRandomStream(session.seed, ['combat', combatId]);
  const base = {
    version: COMBAT_DATA_VERSION,
    combatId,
    cause,
    arenaId,
    board: arena.board,
    terrainChanges: [],
    characterIds,
    enemies,
    positions,
    cooldowns: [],
    uses: [],
    actionCount: 0,
    outcome: null,
  } as const;
  const slots = createCombatants(session, base, context).map(initiativeSlot);
  if (!slots.some(({ eligible }, index) => eligible && index < characterIds.length)) {
    return refuseCombat('nobody-able-to-fight');
  }
  const turns = createCombatTurns(
    inTieOrder(slots, characterIds.length, rules.initiative.ties),
    rules.initiative.policy,
    random,
  );
  const state: CombatState = { ...base, turns: turns.state, random: random.serialize() };
  const draft = new CombatDraft(session, state, context);
  draft.events.push({ type: 'combat-started', combatId, arenaId, positions }, ...turns.events);
  return draft.settle();
}

/**
 * Brings turns and outcome up to date with health and conditions. Call it after the effects system
 * carried out requests or reacted to events, so that whoever fell or recovered is noticed.
 */
export const refreshCombat = (
  session: GameSession,
  state: CombatState,
  context: CombatContext,
): CombatTransition => new CombatDraft(session, state, context).settle();

/**
 * Carries out a `change-health` for an enemy, such as periodic damage. The amount is final: neither
 * armor nor resistances apply. Does nothing to a defeated enemy or after the combat.
 *
 * @throws RangeError when it is not about an enemy of this combat.
 */
export function applyCombatRequest(
  session: GameSession,
  state: CombatState,
  { subject, amount, cause }: ChangeHealthRequest,
  context: CombatContext,
): CombatTransition {
  if (subject.kind !== 'enemy' || subject.combatId !== state.combatId) {
    return invalidCombat('only the health of its own enemies belongs to a combat');
  }
  const enemy =
    createScene(session, state, context).combatants.get(subject.participantId) ??
    invalidCombat(`unknown enemy ${subject.participantId}`);
  if (enemy.side !== 'enemies') return invalidCombat(`${subject.participantId} is not an enemy`);
  const draft = new CombatDraft(session, state, context);
  if (!state.outcome && enemy.condition !== 'gone') {
    draft.changeHealth(enemy, amount, `${cause.system}:${cause.id}`);
  }
  return draft.settle();
}

/**
 * Ends the combat without a winner. When and how a party may retreat is an open decision, so no
 * command of a player does this: whoever decides it calls this.
 */
export function withdrawFromCombat(
  session: GameSession,
  state: CombatState,
  context: CombatContext,
): CombatTransition {
  if (state.outcome) return refuseCombat('combat-over');
  const draft = new CombatDraft(session, state, context);
  draft.end('withdrawal');
  return draft.result();
}

/** Internal. */
export const beginCombatRound = (
  session: GameSession,
  state: CombatState,
  context: CombatContext,
): CombatTransition => changeCombatTurns(session, state, context, beginRound);

/**
 * Internal. Fresh budgets, from the statistics and effects of now. Whoever may not move or act still
 * has the turn, with 0 points, so that time passes for them too.
 */
export function startCombatantTurn(
  session: GameSession,
  state: CombatState,
  participantId: TurnParticipantId,
  context: CombatContext,
): CombatTransition {
  const combatant = createScene(session, state, context).combatants.get(participantId);
  if (!combatant) return refuseCombat('unknown-participant');
  const { statistics, effects, side } = combatant;
  const adjustments = (amount: number, isAllowed: boolean): PointAdjustments => ({
    modifiers: [{ source: side === 'characters' ? 'character' : 'enemy', amount }],
    restrictions: isAllowed ? [] : [{ source: 'effects', maximum: 0 }],
  });
  return changeCombatTurns(session, state, context, (turns) =>
    startCombatTurn(turns, {
      participantId,
      config: context.rules.turns,
      movement: adjustments(statistics.movementModifier, effects.canMove),
      action: adjustments(statistics.actionModifier, effects.canAct),
    }),
  );
}

/** Internal. */
export const endCombatantTurn = (
  session: GameSession,
  state: CombatState,
  participantId: TurnParticipantId,
  context: CombatContext,
): CombatTransition =>
  changeCombatTurns(session, state, context, (turns) => endTurn(turns, participantId));

function changeCombatTurns(
  session: GameSession,
  state: CombatState,
  context: CombatContext,
  change: (turns: CombatTurns) => TurnTransition<CombatTurns>,
): CombatTransition {
  if (state.outcome) return refuseCombat('combat-over');
  const result = change(state.turns);
  if (!result.ok) return result;
  const draft = new CombatDraft(session, withoutExpired(state, result.state), context);
  draft.keepTurns(result);
  return draft.settle();
}

/** What is over has no effect anyway. This only keeps the state small. */
function withoutExpired(state: CombatState, { clock }: CombatTurns): CombatState {
  return {
    ...state,
    cooldowns: state.cooldowns.filter(({ duration }) => remainingRounds(duration, clock) > 0),
    terrainChanges: state.terrainChanges.filter(
      ({ duration }) => !duration || remainingRounds(duration, clock) > 0,
    ),
  };
}

/** One participant per place, in the given order. */
function placed(
  ids: readonly string[],
  spawns: readonly HexCoordinate[],
  arenaId: string,
): (readonly [string, HexCoordinate])[] {
  return ids.map((id, index) => [
    id,
    spawns[index] ?? invalidCombat(`the arena ${arenaId} has no place for ${id}`),
  ]);
}

const initiativeSlot = ({
  participantId,
  condition,
  statistics,
}: Combatant): CombatParticipant & { readonly bonus: number } => ({
  participantId,
  eligible: condition === 'able',
  initiativeModifiers: [{ source: 'initiative', amount: statistics.initiativeModifier }],
  bonus: statistics.initiativeModifier,
});

/** The turn engine keeps the given order for equal totals, so this order is what breaks ties. */
function inTieOrder(
  slots: readonly (CombatParticipant & { readonly bonus: number })[],
  characterCount: number,
  ties: CombatContext['rules']['initiative']['ties'],
): readonly CombatParticipant[] {
  switch (ties) {
    case 'characters-first':
      return slots;
    case 'enemies-first':
      return [...slots.slice(characterCount), ...slots.slice(0, characterCount)];
    case 'highest-modifier':
      return [...slots].sort((a, b) => b.bonus - a.bonus);
  }
}
