import type { HexCoordinate } from '../board/index.js';
import type { CharacterId, HumanPlayerId } from '../characters/index.js';
import type {
  CombatCatalog,
  CombatCommand,
  CombatEvent,
  CombatRefusal,
  CombatRules,
  CombatState,
} from '../combat/index.js';
import type {
  ConstructionCommand,
  ConstructionCost,
  ConstructionEvent,
  ConstructionRefusal,
  ConstructionRules,
  ConstructionState,
} from '../construction/index.js';
import type {
  DeityId,
  DivineCatalog,
  DivineCommand,
  DivineEvent,
  DivineRefusal,
  DivineState,
} from '../divine/index.js';
import type {
  EffectsEvent,
  EffectsRefusal,
  EffectsRules,
  EffectsState,
  RecoveryCommand,
} from '../effects/index.js';
import type {
  EncounterCatalog,
  EncounterCommand,
  EncounterContext,
  EncounterRefusal,
  EncounterState,
  EncounterSystemEvent,
} from '../encounters/index.js';
import type { IntegrationEvent, IntegrationRequest } from '../integration/index.js';
import type {
  GameSession,
  SessionCommand,
  SessionEvent,
  SessionRefusal,
  SessionRules,
} from '../session/index.js';

/**
 * A whole campaign: the state of every system, side by side. Each part belongs to its system, and
 * nothing of it is repeated here. Only the proposals are owned by the coordinator, because no system
 * knows how many people play.
 *
 * Immutable. It holds Maps, so save `serializeCampaign(campaign)`.
 */
export interface CampaignState {
  readonly session: GameSession;
  /** Null while exploring. While it goes on, the session is suspended. */
  readonly combat: CombatState | null;
  readonly construction: ConstructionState;
  readonly encounters: EncounterState;
  readonly effects: EffectsState;
  readonly divine: DivineState;
  /** Waiting for votes, or approved and waiting to be carried out. */
  readonly proposals: readonly CampaignProposal[];
  /** Proposals ever made. Their identifiers come from it. */
  readonly proposalCount: number;
}

/** The part of the players that has to agree. */
export type ApprovalRequirement =
  /** More than half: 1 of 1, 2 of 2, 2 of 3, 3 of 4. */
  | 'majority'
  /** Everyone. */
  | 'unanimity';

/** Commands that can need the agreement of the players. */
export type CampaignProposalOperation = Extract<
  ConstructionCommand,
  { readonly type: 'start-building' | 'start-upgrade' | 'demolish-building' }
>;

export type ProposalVote = 'approve' | 'reject';

/**
 * A question to every human player: may exactly this command be carried out, at this cost? It is not
 * a permission for anything else, and it is over once it was used or stops being current.
 */
export interface CampaignProposal {
  readonly proposalId: string;
  readonly proposedBy: HumanPlayerId;
  readonly operation: CampaignProposalOperation;
  readonly requirement: ApprovalRequirement;
  /** What it would cost, as the voters saw it. */
  readonly cost: Required<ConstructionCost>;
  /** Of the building to upgrade or demolish. Null for a new one. */
  readonly buildingLevel: number | null;
  /** Everyone who took part when it was made. People, not characters. */
  readonly voterIds: readonly HumanPlayerId[];
  /** Whoever is missing has not voted, which is not an approval. */
  readonly votes: Readonly<Record<HumanPlayerId, ProposalVote>>;
}

/**
 * Decisions that the game design leaves open. None has a default: content says what a campaign uses,
 * and marks it as provisional.
 */
export interface CampaignPolicies {
  /**
   * New buildings of the settlement always need a majority, and the demolition of the temple
   * unanimity. That is confirmed, so it cannot be configured.
   */
  readonly approvals: {
    readonly upgrades: ApprovalRequirement | 'none';
    readonly fieldStructures: ApprovalRequirement | 'none';
    readonly otherDemolitions: ApprovalRequirement | 'none';
  };
  /** Whose characters somebody can take into an encounter without asking. */
  readonly encounterConsent: 'own-characters' | 'whole-party';
  /** Rounds of the world that pass with each combat. 0 for none. */
  readonly worldRoundsPerCombat: number;
  /** Where somebody who is incapacitated is afterwards. The design only says that they can recover. */
  readonly incapacitated: 'stay' | 'return-to-settlement';
  readonly recovery: {
    /** Tiles between whoever helps and the patient. 0 is the same tile. */
    readonly reach: number;
    /** What a capability of a building is called by the recovery procedures. */
    readonly facilities: Readonly<Record<string, string>>;
    /** What the settlement itself offers, without any building. */
    readonly settlementFacilities: readonly string[];
    /** The procedure behind each ability of a combat that stabilizes. */
    readonly stabilization: Readonly<Record<string, string>>;
  };
}

/** Holy places of a scenario outside the settlement. */
export interface CampaignSanctuary {
  readonly deityId: DeityId;
  readonly coordinate: HexCoordinate;
}

/** All content and configuration of a campaign. Never saved. */
export interface CampaignRules {
  /** Without `modifiersOf`: the coordinator supplies it from the current states. */
  readonly session: Omit<SessionRules, 'modifiersOf'>;
  readonly combat: { readonly catalog: CombatCatalog; readonly rules: CombatRules };
  readonly construction: Omit<ConstructionRules, 'session'>;
  readonly encounters: {
    readonly catalog: EncounterCatalog;
    readonly actionCosts: EncounterContext['actionCosts'];
  };
  readonly effects: EffectsRules;
  readonly divine: DivineCatalog;
  readonly policies: CampaignPolicies;
  readonly sanctuaries: readonly CampaignSanctuary[];
  /** What encounters can ask for with a `fact`, derived from the campaign. */
  readonly factsOf?: (campaign: CampaignState) => readonly string[];
  /** Reactions that one command can cause. A technical limit against endless chains. */
  readonly maximumReactions?: number;
}

/** A recovery as a player asks for it. The coordinator gives it an identifier. */
export type CampaignRecoveryCommand = { readonly type: 'perform-recovery' } & Omit<
  RecoveryCommand,
  'recoveryId'
>;

export type CampaignProposalCommand =
  /** Counts as the approval of whoever makes it. */
  | { readonly type: 'propose-construction'; readonly operation: CampaignProposalOperation }
  | {
      readonly type: 'vote-on-proposal';
      readonly proposalId: string;
      readonly vote: ProposalVote;
    }
  /** Only by whoever made it. */
  | { readonly type: 'withdraw-proposal'; readonly proposalId: string };

/** Everything that a player can do. `system` names the owner, because names of commands repeat. */
export type CampaignCommand =
  | { readonly system: 'exploration'; readonly command: SessionCommand }
  | { readonly system: 'combat'; readonly command: CombatCommand }
  | { readonly system: 'construction'; readonly command: ConstructionCommand }
  | { readonly system: 'encounters'; readonly command: EncounterCommand }
  | { readonly system: 'effects'; readonly command: CampaignRecoveryCommand }
  | { readonly system: 'divine'; readonly command: DivineCommand }
  | { readonly system: 'campaign'; readonly command: CampaignProposalCommand };

/**
 * What the host of a campaign decides, such as the script of a scenario or a diagnostic tool. Never
 * accept one from a player: nothing checks who asks.
 */
export type CampaignDirective =
  | { readonly type: 'carry-out'; readonly request: IntegrationRequest }
  | { readonly type: 'announce-encounter'; readonly encounterId: string }
  | {
      readonly type: 'draw-encounter';
      readonly tableId: string;
      readonly coordinate: HexCoordinate | null;
    }
  | {
      readonly type: 'change-favor';
      readonly changeId: string;
      readonly characterId: CharacterId;
      readonly deityId: DeityId;
      readonly amount: number;
    }
  | {
      readonly type: 'change-fatigue';
      readonly characterId: CharacterId;
      readonly amount: number;
      readonly reason: string;
    }
  | { readonly type: 'pass-world-rounds'; readonly rounds: number; readonly reason: string }
  | { readonly type: 'withdraw-from-combat' };

export type CampaignOwnEvent =
  | { readonly type: 'proposal-made'; readonly proposal: CampaignProposal }
  | {
      readonly type: 'proposal-voted';
      readonly proposalId: string;
      readonly playerId: HumanPlayerId;
      readonly vote: ProposalVote;
      /** Whether it can be carried out now. */
      readonly isApproved: boolean;
    }
  | {
      readonly type: 'proposal-ended';
      readonly proposalId: string;
      /** `outdated`: what was voted on is no longer possible, or no longer the same. */
      readonly reason: 'carried-out' | 'withdrawn' | 'outdated';
    };

/** Facts of every system, unchanged. */
export type CampaignEvent =
  | SessionEvent
  | IntegrationEvent
  | CombatEvent
  | ConstructionEvent
  | EncounterSystemEvent
  | EffectsEvent
  | DivineEvent
  | CampaignOwnEvent;

export type CampaignOwnRefusalReason =
  /** Because of an effect or their condition. */
  | 'character-cannot-act'
  | 'character-cannot-move'
  | 'not-in-combat'
  | 'combat-in-progress'
  /** Nobody asked the players, or they were asked about something else. */
  | 'approval-required'
  /** They were asked, and not enough of them have agreed. */
  | 'approval-pending'
  | 'approval-not-needed'
  | 'proposal-not-possible'
  | 'already-proposed'
  | 'unknown-proposal'
  | 'not-a-voter'
  | 'already-voted'
  | 'not-the-proposer';

export type CampaignRefusal =
  | SessionRefusal
  | CombatRefusal
  | ConstructionRefusal
  | EncounterRefusal
  | EffectsRefusal
  | DivineRefusal
  | { readonly ok: false; readonly reason: CampaignOwnRefusalReason };

export interface CampaignSuccess {
  readonly ok: true;
  readonly campaign: CampaignState;
  /** What happened, in order: first the command, then the reactions to it. */
  readonly events: readonly CampaignEvent[];
  /** What systems asked of each other, in the order in which it was carried out. */
  readonly requests: readonly IntegrationRequest[];
}

/** A new campaign, or why nothing changed. The given campaign never changes. */
export type CampaignTransition = CampaignSuccess | CampaignRefusal;
