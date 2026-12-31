import {
  CHARACTER_DEFINITIONS,
  COMBAT_DEFINITIONS,
  CONSTRUCTION_DEFINITIONS,
  DIAGNOSTIC_CAMPAIGN,
  DIVINE_DEFINITIONS,
  EFFECTS_DEFINITIONS,
  ITEMS,
  PROVISIONAL_CAMPAIGN_POLICIES,
  PROVISIONAL_COMBAT_RULES,
  PROVISIONAL_CONSTRUCTION_SETTINGS,
  PROVISIONAL_ENCOUNTER_ACTION_COSTS,
  PROVISIONAL_SESSION_SETTINGS,
  REFERENCE_ENCOUNTER_CONTENT,
  REFERENCE_ENCOUNTER_PLACEMENTS,
} from '@mortal-odyssey/game-content';
import {
  acquireItems,
  BASIC_RESOURCES,
  createCampaign,
  createCharacter,
  createCharacterCatalog,
  createCharacterInventory,
  createCombatCatalog,
  createConstructionCatalog,
  createDivineCatalog,
  createEffectsRules,
  createEncounterCatalog,
  createHexBoard,
  createItemCatalog,
  createParty,
  distributeCharacters,
  executeCampaignCommand,
  executeCampaignDirective,
  PROVISIONAL_EQUIPMENT_SLOTS,
  PROVISIONAL_EXPLORATION_TURN_CONFIG,
  PROVISIONAL_INVENTORY_CAPACITY,
  type CampaignCommand,
  type CampaignDirective,
  type CampaignRules,
  type CampaignState,
  type CampaignSuccess,
  type CampaignTransition,
} from '@mortal-odyssey/game-core';

/*
 * The campaign of the Gameplay Sandbox. It only puts content and rules together: every number comes
 * from `game-content`, where it is marked as provisional or diagnostic.
 */

const characters = createCharacterCatalog(CHARACTER_DEFINITIONS);
const items = createItemCatalog(
  [...BASIC_RESOURCES, ...ITEMS, ...DIAGNOSTIC_CAMPAIGN.items],
  PROVISIONAL_EQUIPMENT_SLOTS,
);
const catalogs = { characters, items };

export const GAMEPLAY_RULES: CampaignRules = {
  session: {
    ...catalogs,
    ...PROVISIONAL_SESSION_SETTINGS,
    carryingCapacity: PROVISIONAL_INVENTORY_CAPACITY,
    turn: PROVISIONAL_EXPLORATION_TURN_CONFIG,
  },
  combat: { catalog: createCombatCatalog(COMBAT_DEFINITIONS), rules: PROVISIONAL_COMBAT_RULES },
  construction: {
    ...PROVISIONAL_CONSTRUCTION_SETTINGS,
    catalog: createConstructionCatalog(
      { ...CONSTRUCTION_DEFINITIONS, sites: DIAGNOSTIC_CAMPAIGN.sites },
      catalogs,
    ),
  },
  encounters: {
    catalog: createEncounterCatalog(REFERENCE_ENCOUNTER_CONTENT, catalogs),
    actionCosts: PROVISIONAL_ENCOUNTER_ACTION_COSTS,
  },
  effects: createEffectsRules(EFFECTS_DEFINITIONS, catalogs),
  divine: createDivineCatalog(DIVINE_DEFINITIONS, catalogs),
  policies: PROVISIONAL_CAMPAIGN_POLICIES,
  sanctuaries: DIAGNOSTIC_CAMPAIGN.sanctuaries,
};

export const DEFAULT_SEED = 'gameplay sandbox';
export const PLAYER_COUNTS = [1, 2, 3, 4] as const;
export type PlayerCount = (typeof PLAYER_COUNTS)[number];

export interface GameplaySetup {
  readonly seed: string;
  /** Human players. There are always four characters. */
  readonly players: PlayerCount;
}

export function startCampaign({ seed, players }: GameplaySetup): CampaignSuccess {
  const { heroes, tiles, settlement, caches, scenarioId } = DIAGNOSTIC_CAMPAIGN;
  const ids = heroes.map(({ id }) => id);
  const playerIds = Array.from({ length: players }, (_, index) => `player-${index + 1}`);
  const limits = { catalog: items, capacity: PROVISIONAL_INVENTORY_CAPACITY };
  return createCampaign(
    {
      session: {
        scenarioId,
        seed,
        settlement,
        caches,
        party: createParty(
          characters,
          heroes.map(({ id, name, professionId }) =>
            createCharacter(characters, { id, name, professionId }),
          ),
        ),
        ownership: distributeCharacters(ids, playerIds),
        board: createHexBoard(tiles),
        positions: Object.fromEntries(ids.map((id) => [id, settlement])),
        inventories: Object.fromEntries(
          heroes.map(({ id, items: carried, drachmas }) => {
            const empty = createCharacterInventory(id);
            const { inventory } = acquireItems(empty, carried, limits, 'all-or-nothing');
            return [id, { ...inventory, drachmas }];
          }),
        ),
      },
      encounters: REFERENCE_ENCOUNTER_PLACEMENTS,
    },
    GAMEPLAY_RULES,
  );
}

/** What was done, to do it again. The revision is part of it, because an old one is refused. */
export type Step =
  | {
      readonly kind: 'command';
      readonly command: CampaignCommand;
      readonly playerId: string;
      readonly expectedRevision: number;
    }
  | { readonly kind: 'directive'; readonly directive: CampaignDirective };

export const carryOut = (campaign: CampaignState, step: Step): CampaignTransition =>
  step.kind === 'command'
    ? executeCampaignCommand(campaign, step.command, step, GAMEPLAY_RULES)
    : executeCampaignDirective(campaign, step.directive, GAMEPLAY_RULES);

/** Whoever plays the character of a command. For commands about nobody, whoever is asked. */
export function playerOf(
  { session: { ownership } }: CampaignState,
  { command }: CampaignCommand,
  fallback: string,
): string {
  const characterId =
    'characterId' in command
      ? command.characterId
      : 'performerId' in command
        ? command.performerId
        : 'operation' in command
          ? command.operation.characterId
          : null;
  return (characterId !== null && ownership.owners[characterId]) || fallback;
}
