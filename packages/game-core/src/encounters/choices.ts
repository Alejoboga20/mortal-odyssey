import { hexDistance, type HexCoordinate } from '../board/index.js';
import { getPartyCharacter, type CharacterId } from '../characters/index.js';
import {
  checkSpecification,
  payForAction,
  resolveCheck,
  runSteps,
  worldClock,
  type CharacterCheck,
  type GameSession,
  type SessionRefusal,
  type SessionSuccess,
  type SessionTransition,
} from '../session/index.js';
import {
  calculateOutcomeProbabilities,
  type CheckOutcome,
  type CheckProbabilities,
  type SkillCheckSpecification,
} from '../skill-checks/index.js';
import { remainingRounds } from '../turns/index.js';
import { getEncounterDefinition } from './catalog.js';
import type {
  EncounterCheckDefinition,
  EncounterChoiceDefinition,
  EncounterCost,
  EncounterDefinition,
  EncounterOutcomeDefinition,
} from './definitions.js';
import { payAvailable, payCost } from './payments.js';
import { isOpen, isOver, type EncounterProgress } from './progress.js';
import { assertDistinct, invalid } from './reader.js';
import { isRequirementMet } from './requirements.js';
import { outcomesOfChoice } from './structure.js';
import type {
  EncounterContext,
  EncounterInstance,
  EncounterObstacle,
  EncounterParticipation,
  EncounterState,
  EncounterStatus,
} from './types.js';

export interface EncounterCheckView {
  /** Skill, attribute, difficulty and every modifier that applies. */
  readonly specification: SkillCheckSpecification;
  /** Of the kinds of outcome that exist. What each one means is not part of it. */
  readonly probabilities: CheckProbabilities;
}

export interface EncounterChoiceView {
  readonly choiceId: string;
  readonly title: string;
  readonly description: string;
  readonly isAvailable: boolean;
  /** Everything in the way, not only the first. */
  readonly obstacles: readonly EncounterObstacle[];
  readonly actionPoints: number;
  readonly cost: EncounterCost | null;
  /** Null when nothing is rolled. */
  readonly check: EncounterCheckView | null;
  readonly risks: readonly string[];
  /** Null for any number. */
  readonly attemptsLeft: number | null;
}

/** What an interface needs to show an encounter that was discovered. */
export interface EncounterView {
  readonly encounterId: string;
  readonly definitionId: string;
  readonly title: string;
  readonly description: string;
  readonly tags: readonly string[];
  readonly coordinate: HexCoordinate | null;
  readonly status: EncounterStatus;
  /** Rounds of the world until it expires, or null. */
  readonly remainingRounds: number | null;
  readonly situation: string;
  /** None while a combat is pending and after the end. */
  readonly choices: readonly EncounterChoiceView[];
}

/**
 * An encounter with its choices, as these characters could make them now. Changes nothing and rolls
 * nothing. Undefined for unknown and undiscovered encounters, so that nobody learns of them.
 *
 * @throws RangeError when a character does not exist or is listed twice.
 */
export function inspectEncounter(
  state: EncounterState,
  session: GameSession,
  { encounterId, ...participation }: { readonly encounterId: string } & EncounterParticipation,
  context: EncounterContext,
): EncounterView | undefined {
  const instance = findKnownEncounter(state, encounterId);
  if (!instance) return undefined;
  const { characterId, performerId } = participation;
  for (const id of [...participation.participantIds, characterId, performerId]) {
    if (!isInParty(session, id)) throw new RangeError(`Unknown character "${id}"`);
  }
  const definition = getEncounterDefinition(context.catalog, instance.definitionId);
  const { id: definitionId, title, description, tags } = definition;
  const stage = currentStage(definition, instance);
  const playerId = session.ownership.owners[characterId] ?? '';
  return {
    encounterId,
    definitionId,
    title,
    description,
    tags,
    coordinate: instance.coordinate,
    status: instance.status,
    remainingRounds: instance.deadline && remainingRounds(instance.deadline, worldClock(session)),
    situation: stage.description,
    choices: !isOpen(instance)
      ? []
      : stage.choices.map((choice): EncounterChoiceView => {
          const attempt = { state, session, context, instance, choice, participation, playerId };
          const { obstacles } = tryChoice(attempt);
          const { resolution } = choice;
          return {
            choiceId: choice.id,
            title: choice.title,
            description: choice.description,
            isAvailable: obstacles.length === 0,
            obstacles,
            actionPoints: choice.actionPoints,
            cost: choice.cost,
            check: resolution.kind === 'check' ? viewCheck(attempt, resolution.check) : null,
            risks: choice.risks,
            attemptsLeft: attemptsLeft(instance, choice),
          };
        }),
  };
}

/** Internal. */
export const findKnownEncounter = (
  { encounters }: EncounterState,
  id: string,
): EncounterInstance | undefined =>
  encounters.find(({ encounterId, status }) => encounterId === id && status !== 'undiscovered');

/** Internal. */
export const currentStage = (definition: EncounterDefinition, { stageId }: EncounterInstance) =>
  definition.stages.find(({ id }) => id === stageId) ?? invalid(`unknown stage "${stageId}"`);

/** Internal. */
export interface ChoiceAttempt {
  readonly state: EncounterState;
  readonly session: GameSession;
  readonly context: EncounterContext;
  readonly instance: EncounterInstance;
  readonly choice: EncounterChoiceDefinition;
  readonly participation: EncounterParticipation;
  readonly playerId: string;
}

/**
 * Internal. Everything that can be in the way of a choice, and the session after paying for it. Both
 * previews and commands ask this, so they always agree. It rolls nothing.
 *
 * @throws RangeError when a participant is listed twice.
 */
export function tryChoice(attempt: ChoiceAttempt): {
  readonly obstacles: readonly EncounterObstacle[];
  readonly paid: SessionSuccess;
} {
  const { session, context, instance, choice, participation, playerId } = attempt;
  const { characterId, performerId, recipientId, participantIds } = participation;
  assertDistinct('participants', participantIds);
  const unpaid: SessionSuccess = { ok: true, session, events: [] };
  const everyone = [characterId, performerId, recipientId, ...participantIds];
  if (everyone.some((id) => !isInParty(session, id))) {
    const refusal: SessionRefusal = { ok: false, reason: 'unknown-character' };
    return { obstacles: [{ kind: 'session', refusal }], paid: unpaid };
  }

  const obstacles: EncounterObstacle[] = [];
  const check = (transition: SessionTransition): SessionSuccess => {
    if (transition.ok) return transition;
    obstacles.push({ kind: 'session', refusal: transition });
    return unpaid;
  };
  const action = { playerId, characterId };
  // Whose turn it is comes before anything about the encounter.
  check(payForAction(session, action));
  const hasTurn = obstacles.length === 0;

  const definition = getEncounterDefinition(context.catalog, instance.definitionId);
  if (!isOpen(instance)) obstacles.push({ kind: 'not-open' });
  else if (isOver(instance.deadline, session)) obstacles.push({ kind: 'expired' });
  if (attemptsLeft(instance, choice) === 0) obstacles.push({ kind: 'no-attempts-left' });
  obstacles.push(...participationObstacles(attempt, definition));
  const subject = { ...attempt, characterId, performerId };
  for (const requirement of [...definition.availability, ...choice.requirements]) {
    if (!isRequirementMet(requirement, subject)) {
      obstacles.push({ kind: 'requirement', requirement });
    }
  }
  if (!hasTurn) return { obstacles, paid: unpaid };

  const { actionPoints, cost } = choice;
  const charged = check(payForAction(session, { ...action, cost: { action: actionPoints } }));
  const costPaid = check(
    cost ? payCost(charged.session, characterId, cost) : { ...charged, events: [] },
  );
  // What an outcome requires must be there whatever the roll: afterwards nothing can be refused.
  for (const outcome of outcomesOfChoice(choice)) {
    const covered = payOutcome(costPaid.session, characterId, outcome);
    if (covered.ok) continue;
    check(covered);
    break;
  }
  return {
    obstacles,
    paid: { ...costPaid, events: [...charged.events, ...costPaid.events] },
  };
}

/** Internal. Rolls if the choice needs it, and applies the outcome. */
export function makeChoice(
  progress: EncounterProgress,
  { session, context, instance, choice, participation }: Omit<ChoiceAttempt, 'state' | 'playerId'>,
): void {
  const { characterId, performerId, recipientId, participantIds } = participation;
  const { encounterId, definitionId } = instance;
  const { resolution, id: choiceId } = choice;
  const roles = { characterId, performerId, recipientId, participantIds };
  let checkOutcome: CheckOutcome | null = null;
  let outcome: EncounterOutcomeDefinition | undefined;
  if (resolution.kind === 'automatic') {
    outcome = resolution.outcome;
  } else {
    const check = characterCheck(session, instance, choice.id, resolution.check, performerId);
    const resolved = resolveCheck(session, check, context.rules);
    progress.keep(resolved);
    checkOutcome = resolved.result.outcome;
    outcome = resolution.outcomes[checkOutcome];
  }
  // The catalog has one for each that the policy supports.
  if (!outcome) return invalid(`choice "${choiceId}" has no ${String(checkOutcome)}`);
  const choices = [
    ...instance.choices,
    { ...roles, choiceId, repetition: instance.endings.length, outcomeId: outcome.id },
  ];
  progress.changeEncounter(encounterId, { choices });
  progress.record({
    type: 'encounter-choice-made',
    encounterId,
    definitionId,
    ...roles,
    choiceId,
    checkOutcome,
  });
  progress.settle(encounterId, outcome, participation);
}

function participationObstacles(
  { session, context, instance, participation }: ChoiceAttempt,
  { location, participants }: EncounterDefinition,
): readonly EncounterObstacle[] {
  const { characterId, performerId, recipientId, participantIds } = participation;
  const { world } = context;
  const obstacles: EncounterObstacle[] = [];
  const at = positionOf(session, characterId);

  if (location.kind === 'tile') {
    const { coordinate } = instance;
    if (!coordinate || hexDistance(at, coordinate) > location.radius) {
      obstacles.push({ kind: 'too-far' });
    }
  }
  const { minimum, maximum, maximumDistance } = participants;
  if (participantIds.length < minimum || participantIds.length > maximum) {
    obstacles.push({ kind: 'participant-count' });
  }
  if (![characterId, performerId, recipientId].every((id) => participantIds.includes(id))) {
    obstacles.push({ kind: 'not-participating' });
  }
  for (const id of participantIds) {
    if (id !== characterId && !world.authorizedCharacterIds.includes(id)) {
      obstacles.push({ kind: 'not-authorized', characterId: id });
    }
    const effects = world.effectsOn?.({ kind: 'character', characterId: id });
    const mustAct = id === characterId || id === performerId;
    if (effects && (effects.condition !== 'able' || (mustAct && !effects.canAct))) {
      obstacles.push({ kind: 'cannot-act', characterId: id });
    }
    if (maximumDistance !== null && hexDistance(at, positionOf(session, id)) > maximumDistance) {
      obstacles.push({ kind: 'participant-too-far', characterId: id });
    }
  }
  return obstacles;
}

/** What an outcome will take, in its order. */
const payOutcome = (
  session: GameSession,
  characterId: CharacterId,
  { consequences }: EncounterOutcomeDefinition,
): SessionTransition =>
  runSteps(
    session,
    ...consequences.flatMap((each) =>
      each.kind === 'pay'
        ? [
            (current: GameSession) =>
              (each.policy === 'required' ? payCost : payAvailable)(
                current,
                characterId,
                each.cost,
              ),
          ]
        : [],
    ),
  );

function attemptsLeft(
  { choices, endings }: EncounterInstance,
  { id, maximumAttempts }: EncounterChoiceDefinition,
): number | null {
  if (maximumAttempts === null) return null;
  const made = choices.filter(
    ({ choiceId, repetition }) => choiceId === id && repetition === endings.length,
  );
  return Math.max(0, maximumAttempts - made.length);
}

function viewCheck(
  { session, context, instance, choice, participation }: ChoiceAttempt,
  definition: EncounterCheckDefinition,
): EncounterCheckView {
  const { performerId } = participation;
  const check = characterCheck(session, instance, choice.id, definition, performerId);
  const specification = checkSpecification(session, check, context.rules);
  return { specification, probabilities: calculateOutcomeProbabilities(specification) };
}

/** Modifiers of the character are found by the session. Only those of the situation are added. */
function characterCheck(
  session: GameSession,
  { encounterId }: EncounterInstance,
  choiceId: string,
  { skillId, attributeId, difficulty, policy, situation }: EncounterCheckDefinition,
  characterId: CharacterId,
): CharacterCheck {
  const { professionId } = getPartyCharacter(session.party, characterId);
  return {
    checkId: `${encounterId}:${choiceId}`,
    characterId,
    skillId,
    ...(attributeId && { attributeId }),
    difficulty,
    policy,
    situation: situation.flatMap(({ modifier, professionIds }) =>
      professionIds === null || professionIds.includes(professionId) ? [modifier] : [],
    ),
  };
}

const isInParty = ({ party }: GameSession, characterId: CharacterId) =>
  party.characters.some(({ id }) => id === characterId);

const positionOf = ({ positions }: GameSession, characterId: CharacterId): HexCoordinate =>
  positions[characterId] ?? invalid(`"${characterId}" has no position`);
