import { isRecord } from '../board/board.js';
import {
  parseIntegrationMessage,
  type ApplyEffectRequest,
  type EffectSubject,
} from '../integration/index.js';
import { worldClock, type GameSession } from '../session/index.js';
import { startDuration, type ClockKind, type RoundDuration } from '../turns/index.js';
import { effectDefinition, type EffectsRules } from './rules.js';
import type {
  EffectInstance,
  EffectsCharacterState,
  EffectsLostState,
  EffectsProgress,
  EffectsState,
} from './state.js';

export const EFFECTS_DATA_VERSION = 1;

/** The JSON-compatible form of the state. */
export interface EffectsStateData extends EffectsState {
  readonly version: typeof EFFECTS_DATA_VERSION;
}

export const serializeEffectsState = (state: EffectsState): EffectsStateData => ({
  version: EFFECTS_DATA_VERSION,
  ...state,
});

type Data = Record<string, unknown>;

/**
 * Restores a state from parsed JSON, which is not trusted. Applies, ticks and ends nothing.
 *
 * @param session The session that was saved together with it.
 * @throws RangeError when the data is not a consistent state of a supported version, or does not
 * belong to the session and the content.
 */
export function deserializeEffectsState(
  data: unknown,
  session: GameSession,
  rules: EffectsRules,
): EffectsState {
  const state = record('state', data);
  if (state.version !== EFFECTS_DATA_VERSION) {
    throw new RangeError(`Unsupported effects data version ${JSON.stringify(state.version)}`);
  }
  const now = worldClock(session).elapsedRounds;
  const partyIds = session.party.characters.map(({ id }) => id);
  const endedCombatIds = list('ended combats', state.endedCombatIds).map((id) =>
    identifier('ended combat', id),
  );
  distinct('ended combats', endedCombatIds);

  const nextSequence = integer('next sequence', state.nextSequence, 1);
  const checkSubject = (subject: EffectSubject): void => {
    const isKnown =
      subject.kind === 'character'
        ? partyIds.includes(subject.characterId)
        : !endedCombatIds.includes(subject.combatId);
    if (!isKnown) invalid('subject');
  };
  const effects = list('effects', state.effects).map((item) => {
    const effect = effectInstance(record('effect', item), rules);
    checkSubject(effect.subject);
    if (
      effect.combatId === null ? effect.appliedAt > now : endedCombatIds.includes(effect.combatId)
    )
      invalid('clock of an effect');
    return effect;
  });
  const isOrdered = effects.every(
    ({ sequence }, index) =>
      sequence > (effects[index - 1]?.sequence ?? 0) && sequence < nextSequence,
  );
  if (!isOrdered) invalid('sequence');
  const pastRequests = list('past requests', state.pastRequests).map((item) => {
    const request = applyRequest(record('past request', item));
    checkSubject(request.subject);
    return request;
  });
  distinct(
    'effects',
    [...effects, ...pastRequests].map(({ effectId }) => effectId),
  );

  const isRunning = (combatId: string): boolean => !endedCombatIds.includes(combatId);
  const characters = mapValues(record('characters', state.characters), (value) =>
    characterState(record('character', value), now, isRunning, rules),
  );
  if (Object.keys(characters).some((id) => !partyIds.includes(id))) invalid('characters');
  const combats = mapValues(record('combats', state.combats), progress);
  if (!Object.keys(combats).every((id) => isRunning(identifier('combat', id)))) invalid('combats');
  const world = progress(state.world);
  if (world.elapsedRounds > now) invalid('world clock');
  return { effects, nextSequence, pastRequests, characters, world, combats, endedCombatIds };
}

function effectInstance(data: Data, rules: EffectsRules): EffectInstance {
  const { clock, startedAt, rounds } =
    data.duration === null ? { clock: null } : record('duration', data.duration);
  const request = applyRequest({
    ...data,
    type: 'apply-effect',
    duration: clock === null ? null : { clock, rounds },
  });
  const { effectId, definitionId, subject, cause } = request;
  const definition = effectDefinition(rules, definitionId);
  const combatId = data.combatId === null ? null : identifier('combat', data.combatId);
  const appliedAt = integer('time of an effect', data.appliedAt, 0);
  const kind: ClockKind = combatId === null ? 'world' : 'combat';
  const isConsistent =
    definition.subjects.includes(subject.kind) &&
    (request.duration ? request.duration.clock === kind && startedAt === appliedAt : true) &&
    // Without a duration, the clock depends on the subject.
    (request.duration !== null || (subject.kind === 'enemy') === (combatId !== null)) &&
    (subject.kind !== 'enemy' || combatId === null || subject.combatId === combatId);
  if (!isConsistent) return invalid('effect');
  const treated = record('treatment', data.treated);
  return {
    effectId,
    sequence: integer('sequence', data.sequence, 1),
    definitionId,
    subject,
    cause,
    combatId,
    appliedAt,
    duration:
      request.duration &&
      startDuration({ kind, elapsedRounds: appliedAt }, request.duration.rounds),
    treated: { rest: integer('rest', treated.rest, 0), care: integer('care', treated.care, 0) },
  };
}

function applyRequest(data: Data): ApplyEffectRequest {
  const request = parseIntegrationMessage(data);
  return request.type === 'apply-effect' ? request : invalid('request');
}

function characterState(
  data: Data,
  now: number,
  isRunning: (combatId: string) => boolean,
  { fatigue, procedures }: EffectsRules,
): EffectsCharacterState {
  const waiting = mapValues(record('waiting', data.waiting), (value) =>
    duration('world', value, now),
  );
  if (Object.keys(waiting).some((id) => !procedures.has(id))) invalid('waiting');
  return {
    lost: data.lost === null ? null : lostState(record('condition', data.lost), now, isRunning),
    fatigue: integer('fatigue', data.fatigue, 0, fatigue.maximum),
    waiting,
  };
}

function lostState(
  { condition, stabilized, rescue, combatId: combat }: Data,
  now: number,
  isRunning: (combatId: string) => boolean,
): EffectsLostState {
  if (condition !== 'downed' && condition !== 'incapacitated') return invalid('condition');
  if (typeof stabilized !== 'boolean') return invalid('condition');
  const isInDanger = condition === 'downed' && !stabilized;
  if ((condition === 'incapacitated' && stabilized) || (rescue !== null && !isInDanger)) {
    return invalid('condition');
  }
  const combatId = combat === null ? null : identifier('combat', combat);
  if (combatId !== null && !isRunning(combatId)) return invalid('combat of a condition');
  return {
    condition,
    stabilized,
    rescue:
      rescue === null
        ? null
        : combatId === null
          ? duration('world', rescue, now)
          : duration('combat', rescue),
    combatId,
  };
}

function progress(data: unknown): EffectsProgress {
  const { elapsedRounds, turns } = record('progress', data);
  return {
    elapsedRounds: integer('elapsed rounds', elapsedRounds, 0),
    turns: mapValues(record('turns', turns), (value) => {
      const { started, ended } = record('turn', value);
      return { started: integer('turn', started, 0), ended: integer('turn', ended, 0) };
    }),
  };
}

function duration<Kind extends ClockKind>(
  kind: Kind,
  data: unknown,
  now = Number.MAX_SAFE_INTEGER,
): RoundDuration<Kind> {
  const { clock, startedAt, rounds } = record('duration', data);
  if (clock !== kind) return invalid('duration');
  const elapsedRounds = integer('start of a duration', startedAt, 0, now);
  return startDuration({ kind, elapsedRounds }, rounds as number);
}

function mapValues<Result>(values: Data, change: (value: unknown) => Result) {
  return Object.fromEntries(
    Object.entries(values).map(([key, value]) => [identifier('key', key), change(value)]),
  );
}

function record(name: string, value: unknown): Data {
  return isRecord(value) ? value : invalid(name);
}

function list(name: string, value: unknown): unknown[] {
  return Array.isArray(value) ? Array.from<unknown>(value) : invalid(name);
}

/** The same form as in the contracts. */
function identifier(name: string, value: unknown): string {
  const isValid = typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,99}$/.test(value);
  return isValid ? value : invalid(name);
}

function integer(
  name: string,
  value: unknown,
  minimum: number,
  maximum = Number.MAX_SAFE_INTEGER,
): number {
  const isValid = typeof value === 'number' && Number.isSafeInteger(value);
  return isValid && value >= minimum && value <= maximum ? value + 0 : invalid(name);
}

function distinct(name: string, values: readonly string[]): void {
  if (new Set(values).size !== values.length) invalid(`${name}: one is repeated`);
}

function invalid(name: string): never {
  throw new RangeError(`Invalid effects data: ${name}`);
}
