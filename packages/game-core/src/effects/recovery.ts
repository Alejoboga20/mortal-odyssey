import { getPartyCharacter, type CharacterId } from '../characters/index.js';
import type { ApplyEffectRequest, ChangeHealthRequest } from '../integration/index.js';
import {
  payForAction,
  payItemCost,
  resolveCheck,
  runCommand,
  worldClock,
  type CommandAuthority,
  type GameSession,
  type SessionEvent,
  type SessionRules,
  type SystemTransition,
} from '../session/index.js';
import type { CheckOutcome } from '../skill-checks/index.js';
import { remainingRounds, startDuration } from '../turns/index.js';
import type {
  EffectTreatment,
  RecoveryCheck,
  RecoveryPatient,
  RecoveryProcedure,
  RecoveryResult,
} from './definitions.js';
import { addEffect, effectUnits, endEffects, expireEffects, isOn } from './instances.js';
import { effectsOn } from './projection.js';
import { restoreCondition } from './reactions.js';
import { effectDefinition, type EffectsRules } from './rules.js';
import {
  chain,
  characterState,
  own,
  succeedWith,
  updateCharacter,
  type Change,
  type EffectInstance,
  type EffectsEvent,
  type EffectsOwnRefusalReason,
  type EffectsRefusal,
  type EffectsState,
  type EffectsSuccess,
} from './state.js';

/** An intention. Plain data. */
export interface RecoveryCommand {
  /** Stable, chosen by the caller, and different for every attempt. Up to 90 characters. */
  readonly recoveryId: string;
  readonly procedureId: string;
  /** The patient, when a facility does it. */
  readonly performerId: CharacterId;
  readonly patientId: CharacterId;
  /** Which effect to treat, for procedures that treat one. */
  readonly effectId?: string;
}

/** What the caller has checked about places, because buildings and ranges belong to others. */
export interface RecoveryAccess {
  /** Whether the performer reaches the patient, and the facility if there is one. */
  readonly inReach: boolean;
  /** The facilities that can be used there now. */
  readonly facilities: readonly string[];
}

export type RecoveryTransition = SystemTransition<EffectsState, EffectsEvent, EffectsRefusal>;

/** Leaves room for the numbers of effects that the recovery applies. */
const RECOVERY_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,89}$/;

/**
 * A player's command while exploring: checks who issued it, charges the action points of the
 * performer and performs the recovery, or does nothing.
 *
 * @throws RangeError as `performRecovery` does.
 */
export function executeRecovery(
  state: EffectsState,
  session: GameSession,
  command: RecoveryCommand,
  authority: CommandAuthority,
  access: RecoveryAccess,
  rules: EffectsRules,
  sessionRules: SessionRules,
): RecoveryTransition {
  const { actionPoints } = procedureOf(rules, command);
  return runCommand(session, authority, (current): RecoveryTransition => {
    const paid = payForAction(current, {
      playerId: authority.playerId,
      characterId: command.performerId,
      cost: { action: actionPoints },
    });
    if (!paid.ok) return paid;
    const result = performRecovery(state, paid.session, command, access, rules, sessionRules);
    return result.ok ? { ...result, events: [...paid.events, ...result.events] } : result;
  });
}

/**
 * Performs a recovery, without asking whose turn it is and without action points. For combat, which
 * checks and charges those itself, and for what happens to someone who cannot act.
 *
 * Health is requested, not changed. Everything is checked before rolling.
 *
 * @throws RangeError when the procedure does not exist or the identifier is invalid.
 */
export function performRecovery(
  state: EffectsState,
  session: GameSession,
  command: RecoveryCommand,
  access: RecoveryAccess,
  rules: EffectsRules,
  sessionRules: SessionRules,
): RecoveryTransition {
  const procedure = procedureOf(rules, command);
  const refusal = findRefusal(state, session, command, access, procedure, rules);
  if (refusal) return refusal;

  const { recoveryId, procedureId, performerId, patientId } = command;
  const { cost, check } = procedure;
  let next = session;
  const events: SessionEvent[] = [];
  if (cost) {
    const { source, ...price } = cost;
    const paid = payItemCost(next, { characterId: performerId, source, cost: price });
    if (!paid.ok) return paid;
    next = paid.session;
    events.push(...paid.events);
  }
  let outcome: CheckOutcome | null = null;
  if (check) {
    const checked = resolveCheck(next, characterCheck(session, command, check), sessionRules);
    next = checked.session;
    events.push(...checked.events);
    outcome = checked.result.outcome;
  }

  const result = procedure.results[outcome ?? 'success'] ?? {};
  const change = chain(
    state,
    (current) => ({
      state: startWaiting(current, next, patientId, procedure),
      events: [
        { type: 'recovery-performed', recoveryId, procedureId, performerId, patientId, outcome },
      ],
    }),
    (current) => treat(current, command, result, rules),
    (current) => changeCondition(current, patientId, result),
    (current) =>
      addFatigue(current, patientId, result.fatigue ?? 0, `effects:${recoveryId}`, rules),
    ...(result.applies ?? []).map(({ definitionId, rounds }, index) => (current: EffectsState) => {
      const request: ApplyEffectRequest = {
        type: 'apply-effect',
        effectId: `${recoveryId}:${index}`,
        definitionId,
        subject: { kind: 'character', characterId: patientId },
        cause: { system: 'effects', id: recoveryId },
        duration: rounds === null ? null : { clock: 'world', rounds },
      };
      return addEffect(current, next, request, rules);
    }),
  );
  const requests: ChangeHealthRequest[] = result.health
    ? [
        {
          type: 'change-health',
          subject: { kind: 'character', characterId: patientId },
          amount: result.health,
          cause: { system: 'effects', id: recoveryId },
        },
      ]
    : [];
  return { ...succeedWith(next, change, requests), events: [...events, ...change.events] };
}

/**
 * Adds to the fatigue of a character, or subtracts, between 0 and the maximum. When something tires
 * is up to the caller, who must call it once for each occasion.
 *
 * @param change.reason For the event. Nothing reads it.
 * @throws RangeError when the character does not exist or the amount is not an integer.
 */
export function changeFatigue(
  state: EffectsState,
  session: GameSession,
  change: { readonly characterId: CharacterId; readonly amount: number; readonly reason: string },
  rules: EffectsRules,
): EffectsSuccess {
  const { characterId, amount, reason } = change;
  getPartyCharacter(session.party, characterId);
  if (!Number.isSafeInteger(amount)) throw new RangeError(`Invalid fatigue ${String(amount)}`);
  return succeedWith(session, addFatigue(state, characterId, amount, reason, rules));
}

function procedureOf(rules: EffectsRules, command: RecoveryCommand): RecoveryProcedure {
  if (!RECOVERY_ID.test(command.recoveryId)) {
    throw new RangeError(`Invalid recovery identifier "${command.recoveryId}"`);
  }
  const procedure = rules.procedures.get(command.procedureId);
  if (!procedure) throw new RangeError(`Unknown procedure "${command.procedureId}"`);
  return procedure;
}

/** Everything that can be refused, except the price. */
function findRefusal(
  state: EffectsState,
  session: GameSession,
  { performerId, patientId, effectId }: RecoveryCommand,
  access: RecoveryAccess,
  procedure: RecoveryProcedure,
  rules: EffectsRules,
): EffectsRefusal | null {
  const refuse = (reason: EffectsOwnRefusalReason | 'unknown-character'): EffectsRefusal => ({
    ok: false,
    reason,
  });
  const { characters } = session.party;
  const performer = characters.find(({ id }) => id === performerId);
  if (!performer || !characters.some(({ id }) => id === patientId)) {
    return refuse('unknown-character');
  }
  if (!access.inReach) return refuse('not-in-reach');
  const { facilityId, professionIds, patients, results } = procedure;
  if (facilityId !== null && !access.facilities.includes(facilityId)) {
    return refuse('facility-not-available');
  }

  const isSelf = performerId === patientId;
  const mustBeSelf = procedure.performer === 'self' || procedure.performer === 'facility';
  if ((mustBeSelf && !isSelf) || (procedure.performer === 'other' && isSelf)) {
    return refuse('wrong-performer');
  }
  const { canAct } = effectsOn(state, { kind: 'character', characterId: performerId }, rules);
  if (procedure.performer !== 'facility' && !canAct) return refuse('performer-cannot-act');
  if (professionIds && !professionIds.includes(performer.professionId)) {
    return refuse('profession-not-eligible');
  }

  if (!patients.includes(patientOf(state, patientId))) return refuse('patient-not-eligible');
  const chosen = Object.values(results).filter(({ treats }) => treats?.scope === 'chosen');
  if (chosen.length > 0) {
    const effect = state.effects.find((each) => each.effectId === effectId);
    const isTreatable =
      effect !== undefined &&
      isOn(patientId)(effect) &&
      chosen.some(({ treats }) => treats && canAdvance(effect, treats, rules));
    if (!isTreatable) return refuse('effect-not-treatable');
  }
  const waiting = own(characterState(state, patientId).waiting, procedure.id);
  if (waiting && remainingRounds(waiting, worldClock(session)) > 0) {
    return refuse('recovery-too-soon');
  }
  return null;
}

function patientOf(state: EffectsState, characterId: CharacterId): RecoveryPatient {
  const { lost } = characterState(state, characterId);
  if (!lost) return 'able';
  return lost.stabilized ? 'stabilized' : lost.condition;
}

function characterCheck(
  { party }: GameSession,
  { recoveryId, performerId }: RecoveryCommand,
  { professionModifiers = {}, ...check }: RecoveryCheck,
) {
  const { professionId } = getPartyCharacter(party, performerId);
  const advantage = own(professionModifiers, professionId);
  const id = `profession.${professionId}`;
  return {
    ...check,
    checkId: recoveryId,
    characterId: performerId,
    situation:
      advantage === undefined
        ? []
        : [{ id, source: 'profession', label: id, value: advantage } as const],
  };
}

/** Forgets the waiting that is over, so that the state does not grow. */
function startWaiting(
  state: EffectsState,
  session: GameSession,
  patientId: CharacterId,
  { id, everyRounds }: RecoveryProcedure,
): EffectsState {
  if (everyRounds === null) return state;
  const clock = worldClock(session);
  const others = Object.entries(characterState(state, patientId).waiting).filter(
    ([, duration]) => remainingRounds(duration, clock) > 0,
  );
  return updateCharacter(state, patientId, {
    waiting: { ...Object.fromEntries(others), [id]: startDuration(clock, everyRounds) },
  });
}

type Treats = NonNullable<RecoveryResult['treats']>;

/** Whether a treatment brings an effect closer to its end. */
function canAdvance(
  { definitionId, treated }: EffectInstance,
  { categories, rest = 0, care = 0 }: Treats,
  rules: EffectsRules,
): boolean {
  const { category, treatment } = effectDefinition(rules, definitionId);
  if (!treatment || !categories.includes(category)) return false;
  return (rest > 0 && treated.rest < treatment.rest) || (care > 0 && treated.care < treatment.care);
}

function treat(
  state: EffectsState,
  { patientId, effectId }: RecoveryCommand,
  { treats }: RecoveryResult,
  rules: EffectsRules,
): Change {
  if (!treats) return { state, events: [] };
  const { rest = 0, care = 0, scope } = treats;
  // Applications that count as one effect are treated together.
  const units = effectUnits(state.effects.filter(isOn(patientId)), rules).filter(
    ({ instances }) => scope === 'all' || instances.some((each) => each.effectId === effectId),
  );
  const treated = new Map<EffectInstance, EffectTreatment>(
    units.flatMap(({ instances }) =>
      instances
        .filter((effect) => canAdvance(effect, treats, rules))
        .map((effect) => [
          effect,
          { rest: effect.treated.rest + rest, care: effect.treated.care + care },
        ]),
    ),
  );
  const advanced: EffectsState = {
    ...state,
    effects: state.effects.map((effect) => {
      const progress = treated.get(effect);
      return progress ? { ...effect, treated: progress } : effect;
    }),
  };
  const cured = advanced.effects.filter((effect) => {
    const { treatment } = effectDefinition(rules, effect.definitionId);
    const { treated: has } = effect;
    return treatment && has.rest >= treatment.rest && has.care >= treatment.care;
  });
  return chain(
    advanced,
    (current) => endEffects(current, cured, 'treated'),
    (current) => expireEffects(current, rules),
  );
}

function changeCondition(
  state: EffectsState,
  characterId: CharacterId,
  { condition }: RecoveryResult,
): Change {
  const { lost } = characterState(state, characterId);
  if (!condition || !lost) return { state, events: [] };
  if (condition === 'able') return restoreCondition(state, characterId);
  return {
    state: updateCharacter(state, characterId, {
      lost: { ...lost, stabilized: true, rescue: null },
    }),
    events: [{ type: 'character-stabilized', characterId }],
  };
}

function addFatigue(
  state: EffectsState,
  characterId: CharacterId,
  amount: number,
  reason: string,
  { fatigue: { maximum } }: EffectsRules,
): Change {
  const { fatigue: from } = characterState(state, characterId);
  const to = Math.min(maximum, Math.max(0, from + amount));
  if (to === from) return { state, events: [] };
  return {
    state: updateCharacter(state, characterId, { fatigue: to }),
    events: [{ type: 'fatigue-changed', characterId, from, to, reason }],
  };
}
