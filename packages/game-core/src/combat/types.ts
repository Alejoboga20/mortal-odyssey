import type { HexBoard, HexCoordinate, TerrainId } from '../board/index.js';
import type { CharacterId } from '../characters/index.js';
import type { DiceRollResult } from '../dice/index.js';
import type { Cause, CombatEndedEvent, EffectProvider } from '../integration/index.js';
import type { SerializedRandomState } from '../random/index.js';
import type {
  SessionEvent,
  SessionRefusal,
  SessionRules,
  SystemTransition,
} from '../session/index.js';
import type { CombatTurns, RoundDuration, TurnParticipantId } from '../turns/index.js';
import type { CombatCatalog } from './catalog.js';
import type { CombatDamageType, CombatRules } from './definitions.js';

export const COMBAT_DATA_VERSION = 1;

/** An enemy of one combat. 0 health means defeated, for good. */
export interface CombatEnemy {
  readonly participantId: TurnParticipantId;
  readonly definitionId: string;
  readonly health: number;
}

/** Whose cooldowns and uses they are. */
export interface CombatAbilityOwner {
  readonly kind: 'participant' | 'feature';
  readonly id: string;
}

export interface CombatCooldown {
  readonly owner: CombatAbilityOwner;
  readonly abilityId: string;
  readonly duration: RoundDuration<'combat'>;
}

export interface CombatUses {
  readonly owner: CombatAbilityOwner;
  readonly abilityId: string;
  /** Only of abilities with a limit. */
  readonly count: number;
}

/** A hexagon that an ability changed. The latest change of a hexagon counts. */
export interface CombatTerrainChange {
  readonly useId: string;
  readonly coordinate: HexCoordinate;
  readonly terrainId: TerrainId;
  readonly traversable: boolean;
  readonly movementCost: number;
  readonly duration: RoundDuration<'combat'> | null;
}

/**
 * One combat. Immutable. The health, equipment and overworld position of characters stay in the
 * session. The board holds a Map, so save `serializeCombat(state)`.
 */
export interface CombatState {
  readonly version: typeof COMBAT_DATA_VERSION;
  readonly combatId: string;
  /** That of the request. */
  readonly cause: Cause;
  readonly arenaId: string;
  /** The arena as it was at the beginning. See `terrainChanges`. */
  readonly board: HexBoard;
  readonly terrainChanges: readonly CombatTerrainChange[];
  readonly characterIds: readonly CharacterId[];
  readonly enemies: readonly CombatEnemy[];
  /** In the arena, of everyone. Whoever is out of the fight no longer occupies theirs. */
  readonly positions: Readonly<Record<TurnParticipantId, HexCoordinate>>;
  readonly turns: CombatTurns;
  readonly cooldowns: readonly CombatCooldown[];
  readonly uses: readonly CombatUses[];
  /** Moves and uses of abilities so far. Makes their identifiers. */
  readonly actionCount: number;
  readonly random: SerializedRandomState;
  /** Null while the combat goes on. */
  readonly outcome: CombatEndedEvent['outcome'] | null;
}

/** What every operation needs besides the states. Never saved. */
export interface CombatContext {
  readonly catalog: CombatCatalog;
  readonly rules: CombatRules;
  readonly session: SessionRules;
  /** Of the effects system. A projection, so supply a new one when effects change. */
  readonly effects: EffectProvider;
}

/** A number that was added to an attack roll, for explanations. */
export interface CombatAttackModifier {
  readonly id: string;
  readonly value: number;
}

interface OfUse {
  /** One use of an ability, or one move. Also the identifier of the cause of its requests. */
  readonly useId: string;
}

/** What only combat knows. Plain data. */
export type CombatOwnEvent =
  | {
      readonly type: 'combat-started';
      readonly combatId: string;
      readonly arenaId: string;
      readonly positions: Readonly<Record<TurnParticipantId, HexCoordinate>>;
    }
  | (OfUse & {
      readonly type: 'combatant-moved';
      readonly participantId: TurnParticipantId;
      /** From the start to the end, both included. */
      readonly path: readonly HexCoordinate[];
      /** Whether someone else moved them. */
      readonly forced: boolean;
    })
  | (OfUse & {
      readonly type: 'ability-used';
      readonly participantId: TurnParticipantId;
      readonly abilityId: string;
      readonly target: HexCoordinate;
      readonly hexes: readonly HexCoordinate[];
      readonly affectedIds: readonly TurnParticipantId[];
    })
  | (OfUse & {
      readonly type: 'attack-resolved';
      readonly participantId: TurnParticipantId;
      readonly targetId: TurnParticipantId;
      readonly roll: DiceRollResult;
      readonly modifiers: readonly CombatAttackModifier[];
      readonly total: number;
      /** With cover. */
      readonly defense: number;
      readonly outcome: 'miss' | 'hit' | 'critical-hit';
    })
  | (OfUse & {
      readonly type: 'damage-resolved';
      readonly targetId: TurnParticipantId;
      readonly damageType: CombatDamageType;
      readonly roll: DiceRollResult;
      readonly bonus: number;
      /** Of all resistances and interactions together. */
      readonly percent: number;
      /** What armor could take away. */
      readonly armor: number;
      /** What is left. More than the target may have had. */
      readonly amount: number;
    })
  | (OfUse & {
      readonly type: 'healing-resolved';
      readonly targetId: TurnParticipantId;
      readonly roll: DiceRollResult;
      readonly amount: number;
    })
  | {
      readonly type: 'enemy-health-changed';
      readonly participantId: TurnParticipantId;
      readonly from: number;
      readonly to: number;
      readonly reason: string;
    }
  | { readonly type: 'enemy-defeated'; readonly participantId: TurnParticipantId }
  | { readonly type: 'arena-changed'; readonly changes: readonly CombatTerrainChange[] }
  /** Paid for and within range. The coordinator calls the recovery of the effects system. */
  | (OfUse & {
      readonly type: 'stabilization-attempted';
      readonly characterId: CharacterId;
      readonly targetId: CharacterId;
      readonly abilityId: string;
    });

/** In the order in which they happened. Those of turns and of the session are passed on unchanged. */
export type CombatEvent = SessionEvent | CombatOwnEvent | CombatEndedEvent;

export type CombatRefusal =
  | SessionRefusal
  | {
      readonly ok: false;
      readonly reason:
        | 'combat-over'
        | 'nobody-able-to-fight'
        | 'not-a-character'
        | 'not-an-enemy'
        | 'cannot-act'
        | 'cannot-move'
        | 'tile-occupied'
        | 'unknown-ability'
        | 'ability-not-available'
        | 'not-next-to-feature'
        | 'on-cooldown'
        | 'no-uses-left'
        | 'out-of-range'
        | 'no-line-of-sight'
        | 'invalid-target';
    };

export type CombatTransition = SystemTransition<CombatState, CombatEvent, CombatRefusal>;
export type CombatSuccess = Extract<CombatTransition, { readonly ok: true }>;
