import type { CharacterId } from '../characters/index.js';
import type { Cause } from '../integration/index.js';
import type { SerializedRandomState } from '../random/index.js';
import type {
  CommandAuthority,
  SessionEvent,
  SessionRefusal,
  SessionRules,
  SystemTransition,
} from '../session/index.js';
import type { CheckOutcome } from '../skill-checks/index.js';
import type { RoundDuration } from '../turns/index.js';
import type { DivineCatalog } from './catalog.js';
import type { DeityId, DivinePlaceKind, WrathPart } from './definitions.js';

/** The god of one character. There is no favor with any other god. */
export interface Patronage {
  readonly deityId: DeityId;
  readonly favor: number;
}

/** The god of the settlement, whoever the patrons of the characters are. */
export interface TempleAllegiance {
  readonly buildingId: string;
  readonly deityId: DeityId;
}

/**
 * That a god is angry, why and until when. NOT the effects and blocked tiles that follow from it:
 * those belong to the effects system and the session, which find them by the cause.
 */
export interface DivineWrath {
  /** The identifier of the cause of everything that the wrath asks for. */
  readonly id: string;
  readonly deityId: DeityId;
  /** The temple whose demolition caused it. */
  readonly buildingId: string;
  readonly duration: RoundDuration<'world'>;
  /** What an appeasement has ended already. When nothing is left, the wrath is gone. */
  readonly endedParts: readonly WrathPart[];
}

export interface DivineUse {
  readonly characterId: CharacterId;
  readonly kind: 'offering' | 'intervention';
  readonly definitionId: string;
  /** `elapsedRounds` of the world clock at each use that still counts. */
  readonly rounds: readonly number[];
}

/** Events that had a consequence, so that the same one never has it again. */
export interface ProcessedDivineEvents {
  readonly demolishedBuildingIds: readonly string[];
  readonly milestones: readonly { readonly questId: string; readonly milestoneId: string }[];
  readonly combatIds: readonly string[];
  readonly favorChangeIds: readonly string[];
}

/** Everything that the divine system owns. Immutable and JSON-compatible. */
export interface DivineState {
  /** Every character of the party. Null without a patron. */
  readonly patrons: Readonly<Record<CharacterId, Patronage | null>>;
  readonly temple: TempleAllegiance | null;
  /** From old to new. Those that are over are forgotten with the next `clock-advanced`. */
  readonly wraths: readonly DivineWrath[];
  /** What each character unlocked in the story. */
  readonly opportunities: Readonly<Record<CharacterId, readonly string[]>>;
  readonly uses: readonly DivineUse[];
  readonly processed: ProcessedDivineEvents;
  /** Numbers the causes of this system, so that none repeats. */
  readonly nextCause: number;
  readonly random: SerializedRandomState;
}

interface OfCharacter {
  readonly characterId: CharacterId;
}

/** Facts that only concern gods, in order. */
export type DivineEvent =
  | (OfCharacter & {
      readonly type: 'patron-changed';
      readonly from: DeityId | null;
      readonly to: DeityId;
      readonly favor: number;
    })
  | (OfCharacter & {
      readonly type: 'favor-changed';
      readonly deityId: DeityId;
      readonly from: number;
      readonly to: number;
      /** `offering:…`, `intervention:…`, `reward:…` or `change:…`. */
      readonly reason: string;
    })
  | (OfCharacter & {
      readonly type: 'offering-made';
      readonly offeringId: string;
      /** Null without a check. */
      readonly outcome: CheckOutcome | null;
    })
  | (OfCharacter & {
      readonly type: 'intervention-granted';
      readonly interventionId: string;
      readonly cause: Cause;
      readonly targetCharacterIds: readonly CharacterId[];
    })
  | (OfCharacter & {
      readonly type: 'appeasement-attempted';
      readonly appeasementId: string;
      readonly wrathId: string;
      readonly outcome: CheckOutcome | null;
    })
  | (OfCharacter & {
      readonly type: 'divine-opportunity-unlocked';
      readonly opportunityId: string;
    })
  | (TempleAllegiance & { readonly type: 'temple-dedicated' | 'temple-abandoned' })
  | { readonly type: 'wrath-started'; readonly wrath: DivineWrath }
  | {
      readonly type: 'wrath-mitigated';
      readonly wrathId: string;
      readonly deityId: DeityId;
      readonly parts: readonly WrathPart[];
    }
  | {
      readonly type: 'wrath-ended';
      readonly wrathId: string;
      readonly deityId: DeityId;
      readonly reason: 'expired' | 'appeased' | 'replaced';
    };

export interface SimpleDivineRefusal {
  readonly ok: false;
  readonly reason:
    | 'unknown-deity'
    | 'unknown-offering'
    | 'unknown-intervention'
    | 'unknown-appeasement'
    | 'unknown-wrath'
    | 'already-patron'
    | 'not-patron'
    | 'opportunity-locked'
    | 'not-at-divine-place'
    | 'divine-limit-reached'
    | 'favor-at-maximum'
    | 'insufficient-favor'
    | 'invalid-target'
    | 'target-too-far'
    | 'no-suitable-tile'
    | 'wrong-appeasement'
    | 'nothing-to-appease';
}
export type DivineRefusal = SessionRefusal | SimpleDivineRefusal;

export type DivineTransition = SystemTransition<
  DivineState,
  DivineEvent | SessionEvent,
  DivineRefusal
>;
export type DivineSuccess = Extract<DivineTransition, { readonly ok: true }>;

/** Where a character can worship now. Whoever knows the board decides, not this system. */
export interface DivinePlace {
  readonly kind: DivinePlaceKind;
  readonly deityId: DeityId;
}

/** Everything around a command that does not come from the player's intention. */
export interface DivineContext {
  readonly authority: CommandAuthority;
  readonly rules: SessionRules;
  readonly catalog: DivineCatalog;
  /** Of the acting character. A temple only counts while the settlement is dedicated to its god. */
  readonly places: readonly DivinePlace[];
}

/** What players can do. Plain data: an intention, never a result. */
export type DivineCommand = OfCharacter &
  (
    | { readonly type: 'choose-patron'; readonly deityId: DeityId }
    | { readonly type: 'make-offering'; readonly offeringId: string }
    | {
        readonly type: 'request-intervention';
        readonly interventionId: string;
        /** Only for interventions on one character of choice. */
        readonly targetCharacterId?: CharacterId;
      }
    | {
        readonly type: 'appease-wrath';
        readonly appeasementId: string;
        readonly wrathId: string;
      }
  );
