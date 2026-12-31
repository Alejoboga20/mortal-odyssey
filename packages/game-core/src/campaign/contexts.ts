import { hexDistance, hexEquals } from '../board/index.js';
import type { CharacterId } from '../characters/index.js';
import type { CombatContext } from '../combat/index.js';
import {
  constructionFacilities,
  type ConstructionCommand,
  type ConstructionContext,
  type ConstructionRules,
} from '../construction/index.js';
import {
  divineCostMultiplier,
  divineModifiers,
  type DivineCostCategory,
  type DivinePlace,
} from '../divine/index.js';
import {
  createEffectProvider,
  createEffectsModifierProvider,
  type EffectsContext,
  type RecoveryAccess,
} from '../effects/index.js';
import type { EncounterContext } from '../encounters/index.js';
import type { EffectProvider } from '../integration/index.js';
import type { SessionRules } from '../session/index.js';
import { ofCharacter } from '../session/transitions.js';
import type { CampaignRules, CampaignState } from './types.js';

/*
 * What each system has to be told about the others. All of it is calculated from one campaign and is
 * a snapshot: ask again after every change.
 */

/**
 * The rules of the session with the modifiers of now. Equipment is added by the session itself.
 * Effects supply everything with a duration, and the gods only what lasts as long as a state, so
 * each contribution counts once.
 */
export function campaignSessionRules(
  { effects, divine }: CampaignState,
  rules: CampaignRules,
): SessionRules {
  const ofEffects = createEffectsModifierProvider(effects, rules.effects);
  const ofGods = divineModifiers(divine, rules.divine);
  return {
    ...rules.session,
    modifiersOf: (characterId) => [...ofEffects(characterId), ...ofGods(characterId)],
  };
}

export const campaignEffectsOn = (
  { effects }: CampaignState,
  rules: CampaignRules,
): EffectProvider => createEffectProvider(effects, rules.effects);

export const campaignCombatContext = (
  campaign: CampaignState,
  rules: CampaignRules,
): CombatContext => ({
  ...rules.combat,
  session: campaignSessionRules(campaign, rules),
  effects: campaignEffectsOn(campaign, rules),
});

/** The combat that effects and events belong to now, if there is one. */
export const campaignEffectsContext = ({ combat }: CampaignState): EffectsContext =>
  combat ? { combat: { combatId: combat.combatId, clock: combat.turns.clock } } : {};

export const campaignConstructionRules = (
  campaign: CampaignState,
  rules: CampaignRules,
): ConstructionRules => ({
  ...rules.construction,
  session: campaignSessionRules(campaign, rules),
});

/**
 * @param category Of the cost, for what the gods change about it.
 * @param approvedDemolitionId Null unless this very demolition was approved.
 */
export function campaignConstructionContext(
  { session, divine }: CampaignState,
  characterId: CharacterId,
  category: DivineCostCategory,
  rules: CampaignRules,
  approvedDemolitionId: string | null = null,
): ConstructionContext {
  const { sources } = divineCostMultiplier(divine, session, rules.divine, {
    category,
    characterId,
  });
  return {
    facilities: [],
    costMultipliers: sources.flatMap(({ id, percent }, index) =>
      (['materials', 'drachmas'] as const).map((target) => ({
        id: `${id}:${index}:${target}`,
        target,
        percent,
      })),
    ),
    // Crafting needs no vote. For everything else, the coordinator asks for the approval of the
    // operation itself before the construction system hears of it, whatever pays for it.
    storageSpendingApproved: true,
    approvedDemolitionId,
  };
}

/** Internal. */
export function costCategoryOf(
  { construction: { projects } }: CampaignState,
  command: ConstructionCommand,
): DivineCostCategory {
  if (command.type === 'start-crafting') return 'crafting';
  if (command.type !== 'work-on-project') return 'construction';
  const project = projects.find(({ projectId }) => projectId === command.projectId);
  return project?.task.kind === 'crafting' ? 'crafting' : 'construction';
}

/** @param actorId Who acts in an encounter. Null for reactions, in which nobody chooses. */
export function campaignEncounterContext(
  campaign: CampaignState,
  rules: CampaignRules,
  actorId: CharacterId | null = null,
): EncounterContext {
  const { construction, session } = campaign;
  const { owners } = session.ownership;
  const isAuthorized = (id: CharacterId) =>
    rules.policies.encounterConsent === 'whole-party' ||
    (actorId !== null && owners[id] === owners[actorId]);
  return {
    catalog: rules.encounters.catalog,
    actionCosts: rules.encounters.actionCosts,
    rules: campaignSessionRules(campaign, rules),
    world: {
      buildings: construction.buildings,
      facts: rules.factsOf?.(campaign) ?? [],
      authorizedCharacterIds:
        actorId === null ? [] : session.party.characters.map(({ id }) => id).filter(isAuthorized),
      effectsOn: campaignEffectsOn(campaign, rules),
    },
  };
}

/** Where a character can worship: the temple of the settlement, and the sanctuaries of the map. */
export function campaignDivinePlaces(
  { session, divine }: CampaignState,
  characterId: CharacterId,
  { sanctuaries }: CampaignRules,
): readonly DivinePlace[] {
  const position = ofCharacter(session.positions, characterId);
  return [
    ...(divine.temple && hexEquals(position, session.settlement)
      ? [{ kind: 'temple', deityId: divine.temple.deityId } as const]
      : []),
    ...sanctuaries
      .filter(({ coordinate }) => hexEquals(coordinate, position))
      .map(({ deityId }) => ({ kind: 'sanctuary', deityId }) as const),
  ];
}

/** The facilities for recovery where a character is. */
export function campaignRecoveryFacilities(
  campaign: CampaignState,
  characterId: CharacterId,
  rules: CampaignRules,
): readonly string[] {
  const { session, construction } = campaign;
  const { facilities, settlementFacilities } = rules.policies.recovery;
  const capabilities = constructionFacilities(
    construction,
    session,
    characterId,
    campaignConstructionRules(campaign, rules),
    { facilities: [] },
  );
  const isAtSettlement = hexEquals(ofCharacter(session.positions, characterId), session.settlement);
  return [
    ...new Set([
      ...(isAtSettlement ? settlementFacilities : []),
      ...[...capabilities].flatMap((capability) =>
        Object.hasOwn(facilities, capability) ? [facilities[capability] ?? ''] : [],
      ),
    ]),
  ];
}

/** Internal. Unknown characters are out of reach, and the effects system refuses them. */
export function campaignRecoveryAccess(
  campaign: CampaignState,
  { performerId, patientId }: { readonly performerId: string; readonly patientId: string },
  rules: CampaignRules,
): RecoveryAccess {
  const { positions } = campaign.session;
  if (!Object.hasOwn(positions, performerId) || !Object.hasOwn(positions, patientId)) {
    return { inReach: false, facilities: [] };
  }
  const distance = hexDistance(
    ofCharacter(positions, performerId),
    ofCharacter(positions, patientId),
  );
  return {
    inReach: distance <= rules.policies.recovery.reach,
    facilities: campaignRecoveryFacilities(campaign, performerId, rules),
  };
}
