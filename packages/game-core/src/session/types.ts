import type { ExplorationState, HexBoard, HexCoordinate } from '../board/index.js';
import type {
  CharacterCatalog,
  CharacterId,
  CharacterModifier,
  CharacterOwnership,
  HumanPlayerId,
  MilestoneId,
  Party,
} from '../characters/index.js';
import type { IntegrationRequest, TraversalChange } from '../integration/index.js';
import type {
  CharacterInventory,
  InventoryCapacity,
  InventoryFailure,
  ItemCatalog,
  ItemEntry,
  ItemSelection,
  SettlementStorage,
} from '../inventory/index.js';
import type { SerializedRandomState } from '../random/index.js';
import type { SkillCheckResult } from '../skill-checks/index.js';
import type {
  ExplorationTurnConfig,
  ExplorationTurns,
  PointAmounts,
  SuspendedExploration,
  TurnEvent,
  TurnFailure,
} from '../turns/index.js';

/** Items that wait at a place: a finite discovery, or what did not fit in an inventory. */
export interface ItemCache {
  readonly id: string;
  readonly position: HexCoordinate;
  readonly items: readonly ItemEntry[];
}

/**
 * One campaign or scenario while it is explored. It composes the states of the modules that own them
 * and adds only what lies between them: where characters are and what waits on the board. Immutable.
 * The board holds a Map, so save `serializeSession(session)`.
 *
 * Other systems keep their state beside it, not in it: see docs/GAMEPLAY_SANDBOX_INTEGRATION.md.
 */
export interface GameSession {
  readonly scenarioId: string;
  /** Creates further random streams. The streams in use are in `random`. */
  readonly seed: string;
  /** Counts the commands that were carried out. A command names the revision it was made for. */
  readonly revision: number;
  readonly party: Party;
  readonly ownership: CharacterOwnership;
  /** Suspended while something else runs, such as a combat. */
  readonly turns: ExplorationTurns | SuspendedExploration;
  /** Without `traversalChanges`. Movement uses `currentBoard(session)`. */
  readonly board: HexBoard;
  readonly traversalChanges: readonly TraversalChange[];
  /** One state for the party. A working default of the design, not confirmed. */
  readonly exploration: ExplorationState;
  readonly positions: Readonly<Record<CharacterId, HexCoordinate>>;
  /** Where the communal storage can be used. */
  readonly settlement: HexCoordinate;
  readonly inventories: Readonly<Record<CharacterId, CharacterInventory>>;
  readonly storage: SettlementStorage;
  /** Never empty ones: those are gone. */
  readonly caches: readonly ItemCache[];
  /** Generators as data. Rolling restores one, and its new state is kept only with the result. */
  readonly random: {
    readonly movement: SerializedRandomState;
    readonly checks: SerializedRandomState;
  };
}

/** What other systems add to a character now. It must give the same answer for the same states. */
export type ModifierProvider = (characterId: CharacterId) => readonly CharacterModifier[];

/** Action points of commands. The design leaves all of them open, so there are no defaults. */
export interface SessionActionCosts {
  readonly collect: number;
  readonly exchange: number;
  readonly storage: number;
  readonly equipment: number;
}

/** Content and configuration. Never part of the saved state, and always supplied by the caller. */
export interface SessionRules {
  readonly characters: CharacterCatalog;
  readonly items: ItemCatalog;
  /** Without equipment and without the slots that a character adds: both are added here. */
  readonly carryingCapacity: InventoryCapacity;
  readonly turn: ExplorationTurnConfig;
  /** Tiles within this distance of a character are seen. Nothing blocks sight. */
  readonly sightRadius: number;
  readonly actionCosts: SessionActionCosts;
  /**
   * Effects, blessings, injuries. NOT equipment, which is added here. A projection of the state of
   * other systems, so supply a new one when that changes.
   */
  readonly modifiersOf?: ModifierProvider;
}

/** What is needed to pay for something. */
export interface ItemCost {
  readonly items: readonly ItemSelection[];
  readonly drachmas?: number;
}

/** What became of a reward. `accepted` and `remaining` add up to it: nothing is lost. */
export interface RewardDelivery {
  readonly rewardId: string;
  readonly characterId: CharacterId;
  readonly accepted: readonly ItemEntry[];
  readonly remaining: readonly ItemEntry[];
  /** Where the rest waits, or null when everything was accepted. */
  readonly cacheId: string | null;
  readonly drachmas: number;
}

interface OfCharacter {
  readonly characterId: CharacterId;
}

interface MovedItemsEvent extends OfCharacter {
  readonly moved: readonly ItemEntry[];
}

/** Facts, in the order in which they happened. Plain data, without identifiers or timestamps. */
export type SessionEvent =
  | TurnEvent
  | (OfCharacter & {
      readonly type: 'character-moved';
      /** From the start to the destination, both included. */
      readonly path: readonly HexCoordinate[];
      readonly cost: number;
    })
  | { readonly type: 'tiles-discovered'; readonly coordinates: readonly HexCoordinate[] }
  | {
      readonly type: 'traversal-changed' | 'traversal-change-ended';
      readonly change: TraversalChange;
    }
  | (OfCharacter & {
      readonly type: 'items-collected';
      readonly cacheId: string;
      readonly accepted: readonly ItemEntry[];
      /** Still in the cache. */
      readonly remaining: readonly ItemEntry[];
    })
  | (MovedItemsEvent & { readonly type: 'items-given'; readonly toCharacterId: CharacterId })
  | (OfCharacter & {
      readonly type: 'drachmas-given';
      readonly toCharacterId: CharacterId;
      readonly amount: number;
    })
  | (MovedItemsEvent & { readonly type: 'items-deposited' | 'items-withdrawn' })
  | (OfCharacter & {
      readonly type: 'item-equipped' | 'item-unequipped';
      readonly equipmentSlot: string;
      readonly instanceId: string;
    })
  | (OfCharacter & {
      readonly type: 'cost-paid';
      readonly source: 'inventory' | 'storage';
      readonly items: readonly ItemEntry[];
      readonly drachmas: number;
    })
  | (RewardDelivery & { readonly type: 'reward-delivered' })
  | (OfCharacter & {
      readonly type: 'health-changed';
      readonly from: number;
      readonly to: number;
      readonly reason: string;
    })
  | (OfCharacter & { readonly type: 'check-resolved'; readonly result: SkillCheckResult })
  | { readonly type: 'ownership-changed'; readonly ownership: CharacterOwnership }
  /** Put somewhere else without walking there. See `relocateCharacter`. */
  | (OfCharacter & {
      readonly type: 'character-relocated';
      readonly from: HexCoordinate;
      readonly to: HexCoordinate;
      readonly reason: string;
    })
  | {
      readonly type: 'party-level-raised';
      readonly milestoneId: MilestoneId;
      /** That all characters have now. */
      readonly level: number;
    };

/** Why nothing happened. */
export type SessionRefusal =
  | TurnFailure
  | {
      readonly ok: false;
      readonly reason:
        | 'unknown-player'
        | 'stale-command'
        | 'unknown-character'
        | 'not-controlled-by-player'
        | 'exploration-suspended'
        | 'exploration-not-suspended'
        | 'invalid-ownership'
        | 'already-there'
        | 'tile-not-on-board'
        | 'tile-not-discovered'
        | 'no-known-way'
        | 'unknown-cache'
        | 'not-at-cache';
    }
  | {
      readonly ok: false;
      readonly reason: 'inventory';
      readonly failures: readonly InventoryFailure[];
    };

export interface SessionSuccess {
  readonly ok: true;
  readonly session: GameSession;
  readonly events: readonly SessionEvent[];
}

/** A new session and what happened, or why nothing changed. The given session never changes. */
export type SessionTransition = SessionSuccess | SessionRefusal;

/**
 * What a command or a reaction of another system returns: its own next state together with the next
 * session. Whoever coordinates keeps both, but only if every request can be carried out too.
 */
export type SystemTransition<
  State,
  Event,
  Refusal extends { readonly ok: false } = SessionRefusal,
> =
  | {
      readonly ok: true;
      readonly session: GameSession;
      readonly state: State;
      /** Of the session, of the system itself, and integration events that it owns. In order. */
      readonly events: readonly Event[];
      readonly requests: readonly IntegrationRequest[];
    }
  | Refusal;

/** Who issues a command, and for which state. */
export interface CommandAuthority {
  readonly playerId: HumanPlayerId;
  /** The revision of the session that the player saw. A repeated or late command does not match. */
  readonly expectedRevision: number;
}

/** What a character wants to do in their own turn. */
export interface CharacterAction {
  readonly playerId: HumanPlayerId;
  readonly characterId: CharacterId;
  readonly cost?: Partial<PointAmounts>;
}
