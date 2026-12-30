import type { CharacterId } from '../characters/index.js';
import type {
  ApplyEffectRequest,
  Cause,
  CharacterCondition,
  EffectSubject,
  IntegrationRequest,
} from '../integration/index.js';
import type { GameSession, SessionEvent, SessionRefusal } from '../session/index.js';
import type { CheckOutcome } from '../skill-checks/index.js';
import type { CombatClock, RoundDuration, TurnParticipantId } from '../turns/index.js';
import type { EffectDefinitionId, EffectTreatment, LostCondition } from './definitions.js';

/** One accepted application. Several can count as one effect: see `EffectStacking`. */
export interface EffectInstance {
  /** Of the request. */
  readonly effectId: string;
  /** In the order of application, from 1. Makes the identifiers of modifiers unique. */
  readonly sequence: number;
  readonly definitionId: EffectDefinitionId;
  readonly subject: EffectSubject;
  readonly cause: Cause;
  /** The combat whose clock it follows, or null for the world clock. */
  readonly combatId: string | null;
  /** Completed rounds of that clock when it was applied. */
  readonly appliedAt: number;
  /** Null until it is removed. */
  readonly duration: RoundDuration | null;
  /** Units of treatment received. */
  readonly treated: EffectTreatment;
}

/** Someone who is not `able`. */
export interface EffectsLostState {
  readonly condition: LostCondition;
  readonly stabilized: boolean;
  /** When a downed character is incapacitated. Null without a limit. */
  readonly rescue: RoundDuration | null;
  /** The combat in which it happened, while that goes on. */
  readonly combatId: string | null;
}

export interface EffectsCharacterState {
  /** Null while `able`. */
  readonly lost: EffectsLostState | null;
  readonly fatigue: number;
  /** Procedures that cannot be repeated yet. */
  readonly waiting: Readonly<Record<string, RoundDuration<'world'>>>;
}

/** What was already processed of one clock, so that no event counts twice. */
export interface EffectsProgress {
  readonly elapsedRounds: number;
  /** The last round in which the turn of each participant started and ended. */
  readonly turns: Readonly<
    Record<TurnParticipantId, { readonly started: number; readonly ended: number }>
  >;
}

/** Everything this system remembers. Plain, immutable, JSON-compatible data. */
export interface EffectsState {
  /** In the order of application. */
  readonly effects: readonly EffectInstance[];
  readonly nextSequence: number;
  /** Requests that ended or were ignored, so that repeating one does nothing. */
  readonly pastRequests: readonly ApplyEffectRequest[];
  /** Whoever is missing is able, rested and waits for nothing. */
  readonly characters: Readonly<Record<CharacterId, EffectsCharacterState>>;
  readonly world: EffectsProgress;
  readonly combats: Readonly<Record<string, EffectsProgress>>;
  readonly endedCombatIds: readonly string[];
}

/** What the coordinator knows and this system does not. */
export interface EffectsContext {
  /**
   * The combat to which a request or an event belongs. Needed for whatever uses the combat clock,
   * because neither turn events nor requests for characters name their combat.
   */
  readonly combat?: { readonly combatId: string; readonly clock: CombatClock };
  /** Immunity belongs to whoever defines the subject. Without it, nobody is immune. */
  readonly isImmune?: (subject: EffectSubject, definitionId: EffectDefinitionId) => boolean;
}

export type EffectIgnoredReason = 'already-applied' | 'already-active' | 'outranked' | 'immune';
export type EffectEndReason = 'expired' | 'removed' | 'replaced' | 'treated' | 'combat-ended';

/** Facts of this system. Plain data, in order. */
export type EffectsOwnEvent =
  | { readonly type: 'effect-applied'; readonly effect: EffectInstance }
  | {
      readonly type: 'effect-ignored';
      readonly effectId: string;
      readonly definitionId: EffectDefinitionId;
      readonly subject: EffectSubject;
      readonly reason: EffectIgnoredReason;
    }
  | {
      readonly type: 'effect-ended';
      readonly effect: EffectInstance;
      readonly reason: EffectEndReason;
    }
  | {
      readonly type: 'condition-changed';
      readonly characterId: CharacterId;
      readonly from: CharacterCondition;
      readonly to: CharacterCondition;
    }
  | { readonly type: 'character-stabilized'; readonly characterId: CharacterId }
  | {
      readonly type: 'fatigue-changed';
      readonly characterId: CharacterId;
      readonly from: number;
      readonly to: number;
      readonly reason: string;
    }
  | {
      readonly type: 'recovery-performed';
      readonly recoveryId: string;
      readonly procedureId: string;
      readonly performerId: CharacterId;
      readonly patientId: CharacterId;
      /** Null without a check. */
      readonly outcome: CheckOutcome | null;
    };

export type EffectsEvent = SessionEvent | EffectsOwnEvent;

/** Why a recovery did not happen, besides what the session refuses. */
export type EffectsOwnRefusalReason =
  | 'not-in-reach'
  | 'facility-not-available'
  | 'wrong-performer'
  | 'performer-cannot-act'
  | 'profession-not-eligible'
  | 'patient-not-eligible'
  | 'effect-not-treatable'
  | 'recovery-too-soon';

export type EffectsRefusal =
  SessionRefusal | { readonly ok: false; readonly reason: EffectsOwnRefusalReason };

/** The result of whatever cannot be refused: requests and reactions. A `SystemTransition`. */
export interface EffectsSuccess {
  readonly ok: true;
  readonly session: GameSession;
  readonly state: EffectsState;
  readonly events: readonly EffectsEvent[];
  readonly requests: readonly IntegrationRequest[];
}

const NOTHING_SEEN: EffectsProgress = { elapsedRounds: 0, turns: {} };
const HEALTHY: EffectsCharacterState = { lost: null, fatigue: 0, waiting: {} };

/** Nobody has effects, and everyone is able. */
export const createEffectsState = (): EffectsState => ({
  effects: [],
  nextSequence: 1,
  pastRequests: [],
  characters: {},
  world: NOTHING_SEEN,
  combats: {},
  endedCombatIds: [],
});

/** Internal. A new state and what happened on the way. */
export interface Change {
  readonly state: EffectsState;
  readonly events: readonly EffectsOwnEvent[];
}

/** Internal. Runs changes one after the other and joins their events. */
export function chain(
  state: EffectsState,
  ...changes: readonly ((state: EffectsState) => Change)[]
): Change {
  let result: Change = { state, events: [] };
  for (const change of changes) {
    const next = change(result.state);
    result = { state: next.state, events: [...result.events, ...next.events] };
  }
  return result;
}

/** Internal. */
export const succeedWith = (
  session: GameSession,
  { state, events }: Change,
  requests: readonly IntegrationRequest[] = [],
): EffectsSuccess => ({ ok: true, session, state, events, requests });

/** Internal. */
export const characterState = (state: EffectsState, id: CharacterId): EffectsCharacterState =>
  own(state.characters, id) ?? HEALTHY;

/** Internal. */
export const updateCharacter = (
  state: EffectsState,
  id: CharacterId,
  change: Partial<EffectsCharacterState>,
): EffectsState => ({
  ...state,
  characters: { ...state.characters, [id]: { ...characterState(state, id), ...change } },
});

/** Internal. Of the world clock with null. */
export const progressOf = (state: EffectsState, combatId: string | null): EffectsProgress =>
  combatId === null ? state.world : (own(state.combats, combatId) ?? NOTHING_SEEN);

/** Internal. */
export const withProgress = (
  state: EffectsState,
  combatId: string | null,
  progress: EffectsProgress,
): EffectsState =>
  combatId === null
    ? { ...state, world: progress }
    : { ...state, combats: { ...state.combats, [combatId]: progress } };

/** Internal. Keys like `constructor` are valid identifiers. */
export function own<T>(values: Readonly<Record<string, T>>, key: string): T | undefined {
  return Object.hasOwn(values, key) ? values[key] : undefined;
}

/** Internal. */
export function isSameSubject(a: EffectSubject, b: EffectSubject): boolean {
  if (a.kind === 'character') return b.kind === 'character' && a.characterId === b.characterId;
  return b.kind === 'enemy' && a.combatId === b.combatId && a.participantId === b.participantId;
}
