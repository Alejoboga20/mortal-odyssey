import {
  applyCombatRequest,
  refreshCombat,
  startCombat,
  type CombatContext,
  type CombatEvent,
} from '../combat/index.js';
import { enemyWrathRequests, reactToDivineEvent } from '../divine/index.js';
import { applyEffectsRequest, performRecovery, reactToEffectsEvent } from '../effects/index.js';
import { handleEncounterEvent, updateEncounters } from '../encounters/index.js';
import type {
  ChangeHealthRequest,
  CombatEndedEvent,
  IntegrationEvent,
  IntegrationRequest,
  StartCombatRequest,
} from '../integration/index.js';
import {
  applySessionRequest,
  changeHealth,
  passWorldRounds,
  raisePartyLevel,
  relocateCharacter,
  resumeSession,
  setSessionEligibility,
  suspendSession,
  type GameSession,
  type SessionEvent,
  type SessionTransition,
} from '../session/index.js';
import {
  campaignCombatContext,
  campaignEffectsContext,
  campaignEffectsOn,
  campaignEncounterContext,
  campaignRecoveryAccess,
  campaignSessionRules,
} from './contexts.js';
import { isProposalCurrent } from './proposals.js';
import type {
  CampaignEvent,
  CampaignOwnEvent,
  CampaignRefusal,
  CampaignRules,
  CampaignState,
  CampaignSuccess,
} from './types.js';

/** Far more than any content needs. Reaching it means that two systems answer each other forever. */
export const DEFAULT_MAXIMUM_REACTIONS = 2_000;

/** The systems whose state has the name of its place in the campaign. */
type SystemKey = 'construction' | 'encounters' | 'effects' | 'divine';

type SharedEvent = SessionEvent | IntegrationEvent;

type Work =
  | { readonly kind: 'request'; readonly request: IntegrationRequest }
  | { readonly kind: 'event'; readonly event: CampaignEvent };

type StabilizationEvent = Extract<CombatEvent, { readonly type: 'stabilization-attempted' }>;

/**
 * Internal. One command or directive while it is carried out: the only thing of the coordinator that
 * changes. All states in it are immutable, so forgetting it undoes everything.
 *
 * What the systems ask and report waits in one queue, first in, first out. The requests of a result
 * come before its events. When the queue is empty, whoever fell or recovered is noticed, which can
 * fill it again. The transaction is over when nothing is left.
 */
export class CampaignTransaction {
  campaign: CampaignState;
  readonly rules: CampaignRules;
  /** Numbers recoveries, which need an identifier of their own. */
  readonly #startRevision: number;
  readonly #events: CampaignEvent[] = [];
  readonly #requests: IntegrationRequest[] = [];
  readonly #queue: Work[] = [];
  #reactions = 0;
  #recoveries = 0;

  constructor(campaign: CampaignState, rules: CampaignRules) {
    this.campaign = campaign;
    this.rules = rules;
    this.#startRevision = campaign.session.revision;
  }

  get sessionRules() {
    return campaignSessionRules(this.campaign, this.rules);
  }

  get combatContext(): CombatContext {
    return campaignCombatContext(this.campaign, this.rules);
  }

  /** Different for every recovery of a campaign, because revisions never repeat. */
  nextRecoveryId(): string {
    this.#recoveries += 1;
    return `recovery:${this.#startRevision}:${this.#recoveries}`;
  }

  /** Keeps what a system returned, and takes its requests and events. */
  keep<Key extends SystemKey>(
    key: Key,
    result: {
      readonly session: GameSession;
      readonly state: CampaignState[Key];
      readonly events: readonly CampaignEvent[];
      readonly requests: readonly IntegrationRequest[];
    },
  ): void {
    this.campaign = { ...this.campaign, session: result.session, [key]: result.state };
    this.take(result.requests, result.events);
  }

  keepCombat(result: {
    readonly session: GameSession;
    readonly state: NonNullable<CampaignState['combat']>;
    readonly events: readonly CampaignEvent[];
    readonly requests: readonly IntegrationRequest[];
  }): void {
    this.campaign = { ...this.campaign, session: result.session, combat: result.state };
    this.take(result.requests, result.events);
  }

  keepSession({
    session,
    events,
  }: {
    readonly session: GameSession;
    readonly events: readonly CampaignEvent[];
  }): void {
    this.campaign = { ...this.campaign, session };
    this.take([], events);
  }

  /** Changes what the coordinator owns. */
  keepOwn(
    change: Partial<Pick<CampaignState, 'proposals' | 'proposalCount'>>,
    event: CampaignOwnEvent,
  ): void {
    this.campaign = { ...this.campaign, ...change };
    this.take([], [event]);
  }

  /** Events are facts at once. Requests are recorded when they are carried out. */
  take(requests: readonly IntegrationRequest[], events: readonly CampaignEvent[]): void {
    this.#events.push(...events);
    this.#queue.push(
      ...requests.map((request): Work => ({ kind: 'request', request })),
      ...events.map((event): Work => ({ kind: 'event', event })),
    );
  }

  /**
   * Carries out everything that follows, or tells which part of it was refused. Then nothing of the
   * command may remain.
   *
   * @throws RangeError when content is wrong, such as an unknown effect, or when it never ends.
   */
  finish(): CampaignSuccess | CampaignRefusal {
    do {
      for (let work = this.#queue.shift(); work; work = this.#queue.shift()) {
        this.#count(work);
        const refusal =
          work.kind === 'request' ? this.#carryOut(work.request) : this.#react(work.event);
        if (refusal) return refusal;
      }
      const refusal = this.#settle();
      if (refusal) return refusal;
    } while (this.#queue.length > 0);
    return { ok: true, campaign: this.campaign, events: this.#events, requests: this.#requests };
  }

  /** Discoveries and quests that follow from the states, without an event that says so. */
  updateEncounters(): void {
    const { encounters, session } = this.campaign;
    const context = campaignEncounterContext(this.campaign, this.rules);
    this.keep('encounters', updateEncounters(encounters, session, context));
  }

  #count(work: Work): void {
    this.#reactions += 1;
    const { maximumReactions = DEFAULT_MAXIMUM_REACTIONS } = this.rules;
    if (this.#reactions <= maximumReactions) return;
    const next = [work, ...this.#queue].slice(0, 8).map(describeWork).join(', ');
    throw new RangeError(
      `More than ${maximumReactions} reactions to one command. Still waiting: ${next}`,
    );
  }

  /** Each request has exactly one owner. */
  #carryOut(request: IntegrationRequest): CampaignRefusal | null {
    this.#requests.push(request);
    const { campaign, rules } = this;
    const { session, effects } = campaign;
    switch (request.type) {
      case 'apply-effect':
      case 'remove-effects':
        this.keep(
          'effects',
          applyEffectsRequest(
            effects,
            session,
            request,
            rules.effects,
            campaignEffectsContext(campaign),
          ),
        );
        return null;
      case 'change-health':
        if (request.subject.kind === 'enemy') return this.#changeEnemyHealth(request);
        this.keepSession(applySessionRequest(session, request, this.sessionRules));
        return null;
      case 'change-traversal':
      case 'end-traversal-changes':
        this.keepSession(applySessionRequest(session, request, this.sessionRules));
        return null;
      case 'start-combat':
        return this.#startCombat(request);
      default:
        throw new RangeError(`Unknown request ${JSON.stringify(request satisfies never)}`);
    }
  }

  #changeEnemyHealth(request: ChangeHealthRequest): CampaignRefusal | null {
    const { session, combat, effects } = this.campaign;
    const { subject } = request;
    // The last tick of an effect can arrive when its combat is already over.
    if (subject.kind === 'enemy' && effects.endedCombatIds.includes(subject.combatId)) return null;
    if (!combat) throw new RangeError('The health of an enemy needs the combat of that enemy');
    const result = applyCombatRequest(session, combat, request, this.combatContext);
    if (!result.ok) return result;
    this.keepCombat(result);
    return null;
  }

  #startCombat(request: StartCombatRequest): CampaignRefusal | null {
    const { campaign, rules } = this;
    if (campaign.combat) return { ok: false, reason: 'combat-in-progress' };
    const suspended = suspendSession(campaign.session, request.combatId);
    if (!suspended.ok) return suspended;
    this.keepSession(suspended);
    const started = startCombat(this.campaign.session, request, this.combatContext);
    if (!started.ok) return started;
    this.take(enemyWrathRequests(campaign.divine, campaign.session, rules.divine, request), []);
    this.keepCombat(started);
    return null;
  }

  /** The order of the systems for one event: effects, the coordinator, gods, encounters. */
  #react(event: CampaignEvent): CampaignRefusal | null {
    if (event.type === 'stabilization-attempted') return this.#stabilize(event);
    if (!isShared(event)) return null;
    const { rules } = this;
    this.keep(
      'effects',
      reactToEffectsEvent(
        this.campaign.effects,
        this.campaign.session,
        event,
        rules.effects,
        this.#effectsContextOf(event),
      ),
    );
    if (event.type === 'combat-ended') {
      const refusal = this.#leaveCombat(event);
      if (refusal) return refusal;
    }
    this.keep(
      'divine',
      reactToDivineEvent(this.campaign.divine, this.campaign.session, event, rules.divine),
    );
    this.keep(
      'encounters',
      handleEncounterEvent(
        this.campaign.encounters,
        this.campaign.session,
        event,
        campaignEncounterContext(this.campaign, rules),
      ),
    );
    if (event.type === 'quest-milestone-reached' && event.line === 'main') {
      this.keepSession(
        raisePartyLevel(this.campaign.session, event.milestoneId, this.sessionRules),
      );
    }
    return null;
  }

  /** Somebody outside of the combat who falls does not fall in it. */
  #effectsContextOf(event: SharedEvent) {
    const { combat } = this.campaign;
    const isOutside =
      event.type === 'health-changed' && !combat?.characterIds.includes(event.characterId);
    return isOutside ? {} : campaignEffectsContext(this.campaign);
  }

  /** Exploration goes on before anyone hands out rewards for the combat. */
  #leaveCombat({ combatId }: CombatEndedEvent): CampaignRefusal | null {
    if (this.campaign.combat?.combatId !== combatId) return null;
    const { worldRoundsPerCombat } = this.rules.policies;
    this.campaign = { ...this.campaign, combat: null };
    const refusal = this.#keepStep(resumeSession(this.campaign.session));
    if (refusal || worldRoundsPerCombat === 0) return refusal;
    return this.#keepStep(
      passWorldRounds(this.campaign.session, worldRoundsPerCombat, `combat:${combatId}`),
    );
  }

  #keepStep(transition: SessionTransition): CampaignRefusal | null {
    if (!transition.ok) return transition;
    this.keepSession(transition);
    return null;
  }

  /** Combat has checked the range and taken the points. The rest is a recovery like any other. */
  #stabilize({ abilityId, characterId, targetId }: StabilizationEvent): CampaignRefusal | null {
    const { effects, session } = this.campaign;
    const { stabilization } = this.rules.policies.recovery;
    const procedureId = Object.hasOwn(stabilization, abilityId) ? stabilization[abilityId] : null;
    if (procedureId == null) throw new RangeError(`"${abilityId}" has no recovery procedure`);
    const result = performRecovery(
      effects,
      session,
      {
        recoveryId: this.nextRecoveryId(),
        procedureId,
        performerId: characterId,
        patientId: targetId,
      },
      { ...this.#accessOf(characterId, targetId), inReach: true },
      this.rules.effects,
      this.sessionRules,
    );
    if (!result.ok) return result;
    this.keep('effects', result);
    return null;
  }

  #accessOf(performerId: string, patientId: string) {
    return campaignRecoveryAccess(this.campaign, { performerId, patientId }, this.rules);
  }

  /** What follows from the states once nobody has anything more to say. */
  #settle(): CampaignRefusal | null {
    // A modifier of the maximum may have ended.
    for (const { id: characterId } of this.campaign.session.party.characters) {
      this.keepSession(
        changeHealth(
          this.campaign.session,
          { characterId, amount: 0, reason: 'maximum-health' },
          this.sessionRules,
        ),
      );
    }
    const refusal = this.campaign.combat ? this.#refreshCombat() : this.#refreshExploration();
    if (refusal) return refusal;
    this.#dropOutdatedProposals();
    return null;
  }

  #refreshCombat(): CampaignRefusal | null {
    const { session, combat } = this.campaign;
    if (!combat) return null;
    const refreshed = refreshCombat(session, combat, this.combatContext);
    if (!refreshed.ok) return refreshed;
    this.keepCombat(refreshed);
    return null;
  }

  #refreshExploration(): CampaignRefusal | null {
    const effectsOn = campaignEffectsOn(this.campaign, this.rules);
    const conditions = this.campaign.session.party.characters.map(({ id: characterId }) => ({
      characterId,
      condition: effectsOn({ kind: 'character', characterId }).condition,
    }));
    if (this.rules.policies.incapacitated === 'return-to-settlement') {
      for (const { characterId, condition } of conditions) {
        if (condition !== 'incapacitated') continue;
        const { session } = this.campaign;
        const change = { characterId, destination: session.settlement, reason: 'incapacitated' };
        this.keepSession(relocateCharacter(session, change, this.sessionRules));
      }
    }
    return this.#keepStep(
      setSessionEligibility(
        this.campaign.session,
        conditions.map(({ characterId, condition }) => ({
          participantId: characterId,
          eligible: condition === 'able',
        })),
      ),
    );
  }

  #dropOutdatedProposals(): void {
    for (const proposal of this.campaign.proposals) {
      if (isProposalCurrent(this.campaign, proposal, this.rules)) continue;
      const { proposalId } = proposal;
      this.keepOwn(
        { proposals: this.campaign.proposals.filter((each) => each !== proposal) },
        { type: 'proposal-ended', proposalId, reason: 'outdated' },
      );
    }
  }
}

const describeWork = (work: Work): string =>
  work.kind === 'request' ? `request ${work.request.type}` : `event ${work.event.type}`;

/**
 * The events that systems tell each other. A record, so that the compiler asks about new ones. All
 * others only concern whoever shows them.
 */
const SHARED_EVENTS: Readonly<Record<SharedEvent['type'], true>> = {
  'round-started': true,
  'round-completed': true,
  'turn-started': true,
  'turn-ended': true,
  'movement-points-spent': true,
  'action-points-spent': true,
  'budgets-changed': true,
  'eligibility-changed': true,
  'turn-order-changed': true,
  'initiative-resolved': true,
  'clock-advanced': true,
  'context-suspended': true,
  'context-resumed': true,
  'character-moved': true,
  'character-relocated': true,
  'tiles-discovered': true,
  'traversal-changed': true,
  'traversal-change-ended': true,
  'items-collected': true,
  'items-given': true,
  'drachmas-given': true,
  'items-deposited': true,
  'items-withdrawn': true,
  'item-equipped': true,
  'item-unequipped': true,
  'cost-paid': true,
  'reward-delivered': true,
  'health-changed': true,
  'check-resolved': true,
  'ownership-changed': true,
  'party-level-raised': true,
  'combat-ended': true,
  'building-completed': true,
  'building-demolished': true,
  'quest-milestone-reached': true,
};

const isShared = (event: CampaignEvent): event is SharedEvent =>
  Object.hasOwn(SHARED_EVENTS, event.type);
