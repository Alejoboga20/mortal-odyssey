import {
  hexesInRadius,
  hexKey,
  type CampaignSanctuary,
  type ConstructionSite,
  type HexCoordinate,
  type HexTile,
  type ItemCache,
  type ItemDefinition,
  type ItemEntry,
  type ProfessionId,
} from '@mortal-odyssey/game-core';

/*
 * DIAGNOSTIC: the scenario of the Gameplay Sandbox and of the integration tests. It puts the reference
 * content of every system on one small board. Not a campaign, not a map, and no precedent for either.
 */

const stack = (itemId: string, quantity: number): ItemEntry => ({
  kind: 'stack',
  itemId,
  quantity,
});

/** The only equipment of the reference content with modifiers: one for a check, one for an attack. */
export const DIAGNOSTIC_BRACERS: ItemDefinition = {
  id: 'diagnostic-bracers',
  category: 'accessory',
  name: 'Diagnostic bracers',
  description: 'Steady hands, for building and for fighting.',
  stackLimit: null,
  equipmentSlots: ['accessory'],
  modifiers: [
    { kind: 'skill', id: 'engineering', amount: 1 },
    { kind: 'skill', id: 'melee', amount: 1 },
  ],
};

const SETTLEMENT: HexCoordinate = { q: 0, r: 0 };
const FORESTS = ['-1,2', '-2,2', '0,3', '-3,3'];
/** A river from north to south. Its bridge is an encounter, and others can be built. */
const RIVER_COLUMN = 2;

const tile = (coordinate: HexCoordinate): HexTile => {
  const isRiver = coordinate.q === RIVER_COLUMN;
  const isForest = FORESTS.includes(hexKey(coordinate));
  return {
    coordinate,
    terrainId: isRiver ? 'water' : isForest ? 'forest' : 'plains',
    elevation: 0,
    traversable: !isRiver,
    movementCost: isForest ? 2 : 1,
  };
};

interface DiagnosticHero {
  readonly id: string;
  readonly name: string;
  readonly professionId: ProfessionId;
  readonly items: readonly ItemEntry[];
  readonly drachmas: number;
}

const HEROES: readonly DiagnosticHero[] = [
  {
    id: 'character-1',
    name: 'Daidala',
    professionId: 'engineer',
    items: [
      { kind: 'instance', itemId: 'diagnostic-bracers', instanceId: 'bracers-1' },
      stack('wood', 10),
      stack('textiles', 4),
    ],
    drachmas: 40,
  },
  {
    id: 'character-2',
    name: 'Iason',
    professionId: 'physician',
    items: [stack('herbs', 6), stack('textiles', 4)],
    drachmas: 10,
  },
  {
    id: 'character-3',
    name: 'Kleon',
    professionId: 'soldier',
    items: [
      { kind: 'instance', itemId: 'bronze-sword', instanceId: 'sword-1' },
      { kind: 'instance', itemId: 'round-shield', instanceId: 'shield-1' },
    ],
    drachmas: 10,
  },
  {
    id: 'character-4',
    name: 'Theano',
    professionId: 'priest',
    items: [stack('metal', 6)],
    drachmas: 40,
  },
];

const SITES: readonly ConstructionSite[] = [
  { id: 'acropolis', categories: ['temple'] },
  { id: 'shore', categories: ['travel'] },
  { id: 'agora' },
  { id: 'gate', categories: ['defense'] },
];

const CACHES: readonly ItemCache[] = [
  {
    id: 'supplies',
    position: SETTLEMENT,
    items: [stack('stone', 60), stack('wood', 60), stack('metal', 24), stack('textiles', 12)],
  },
];

const SANCTUARIES: readonly CampaignSanctuary[] = [
  { deityId: 'zeus', coordinate: { q: -1, r: 0 } },
  { deityId: 'ares', coordinate: { q: 0, r: -2 } },
];

/** Everything of the scenario that is not a rule. The encounters are the reference placements. */
export const DIAGNOSTIC_CAMPAIGN = {
  scenarioId: 'diagnostic-campaign',
  settlement: SETTLEMENT,
  tiles: hexesInRadius(SETTLEMENT, 4).map(tile),
  heroes: HEROES,
  sites: SITES,
  caches: CACHES,
  sanctuaries: SANCTUARIES,
  items: [DIAGNOSTIC_BRACERS],
} as const;
