import type { CampaignPolicies, CampaignRules } from '@mortal-odyssey/game-core';

/**
 * PROVISIONAL. The Game Design Document leaves every one of these decisions open. They are what the
 * diagnostic campaign uses so that it can be played, not decisions about the game.
 */
export const PROVISIONAL_CAMPAIGN_POLICIES: CampaignPolicies = {
  approvals: {
    // Section 04 only decides about new settlement buildings and the temple.
    upgrades: 'majority',
    fieldStructures: 'none',
    otherDemolitions: 'majority',
  },
  // How players are invited and agree is open. This lets anyone take everyone along.
  encounterConsent: 'whole-party',
  // How combat time becomes world time is open.
  worldRoundsPerCombat: 0,
  // Section 12: whoever is incapacitated "can recover afterward at the base". How they get there is open.
  incapacitated: 'return-to-settlement',
  recovery: {
    reach: 0,
    // Capabilities of `BUILDINGS`, and the names that `RECOVERY_PROCEDURES` uses for them.
    facilities: { 'field-rest': 'camp', 'medical-care': 'medical-center' },
    settlementFacilities: ['settlement'],
    stabilization: { stabilize: 'stabilize' },
  },
};

/** PROVISIONAL, for the same reason. The recipes were written for costs that are rounded up. */
export const PROVISIONAL_CONSTRUCTION_SETTINGS: Omit<CampaignRules['construction'], 'catalog'> = {
  fieldReach: 1,
  costRounding: 'up',
  cancelReturnPercent: 50,
};

/** PROVISIONAL: what it costs to accept a quest and to claim a reward. */
export const PROVISIONAL_ENCOUNTER_ACTION_COSTS: CampaignRules['encounters']['actionCosts'] = {
  acceptQuest: 0,
  claimReward: 0,
};

/** PROVISIONAL: what handling items costs, and how far everyone sees. */
export const PROVISIONAL_SESSION_SETTINGS: Pick<
  CampaignRules['session'],
  'actionCosts' | 'sightRadius'
> = {
  actionCosts: { collect: 1, exchange: 0, storage: 0, equipment: 0 },
  sightRadius: 1,
};
