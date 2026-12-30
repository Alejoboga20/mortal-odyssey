import { getPartyCharacter } from '../characters/index.js';
import {
  isSameCause,
  type ApplyEffectRequest,
  type EffectSubject,
  type RemoveEffectsRequest,
} from '../integration/index.js';
import { worldClock, type GameSession } from '../session/index.js';
import { remainingRounds, startDuration, type RoundClock } from '../turns/index.js';
import type { EffectDefinition } from './definitions.js';
import { effectDefinition, type EffectsRules } from './rules.js';
import {
  chain,
  isSameSubject,
  progressOf,
  succeedWith,
  type Change,
  type EffectEndReason,
  type EffectIgnoredReason,
  type EffectInstance,
  type EffectsContext,
  type EffectsState,
  type EffectsSuccess,
} from './state.js';

/** What counts as one effect: one instance, or several of one kind on one subject. */
export interface EffectUnit {
  readonly definition: EffectDefinition;
  readonly instances: readonly [EffectInstance, ...EffectInstance[]];
  readonly stacks: number;
}

/**
 * Carries out a request for this system. Repeating a request changes nothing.
 *
 * @throws RangeError when it can never be carried out: an unknown definition or character, a subject
 * or duration that the definition does not allow, an identifier that was used for something else, or
 * a combat that is over or missing in the context.
 */
export function applyEffectsRequest(
  state: EffectsState,
  session: GameSession,
  request: ApplyEffectRequest | RemoveEffectsRequest,
  rules: EffectsRules,
  context: EffectsContext = {},
): EffectsSuccess {
  return succeedWith(
    session,
    request.type === 'apply-effect'
      ? addEffect(state, session, request, rules, context)
      : removeSelected(state, request, rules),
  );
}

/** Internal. */
export function addEffect(
  state: EffectsState,
  session: GameSession,
  request: ApplyEffectRequest,
  rules: EffectsRules,
  context: EffectsContext = {},
): Change {
  const { effectId, definitionId, subject, cause, duration } = request;
  const definition = effectDefinition(rules, definitionId);
  const ignore = (reason: EffectIgnoredReason, next = state): Change => ({
    state: next,
    events: [{ type: 'effect-ignored', effectId, definitionId, subject, reason }],
  });

  const known =
    state.pastRequests.find((past) => past.effectId === effectId) ??
    state.effects.filter((effect) => effect.effectId === effectId).map(requestOf)[0];
  if (known) {
    if (isSameRequest(known, request)) return ignore('already-applied');
    throw new RangeError(`Effect "${effectId}" was already used for something else`);
  }

  if (!definition.subjects.includes(subject.kind)) {
    throw new RangeError(`Effect "${definitionId}" is not for a subject of kind ${subject.kind}`);
  }
  if (!definition.durations.includes(duration?.clock ?? 'until-removed')) {
    throw new RangeError(`Effect "${definitionId}" cannot have this duration`);
  }
  if (subject.kind === 'character') getPartyCharacter(session.party, subject.characterId);
  const { combatId, clock } = clockFor(state, session, request, context);

  // Remembered, so that repeating the request later does not apply it after all.
  const remember = (): EffectsState => ({
    ...state,
    pastRequests: [...state.pastRequests, copyOf(request)],
  });
  if (context.isImmune?.(subject, definitionId)) return ignore('immune', remember());

  const { stacking } = definition;
  const present = state.effects.filter((effect) => isSameSubject(effect.subject, subject));
  if (stacking.kind === 'unique' && present.some((each) => each.definitionId === definitionId)) {
    return ignore('already-active', remember());
  }
  const rivals =
    stacking.kind === 'replace'
      ? present.flatMap((effect) => {
          const other = effectDefinition(rules, effect.definitionId).stacking;
          const isRival = other.kind === 'replace' && other.family === stacking.family;
          return isRival ? [{ effect, rank: other.rank }] : [];
        })
      : [];
  if (stacking.kind === 'replace' && rivals.some(({ rank }) => rank > stacking.rank)) {
    return ignore('outranked', remember());
  }

  const effect: EffectInstance = {
    effectId,
    sequence: state.nextSequence,
    definitionId,
    subject,
    cause,
    combatId,
    appliedAt: clock.elapsedRounds,
    duration: duration && startDuration(clock, duration.rounds),
    treated: { rest: 0, care: 0 },
  };
  return chain(
    state,
    (current) =>
      endEffects(
        current,
        rivals.map((rival) => rival.effect),
        'replaced',
      ),
    (current) => ({
      state: {
        ...current,
        effects: [...current.effects, effect],
        nextSequence: effect.sequence + 1,
      },
      events: [{ type: 'effect-applied', effect }],
    }),
  );
}

function removeSelected(
  state: EffectsState,
  { select, cause }: RemoveEffectsRequest,
  rules: EffectsRules,
): Change {
  const isSelected = (effect: EffectInstance): boolean => {
    switch (select.by) {
      case 'effect':
        return effect.effectId === select.effectId;
      case 'cause':
        return isSameCause(effect.cause, select.cause);
      case 'definition':
        return (
          effect.definitionId === select.definitionId &&
          isSameSubject(effect.subject, select.subject)
        );
    }
  };
  const isAllowed = (effect: EffectInstance) =>
    effectDefinition(rules, effect.definitionId).removal === 'anyone' ||
    effect.cause.system === cause.system;
  return chain(
    state,
    (current) =>
      endEffects(
        current,
        current.effects.filter((effect) => isSelected(effect) && isAllowed(effect)),
        'removed',
      ),
    // What remains of a refreshed effect can be over already.
    (current) => expireEffects(current, rules),
  );
}

/** Internal. Groups what counts together, in the order of the first application. */
export function effectUnits(
  effects: readonly EffectInstance[],
  rules: EffectsRules,
): readonly EffectUnit[] {
  const units: {
    definition: EffectDefinition;
    instances: [EffectInstance, ...EffectInstance[]];
  }[] = [];
  for (const effect of effects) {
    const definition = effectDefinition(rules, effect.definitionId);
    const { kind } = definition.stacking;
    const shared =
      kind === 'refresh' || kind === 'stacks'
        ? units.find(
            (unit) =>
              unit.definition === definition &&
              isSameSubject(unit.instances[0].subject, effect.subject),
          )
        : undefined;
    if (shared) shared.instances.push(effect);
    else units.push({ definition, instances: [effect] });
  }
  return units.map(({ definition, instances }) => ({
    definition,
    instances,
    stacks:
      definition.stacking.kind === 'stacks'
        ? Math.min(definition.stacking.maximum, instances.length)
        : 1,
  }));
}

/** Internal. Ends what is over on the clocks as far as they were processed. */
export function expireEffects(state: EffectsState, rules: EffectsRules): Change {
  const isOver = ({ combatId, appliedAt, duration }: EffectInstance): boolean => {
    if (!duration) return false;
    const { elapsedRounds } = progressOf(state, combatId);
    // An effect can be newer than the last event that was processed.
    const clock = { kind: duration.clock, elapsedRounds: Math.max(elapsedRounds, appliedAt) };
    return remainingRounds(duration, clock) === 0;
  };
  const over = effectUnits(state.effects, rules).filter(({ definition, instances }) => {
    const { stacking } = definition;
    const isLatest = 'refresh' in stacking && stacking.refresh === 'latest';
    return isLatest ? isOver(instances.at(-1) ?? instances[0]) : instances.every(isOver);
  });
  return endEffects(
    state,
    over.flatMap(({ instances }) => instances),
    'expired',
  );
}

/** Internal. Does nothing for an empty list. */
export function endEffects(
  state: EffectsState,
  ended: readonly EffectInstance[],
  reason: EffectEndReason,
): Change {
  if (ended.length === 0) return { state, events: [] };
  return {
    state: {
      ...state,
      effects: state.effects.filter((effect) => !ended.includes(effect)),
      pastRequests: [...state.pastRequests, ...ended.map(requestOf)],
    },
    events: ended.map((effect) => ({ type: 'effect-ended', effect, reason })),
  };
}

/** Internal. @throws RangeError when the context names no combat. */
export function combatOf(context: EffectsContext): string {
  if (!context.combat) throw new RangeError('The combat clock needs the combat in the context');
  return context.combat.combatId;
}

/** Without a duration, an effect follows the combat of an enemy, or the world of a character. */
function clockFor(
  state: EffectsState,
  session: GameSession,
  { subject, duration }: ApplyEffectRequest,
  context: EffectsContext,
): { readonly combatId: string | null; readonly clock: RoundClock } {
  const combatOfSubject = subject.kind === 'enemy' ? subject.combatId : null;
  const kind = duration?.clock ?? (combatOfSubject === null ? 'world' : 'combat');
  const combatId = kind === 'world' ? null : combatOf(context);
  for (const id of [combatOfSubject, combatId]) {
    if (id !== null && state.endedCombatIds.includes(id)) {
      throw new RangeError(`Combat "${id}" is over`);
    }
  }
  if (combatId === null || !context.combat) return { combatId: null, clock: worldClock(session) };
  if (combatOfSubject !== null && combatOfSubject !== combatId) {
    throw new RangeError(`The enemy is not in combat "${combatId}"`);
  }
  return { combatId, clock: context.combat.clock };
}

/** Internal. What was asked for. */
export const requestOf = (effect: EffectInstance): ApplyEffectRequest =>
  copyOf({
    ...effect,
    duration: effect.duration && { clock: effect.duration.clock, rounds: effect.duration.rounds },
  });

const copyOf = ({
  effectId,
  definitionId,
  subject,
  cause,
  duration,
}: Omit<ApplyEffectRequest, 'type'>): ApplyEffectRequest => ({
  type: 'apply-effect',
  effectId,
  definitionId,
  subject,
  cause,
  duration,
});

const isSameRequest = (a: ApplyEffectRequest, b: ApplyEffectRequest): boolean =>
  a.definitionId === b.definitionId &&
  isSameSubject(a.subject, b.subject) &&
  isSameCause(a.cause, b.cause) &&
  a.duration?.clock === b.duration?.clock &&
  a.duration?.rounds === b.duration?.rounds;

/** Internal. */
export const isOn = (characterId: string) => {
  const subject: EffectSubject = { kind: 'character', characterId };
  return (effect: EffectInstance): boolean => isSameSubject(effect.subject, subject);
};
