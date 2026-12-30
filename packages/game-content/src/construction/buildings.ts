import {
  PROVISIONAL_D20_OUTCOME_POLICY,
  type BuildingDefinition,
  type BuildingLevel,
  type ConstructionMaterial,
} from '@mortal-odyssey/game-core';

const of = (itemId: string, quantity: number): ConstructionMaterial => ({ itemId, quantity });

const PLACEHOLDER = {
  balance: 'provisional',
  notes: 'Purpose: GDD sections 03 and 11. All numbers: placeholder.',
} as const;

/**
 * What the reference buildings share. A failure keeps the project and costs more work, so no roll
 * takes a building away from a campaign.
 */
const REFERENCE_PLAN = {
  work: { sessions: 3, actionPoints: 1, sessionsPerRound: 1 },
  skillId: 'engineering',
  difficulty: 12,
  policy: PROVISIONAL_D20_OUTCOME_POLICY,
  facilities: [],
  affinities: [{ professionId: 'engineer', materialPercent: 80 }],
  essential: false,
  outcomes: {
    'critical-success': { result: { kind: 'complete' }, returnedPercent: 25 },
    success: { result: { kind: 'complete' } },
    'partial-success': { result: { kind: 'continue', sessions: 1 } },
    failure: { result: { kind: 'continue', sessions: 2 } },
    'critical-failure': { result: { kind: 'continue', sessions: 3 } },
  },
} as const satisfies Partial<BuildingLevel>;

/** Structures of the field are built in one go. */
const FIELD_PLAN = {
  ...REFERENCE_PLAN,
  work: { sessions: 1, actionPoints: 1, sessionsPerRound: null },
  difficulty: 10,
  outcomes: {
    'critical-success': { result: { kind: 'complete' }, returnedPercent: 25 },
    success: { result: { kind: 'complete' } },
    'partial-success': { result: { kind: 'continue', sessions: 1 } },
    failure: { result: { kind: 'end', reattempt: true }, returnedPercent: 50 },
    'critical-failure': { result: { kind: 'end', reattempt: true } },
  },
} as const satisfies Partial<BuildingLevel>;

const temple = (id: string, name: string, assetId: string): BuildingDefinition => ({
  id,
  name,
  category: 'temple',
  placement: 'settlement',
  demolition: { actionPoints: 1 },
  levels: [
    {
      ...REFERENCE_PLAN,
      cost: { materials: [of('stone', 12), of('wood', 6)], drachmas: 10 },
      capabilities: ['religious-services'],
      assetId,
    },
  ],
  metadata: PLACEHOLDER,
});

/**
 * Reference buildings, not the roster of a campaign. PROVISIONAL: every number, level and capability
 * identifier. The god of a temple follows from its `id`, which the divine system reads.
 */
export const BUILDINGS: readonly BuildingDefinition[] = [
  {
    id: 'forge',
    name: 'Forge',
    category: 'service',
    placement: 'settlement',
    demolition: { actionPoints: 1 },
    levels: [
      {
        ...REFERENCE_PLAN,
        cost: { materials: [of('stone', 8), of('wood', 6), of('metal', 2)] },
        capabilities: ['forge'],
      },
    ],
    metadata: PLACEHOLDER,
  },
  {
    id: 'clinic',
    name: 'Clinic',
    category: 'service',
    placement: 'settlement',
    demolition: { actionPoints: 1 },
    levels: [
      {
        ...REFERENCE_PLAN,
        cost: { materials: [of('wood', 8), of('textiles', 4), of('herbs', 4)] },
        capabilities: ['medical-care'],
      },
    ],
    metadata: PLACEHOLDER,
  },
  {
    id: 'harbor',
    name: 'Harbor',
    category: 'travel',
    placement: 'settlement',
    demolition: { actionPoints: 1 },
    levels: [
      {
        ...REFERENCE_PLAN,
        cost: { materials: [of('wood', 16), of('stone', 8), of('metal', 4)] },
        capabilities: ['maritime-travel'],
      },
    ],
    metadata: PLACEHOLDER,
  },
  {
    id: 'defensive-wall',
    name: 'Defensive wall',
    category: 'defense',
    placement: 'settlement',
    demolition: { actionPoints: 1 },
    // The progression is the example of GDD section 11.
    levels: [
      {
        ...REFERENCE_PLAN,
        name: 'Palisade',
        cost: { materials: [of('wood', 10)] },
        capabilities: ['settlement-wall'],
      },
      {
        ...REFERENCE_PLAN,
        name: 'Stone wall',
        difficulty: 14,
        cost: { materials: [of('stone', 14)] },
        capabilities: ['settlement-wall', 'stone-wall'],
      },
      {
        ...REFERENCE_PLAN,
        name: 'Fortified wall',
        difficulty: 16,
        facilities: ['forge'],
        cost: { materials: [of('stone', 14), of('metal', 6)] },
        capabilities: ['settlement-wall', 'stone-wall', 'fortified-wall'],
      },
    ],
    metadata: PLACEHOLDER,
  },
  temple('temple-of-zeus', 'Temple of Zeus', 'building-temple-zeus'),
  temple('temple-of-ares', 'Temple of Ares', 'building-temple-ares'),
  {
    id: 'field-bridge',
    name: 'Bridge',
    category: 'travel',
    placement: 'field',
    terrainIds: ['water'],
    demolition: { actionPoints: 1 },
    levels: [
      {
        ...FIELD_PLAN,
        cost: { materials: [of('wood', 6), of('textiles', 2)] },
        capabilities: [],
        traversal: { kind: 'open' },
      },
    ],
    metadata: PLACEHOLDER,
  },
  {
    id: 'field-camp',
    name: 'Camp',
    category: 'recovery',
    placement: 'field',
    demolition: { actionPoints: 1 },
    levels: [
      {
        ...FIELD_PLAN,
        skillId: 'survival',
        cost: { materials: [of('wood', 3), of('textiles', 3)] },
        capabilities: ['field-rest'],
      },
    ],
    metadata: PLACEHOLDER,
  },
];
