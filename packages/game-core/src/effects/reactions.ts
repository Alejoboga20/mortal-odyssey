import type { CharacterId } from '../characters/index.js';
import type {
  ChangeHealthRequest,
  CharacterCondition,
  IntegrationEvent,
} from '../integration/index.js';
import { worldClock, type GameSession, type SessionEvent } from '../session/index.js';
import { remainingRounds, startDuration, type TurnParticipantId } from '../turns/index.js';
import type { EffectTick, LostCondition } from './definitions.js';
import { combatOf, effectUnits, endEffects, expireEffects } from './instances.js';
import type { EffectsRules } from './rules.js';
import {
  chain,
  characterState,
  own,
  progressOf,
  succeedWith,
  updateCharacter,
  withProgress,
  type Change,
  type EffectInstance,
  type EffectsContext,
  type EffectsState,
  type EffectsSuccess,
} from './state.js';

/**
 * Follows what happened elsewhere: time, turns, health and the end of a combat. Every other event
 * changes nothing, so a coordinator can pass on all of them, in order. The same event twice counts
 * once.
 *
 * @throws RangeError when an event of a combat comes without that combat in the context.
 */
export function reactToEffectsEvent(
  state: EffectsState,
  session: GameSession,
  event: SessionEvent | IntegrationEvent,
  rules: EffectsRules,
  context: EffectsContext = {},
): EffectsSuccess {
  const unchanged = succeedWith(session, { state, events: [] });
  switch (event.type) {
    case 'clock-advanced': {
      const combatId = event.clock === 'world' ? null : combatOf(context);
      if (isOver(state, combatId)) return unchanged;
      return advanceTo(state, session, combatId, event.to, rules);
    }
    case 'turn-started':
    case 'turn-ended': {
      const { type, round, participantId } = event;
      const combatId = event.context === 'combat' ? combatOf(context) : null;
      if (isOver(state, combatId)) return unchanged;
      const progress = progressOf(state, combatId);
      const seen = own(progress.turns, participantId) ?? { started: 0, ended: 0 };
      const moment = type === 'turn-started' ? 'started' : 'ended';
      if (round <= seen[moment]) return unchanged;
      return succeedWith(
        session,
        {
          state: withProgress(state, combatId, {
            ...progress,
            turns: { ...progress.turns, [participantId]: { ...seen, [moment]: round } },
          }),
          events: [],
        },
        ticksOf(
          state.effects.filter(
            (effect) => effect.combatId === combatId && isAbout(effect, participantId),
          ),
          type === 'turn-started' ? 'turn-start' : 'turn-end',
          rules,
        ),
      );
    }
    case 'health-changed':
      return succeedWith(session, followHealth(state, session, event, rules, context));
    case 'combat-ended':
      return succeedWith(session, endCombat(state, session, event.combatId, rules));
    default:
      return unchanged;
  }
}

/** Nothing about a combat that is over can matter again. */
const isOver = (state: EffectsState, combatId: string | null): boolean =>
  combatId !== null && state.endedCombatIds.includes(combatId);

/** Round by round, because effects can end on the way: each ticks, and then what is over ends. */
function advanceTo(
  state: EffectsState,
  session: GameSession,
  combatId: string | null,
  to: number,
  rules: EffectsRules,
): EffectsSuccess {
  let result: Change = { state, events: [] };
  const requests: ChangeHealthRequest[] = [];
  for (let round = progressOf(state, combatId).elapsedRounds + 1; round <= to; round += 1) {
    requests.push(
      ...ticksOf(
        result.state.effects.filter(
          (effect) => effect.combatId === combatId && effect.appliedAt < round,
        ),
        'round',
        rules,
      ),
    );
    const next = chain(
      withProgress(result.state, combatId, {
        ...progressOf(result.state, combatId),
        elapsedRounds: round,
      }),
      (current) => expireEffects(current, rules),
      (current) => endRescues(current, combatId, round),
    );
    result = { state: next.state, events: [...result.events, ...next.events] };
  }
  return succeedWith(session, result, requests);
}

const ticksOf = (
  effects: readonly EffectInstance[],
  at: EffectTick['at'],
  rules: EffectsRules,
): ChangeHealthRequest[] =>
  effectUnits(effects, rules).flatMap(({ definition: { tick }, instances: [first], stacks }) =>
    tick?.at === at
      ? [
          {
            type: 'change-health',
            subject: first.subject,
            amount: tick.amount * stacks,
            cause: { system: 'effects', id: first.effectId },
          },
        ]
      : [],
  );

const isAbout = ({ subject }: EffectInstance, participantId: TurnParticipantId): boolean =>
  (subject.kind === 'enemy' ? subject.participantId : subject.characterId) === participantId;

/** The downed whose time has run out on this clock. */
function endRescues(state: EffectsState, combatId: string | null, elapsedRounds: number): Change {
  const late = Object.entries(state.characters).filter(([, { lost }]) => {
    if (!lost?.rescue || lost.combatId !== combatId) return false;
    const { clock, startedAt } = lost.rescue;
    const now = { kind: clock, elapsedRounds: Math.max(startedAt, elapsedRounds) };
    return remainingRounds(lost.rescue, now) === 0;
  });
  return chain(
    state,
    ...late.map(
      ([characterId]) =>
        (current: EffectsState) =>
          loseCondition(current, characterId, 'incapacitated', combatId, null),
    ),
  );
}

function followHealth(
  state: EffectsState,
  session: GameSession,
  { characterId, from, to }: Extract<SessionEvent, { readonly type: 'health-changed' }>,
  { conditions }: EffectsRules,
  { combat }: EffectsContext,
): Change {
  const { lost } = characterState(state, characterId);
  if (lost) {
    const isRevived = to > from && conditions.healingRevives.includes(lost.condition);
    return isRevived ? restoreCondition(state, characterId) : { state, events: [] };
  }
  if (to > 0) return { state, events: [] };
  const isInCombat = combat !== undefined && !isOver(state, combat.combatId);
  const condition = conditions.zeroHealth[isInCombat ? 'combat' : 'exploration'];
  const rounds = conditions.rescueRounds[isInCombat ? 'combat' : 'exploration'];
  const clock = isInCombat ? combat.clock : worldClock(session);
  return loseCondition(
    state,
    characterId,
    condition,
    isInCombat ? combat.combatId : null,
    condition === 'downed' && rounds !== null ? startDuration(clock, rounds) : null,
  );
}

/** Effects of the combat and of its enemies end. The downed are no longer in it. */
function endCombat(
  state: EffectsState,
  session: GameSession,
  combatId: string,
  rules: EffectsRules,
): Change {
  if (state.endedCombatIds.includes(combatId)) return { state, events: [] };
  const { afterCombat, rescueRounds } = rules.conditions;
  const isInCombat = ({ subject }: Pick<EffectInstance, 'subject'>) =>
    subject.kind === 'enemy' && subject.combatId === combatId;
  const fallen = Object.entries(state.characters).flatMap(([id, { lost }]) =>
    lost?.combatId === combatId ? [{ id, lost }] : [],
  );
  return chain(
    state,
    (current) =>
      endEffects(
        current,
        current.effects.filter((effect) => effect.combatId === combatId || isInCombat(effect)),
        'combat-ended',
      ),
    (current) => {
      const combats = Object.fromEntries(
        Object.entries(current.combats).filter(([id]) => id !== combatId),
      );
      return {
        state: {
          ...current,
          combats,
          endedCombatIds: [...current.endedCombatIds, combatId],
          // Nothing can be asked about these enemies again.
          pastRequests: current.pastRequests.filter((request) => !isInCombat(request)),
        },
        events: [],
      };
    },
    // An effect that was refreshed on both clocks can be over on the other one.
    (current) => expireEffects(current, rules),
    ...fallen.map(({ id, lost }) => (current: EffectsState): Change => {
      const isInDanger = lost.condition === 'downed' && !lost.stabilized;
      if (isInDanger && afterCombat === 'incapacitated') {
        return loseCondition(current, id, 'incapacitated', null, null);
      }
      const rounds = isInDanger ? rescueRounds.exploration : null;
      const rescue = rounds === null ? null : startDuration(worldClock(session), rounds);
      return {
        state: updateCharacter(current, id, { lost: { ...lost, combatId: null, rescue } }),
        events: [],
      };
    }),
  );
}

function loseCondition(
  state: EffectsState,
  characterId: CharacterId,
  condition: LostCondition,
  combatId: string | null,
  rescue: ReturnType<typeof startDuration> | null,
): Change {
  const from = characterCondition(state, characterId);
  return {
    state: updateCharacter(state, characterId, {
      lost: { condition, stabilized: false, rescue, combatId },
    }),
    events: [{ type: 'condition-changed', characterId, from, to: condition }],
  };
}

/** Internal. Makes someone able again. */
export const restoreCondition = (state: EffectsState, characterId: CharacterId): Change => ({
  state: updateCharacter(state, characterId, { lost: null }),
  events: [
    {
      type: 'condition-changed',
      characterId,
      from: characterCondition(state, characterId),
      to: 'able',
    },
  ],
});

/** Whether a character can go on. */
export const characterCondition = (
  state: EffectsState,
  characterId: CharacterId,
): CharacterCondition => characterState(state, characterId).lost?.condition ?? 'able';
