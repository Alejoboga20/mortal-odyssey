import { hexDistance } from '../board/index.js';
import type { CharacterId } from '../characters/index.js';
import {
  payForAction,
  payItemCost,
  resolveCheck,
  runCommand,
  type GameSession,
  type SessionEvent,
  type SessionRefusal,
  type SessionRules,
} from '../session/index.js';
import type { CheckOutcome } from '../skill-checks/index.js';
import type { DivineCatalog } from './catalog.js';
import { divineTiles, requestConsequences } from './consequences.js';
import type {
  DeityDefinition,
  DeityId,
  DivineAct,
  DivineOutcome,
  DivinePlaceKind,
  InterventionDefinition,
} from './definitions.js';
import {
  addFavor,
  hasOpportunity,
  patronOf,
  recordUse,
  refuseDivine,
  remainingUses,
  takeCause,
} from './state.js';
import type {
  DivineCommand,
  DivineContext,
  DivineEvent,
  DivinePlace,
  DivineRefusal,
  DivineState,
  DivineTransition,
  SimpleDivineRefusal,
} from './types.js';
import { activeWraths, endWrathParts, remainingParts } from './wrath.js';

/**
 * Carries out a command completely, or refuses it and changes nothing: no favor, no payment and no
 * random numbers. The requests of the result still have to be carried out, by whoever owns them.
 *
 * Checks happen in this order: the player, the revision, the turn and its points, what the gods
 * demand, the cost. Only then a check is rolled, and after it nothing is refused.
 *
 * @throws RangeError when the command is malformed. Nothing changes then either.
 */
export const executeDivineCommand = (
  state: DivineState,
  session: GameSession,
  command: DivineCommand,
  context: DivineContext,
): DivineTransition =>
  runCommand<DivineTransition>(session, context.authority, (current) => {
    switch (command.type) {
      case 'choose-patron':
        return choosePatron(state, current, command, context);
      case 'make-offering':
        return makeOffering(state, current, command, context);
      case 'request-intervention':
        return requestIntervention(state, current, command, context);
      case 'appease-wrath':
        return appeaseWrath(state, current, command, context);
      default:
        // The types rule this out, but a command can come from JSON.
        throw new RangeError(`Unknown divine command ${JSON.stringify(command satisfies never)}`);
    }
  });

type CommandOf<Type extends DivineCommand['type']> = Extract<
  DivineCommand,
  { readonly type: Type }
>;

function choosePatron(
  state: DivineState,
  session: GameSession,
  { characterId, deityId }: CommandOf<'choose-patron'>,
  { authority: { playerId }, catalog, places }: DivineContext,
): DivineTransition {
  const { patronage: rules } = catalog.rules;
  const paid = payForAction(session, {
    playerId,
    characterId,
    cost: { action: rules.actionCost },
  });
  if (!paid.ok) return paid;
  const deity = catalog.deities.get(deityId);
  if (!deity) return refuseDivine('unknown-deity');
  const previous = patronOf(state, characterId);
  if (previous?.deityId === deityId) return refuseDivine('already-patron');
  if (!hasOpportunity(state, characterId, deity.patronOpportunityId)) {
    return refuseDivine('opportunity-locked');
  }
  if (!isAtPlace(state, deityId, rules.places, places)) return refuseDivine('not-at-divine-place');

  const favor = previous ? rules.favorAfterChange : rules.initialFavor;
  return {
    ...paid,
    state: { ...state, patrons: { ...state.patrons, [characterId]: { deityId, favor } } },
    events: [
      ...paid.events,
      { type: 'patron-changed', characterId, from: previous?.deityId ?? null, to: deityId, favor },
    ],
    requests: [],
  };
}

function makeOffering(
  state: DivineState,
  session: GameSession,
  { characterId, offeringId }: CommandOf<'make-offering'>,
  context: DivineContext,
): DivineTransition {
  const { catalog, rules } = context;
  const found = catalog.offerings.get(offeringId);
  const paid = payForAction(session, {
    playerId: context.authority.playerId,
    characterId,
    cost: { action: found?.definition.actionCost ?? 0 },
  });
  if (!paid.ok) return paid;
  if (!found) return refuseDivine('unknown-offering');
  const { deity, definition } = found;

  const patronage = patronOf(state, characterId);
  if (patronage?.deityId !== deity.id) return refuseDivine('not-patron');
  const refusal = actRefusal(state, characterId, deity, definition, context.places);
  if (refusal) return refusal;
  const use = { characterId, kind: 'offering', definitionId: offeringId } as const;
  if (remainingUses(state, session, use, definition.limit) === 0) {
    return refuseDivine('divine-limit-reached');
  }
  if (patronage.favor >= catalog.rules.favor.maximum) return refuseDivine('favor-at-maximum');

  const cause = takeCause(state, 'offering');
  const attempt = payAndTry(
    paid.session,
    characterId,
    definition,
    definition.favor,
    cause.id,
    rules,
  );
  if (!attempt.ok) return attempt;
  const { outcome, result: amount = 0 } = attempt;
  const favor = addFavor(
    recordUse(cause.state, session, use, definition.limit),
    catalog,
    characterId,
    amount,
    `offering:${offeringId}`,
  );
  return {
    ok: true,
    session: attempt.session,
    state: favor.state,
    events: [
      ...paid.events,
      ...attempt.events,
      { type: 'offering-made', characterId, offeringId, outcome },
      ...favor.events,
    ],
    requests: [],
  };
}

function requestIntervention(
  state: DivineState,
  session: GameSession,
  { characterId, interventionId, targetCharacterId }: CommandOf<'request-intervention'>,
  { authority: { playerId }, catalog, places }: DivineContext,
): DivineTransition {
  const found = catalog.interventions.get(interventionId);
  const paid = payForAction(session, {
    playerId,
    characterId,
    cost: { action: found?.definition.actionCost ?? 0 },
  });
  if (!paid.ok) return paid;
  const refusal = interventionRefusal(state, session, catalog, {
    characterId,
    interventionId,
    places,
  });
  if (refusal) return refusal;
  if (!found) return refuseDivine('unknown-intervention');
  const { definition } = found;
  const targets = targetsOf(session, characterId, definition, targetCharacterId);
  if (!targets.ok) return targets;

  const bought = payItemCost(paid.session, {
    characterId,
    source: 'inventory',
    cost: definition.cost,
  });
  if (!bought.ok) return bought;

  const cause = takeCause(state, 'intervention');
  const spent = addFavor(
    recordUse(
      cause.state,
      session,
      { characterId, kind: 'intervention', definitionId: interventionId },
      definition.limit,
    ),
    catalog,
    characterId,
    -definition.favorCost,
    `intervention:${interventionId}`,
  );
  const { requests, random } = requestConsequences(session, state.random, {
    consequences: definition.consequences,
    causeId: cause.id,
    characterIds: targets.characterIds,
    origin: positionOf(session, characterId),
  });
  const granted: DivineEvent = {
    type: 'intervention-granted',
    characterId,
    interventionId,
    cause: { system: 'divine', id: cause.id },
    targetCharacterIds: targets.characterIds,
  };
  return {
    ok: true,
    session: bought.session,
    state: { ...spent.state, random },
    events: [...paid.events, ...bought.events, ...spent.events, granted],
    requests,
  };
}

function appeaseWrath(
  state: DivineState,
  session: GameSession,
  { characterId, appeasementId, wrathId }: CommandOf<'appease-wrath'>,
  context: DivineContext,
): DivineTransition {
  const { catalog, rules } = context;
  const found = catalog.appeasements.get(appeasementId);
  const definition = found?.definition.kind === 'offering' ? found.definition : null;
  const paid = payForAction(session, {
    playerId: context.authority.playerId,
    characterId,
    cost: { action: definition?.actionCost ?? 0 },
  });
  if (!paid.ok) return paid;
  // Those of milestones happen by themselves.
  if (!found || !definition) return refuseDivine('unknown-appeasement');
  const wrath = activeWraths(state, session).find(({ id }) => id === wrathId);
  if (!wrath) return refuseDivine('unknown-wrath');
  if (wrath.deityId !== found.deity.id) return refuseDivine('wrong-appeasement');
  const refusal = actRefusal(state, characterId, found.deity, definition, context.places);
  if (refusal) return refusal;
  const possible = definition.ends.check
    ? Object.values(definition.ends.results).flat()
    : definition.ends.result;
  if (!remainingParts(catalog, wrath).some((part) => possible.includes(part))) {
    return refuseDivine('nothing-to-appease');
  }

  const cause = takeCause(state, 'appeasement');
  const attempt = payAndTry(
    paid.session,
    characterId,
    definition,
    definition.ends,
    cause.id,
    rules,
  );
  if (!attempt.ok) return attempt;
  const { outcome, result: parts = [] } = attempt;
  const ended = endWrathParts(cause.state, attempt.session, catalog, wrath, parts, {
    system: 'divine',
    id: cause.id,
  });
  return {
    ...ended,
    events: [
      ...paid.events,
      ...attempt.events,
      { type: 'appeasement-attempted', characterId, appeasementId, wrathId, outcome },
      ...ended.events,
    ],
  };
}

/**
 * Why a character cannot ask for an intervention now, or null. The command checks the same, and in
 * addition the target, the turn, the action points and the items.
 */
export function interventionRefusal(
  state: DivineState,
  session: GameSession,
  catalog: DivineCatalog,
  {
    characterId,
    interventionId,
    places,
  }: {
    readonly characterId: CharacterId;
    readonly interventionId: string;
    readonly places: readonly DivinePlace[];
  },
): SimpleDivineRefusal | null {
  const found = catalog.interventions.get(interventionId);
  if (!found) return refuseDivine('unknown-intervention');
  const { deity, definition } = found;
  const patronage = patronOf(state, characterId);
  if (patronage?.deityId !== deity.id) return refuseDivine('not-patron');
  const refusal = actRefusal(state, characterId, deity, definition, places);
  if (refusal) return refusal;
  const use = { characterId, kind: 'intervention', definitionId: interventionId } as const;
  if (definition.limit && remainingUses(state, session, use, definition.limit) === 0) {
    return refuseDivine('divine-limit-reached');
  }
  if (patronage.favor - definition.favorCost < catalog.rules.favor.minimum) {
    return refuseDivine('insufficient-favor');
  }
  const origin = positionOf(session, characterId);
  const isPossible = definition.consequences.every(
    (consequence) =>
      consequence.kind !== 'traversal' ||
      divineTiles(session, consequence.area, consequence.effect, origin).length > 0,
  );
  return isPossible ? null : refuseDivine('no-suitable-tile');
}

/** What every act for a god demands, besides its price. */
function actRefusal(
  state: DivineState,
  characterId: CharacterId,
  deity: DeityDefinition,
  { opportunityId, places: allowed }: DivineAct,
  places: readonly DivinePlace[],
): SimpleDivineRefusal | null {
  if (!hasOpportunity(state, characterId, opportunityId)) return refuseDivine('opportunity-locked');
  return isAtPlace(state, deity.id, allowed, places) ? null : refuseDivine('not-at-divine-place');
}

const isAtPlace = (
  { temple }: DivineState,
  deityId: DeityId,
  allowed: readonly DivinePlaceKind[],
  places: readonly DivinePlace[],
): boolean =>
  allowed.length === 0 ||
  places.some(
    (place) =>
      place.deityId === deityId &&
      allowed.includes(place.kind) &&
      (place.kind !== 'temple' || temple?.deityId === deityId),
  );

type Targets =
  | { readonly ok: true; readonly characterIds: readonly CharacterId[] }
  | SimpleDivineRefusal
  | SessionRefusal;

function targetsOf(
  session: GameSession,
  characterId: CharacterId,
  { target }: InterventionDefinition,
  chosen: CharacterId | undefined,
): Targets {
  if (target.kind !== 'character') {
    if (chosen !== undefined) return refuseDivine('invalid-target');
    const characterIds =
      target.kind === 'self' ? [characterId] : session.party.characters.map(({ id }) => id);
    return { ok: true, characterIds };
  }
  if (chosen === undefined) return refuseDivine('invalid-target');
  if (!Object.hasOwn(session.positions, chosen)) return { ok: false, reason: 'unknown-character' };
  const distance = hexDistance(positionOf(session, characterId), positionOf(session, chosen));
  return target.maximumDistance === null || distance <= target.maximumDistance
    ? { ok: true, characterIds: [chosen] }
    : refuseDivine('target-too-far');
}

type Attempt<Result> =
  | {
      readonly ok: true;
      readonly session: GameSession;
      readonly events: readonly SessionEvent[];
      readonly outcome: CheckOutcome | null;
      readonly result: Result | undefined;
    }
  | DivineRefusal;

/** Pays, and then rolls if there is a check. Nothing may be refused after it. */
function payAndTry<Result>(
  session: GameSession,
  characterId: CharacterId,
  { cost }: DivineAct,
  outcome: DivineOutcome<Result>,
  causeId: string,
  rules: SessionRules,
): Attempt<Result> {
  const paid = payItemCost(session, { characterId, source: 'inventory', cost });
  if (!paid.ok) return paid;
  if (!outcome.check) return { ...paid, outcome: null, result: outcome.result };
  const { check, results } = outcome;
  const rolled = resolveCheck(
    paid.session,
    { ...check, checkId: `divine:${causeId}`, characterId },
    rules,
  );
  return {
    ok: true,
    session: rolled.session,
    events: [...paid.events, ...rolled.events],
    outcome: rolled.result.outcome,
    result: results[rolled.result.outcome],
  };
}

function positionOf({ positions }: GameSession, characterId: CharacterId) {
  const position = Object.hasOwn(positions, characterId) ? positions[characterId] : undefined;
  if (!position) throw new RangeError(`Unknown character "${characterId}"`);
  return position;
}
