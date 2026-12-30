import type { QuestDefinition } from '@mortal-odyssey/game-core';

/*
 * REFERENCE CONTENT, like the encounters: invented stories, and PROVISIONAL numbers. The buildings are
 * examples of what construction could report, not a list of what a settlement can have.
 */

const building = (definitionId: string) =>
  ({ kind: 'building', definitionId, minimumLevel: 1 }) as const;

/** Optional, with finite materials. Begins when the traveler tells about it. */
const TIMBER: QuestDefinition = {
  id: 'diagnostic-timber-for-the-bridge',
  line: 'side',
  title: 'Timber for the bridge',
  description: 'The people on the other bank have waited long enough.',
  tags: ['preparation'],
  prerequisites: [],
  activation: 'consequence',
  objectives: [
    {
      id: 'cross-the-river',
      title: 'Make a way across the river',
      description: 'Repair the bridge, or find another way.',
      after: [],
      goal: {
        kind: 'requirements',
        requirements: [
          { kind: 'encounter', definitionId: 'diagnostic-bridge', outcomeIds: null, count: 1 },
        ],
        keep: 'once',
      },
    },
  ],
  routes: [['cross-the-river']],
  deadlineRounds: null,
  milestones: [{ id: 'diagnostic-river-crossed', objectiveId: null }],
  rewards: [
    {
      id: 'thanks',
      items: [
        { itemId: 'stone', quantity: 6 },
        { itemId: 'textiles', quantity: 4 },
      ],
      drachmas: 10,
    },
  ],
  onSuccess: [],
  onFailure: [],
};

/** The milestone of the main line needs a building, whoever builds it and whenever. */
const EXPEDITION: QuestDefinition = {
  id: 'diagnostic-expedition',
  line: 'main',
  title: 'A ship for the island',
  description: 'Nobody reaches the island without a harbor.',
  tags: ['expedition'],
  prerequisites: [],
  activation: 'automatic',
  objectives: [
    {
      id: 'harbor',
      title: 'Complete a harbor',
      description: 'It has to stand when the ship leaves.',
      after: [],
      goal: {
        kind: 'requirements',
        requirements: [building('harbor')],
        keep: 'while-met',
      },
    },
    {
      id: 'assemble',
      title: 'Assemble at the settlement',
      description: 'All four characters.',
      after: [{ objectiveId: 'harbor', status: 'completed' }],
      goal: {
        kind: 'requirements',
        requirements: [
          { kind: 'characters-near', coordinate: { q: 0, r: 0 }, radius: 0, minimum: 4 },
        ],
        keep: 'once',
      },
    },
  ],
  routes: [['harbor', 'assemble']],
  deadlineRounds: null,
  milestones: [{ id: 'diagnostic-ship-departs', objectiveId: null }],
  rewards: [],
  onSuccess: [],
  onFailure: [],
};

/** A deadline of this quest alone. Its failure changes the story instead of ending it. */
const DEFENSE: QuestDefinition = {
  id: 'diagnostic-village-defense',
  line: 'side',
  title: 'Before the raiders come',
  description: 'The village needs a wall, and it needs it soon.',
  tags: ['defense'],
  prerequisites: [
    { kind: 'quest', questId: 'diagnostic-timber-for-the-bridge', status: 'completed' },
  ],
  activation: 'accept',
  objectives: [
    {
      id: 'wall',
      title: 'Complete a defensive wall',
      description: 'Anything that slows them down.',
      after: [],
      goal: {
        kind: 'requirements',
        requirements: [building('defensive-wall')],
        keep: 'once',
      },
    },
  ],
  routes: [['wall']],
  deadlineRounds: 5,
  milestones: [{ id: 'diagnostic-village-safe', objectiveId: null }],
  rewards: [{ id: 'gratitude', items: [{ itemId: 'herbs', quantity: 5 }], drachmas: 0 }],
  onSuccess: [],
  onFailure: [{ kind: 'activate-quest', questId: 'diagnostic-shelter-the-refugees' }],
};

/** The alternative after the raid. */
const REFUGEES: QuestDefinition = {
  id: 'diagnostic-shelter-the-refugees',
  line: 'side',
  title: 'Shelter the refugees',
  description: 'The village is lost, but not its people.',
  tags: ['recovery'],
  prerequisites: [],
  activation: 'consequence',
  objectives: [
    {
      id: 'supplies',
      title: 'Gather supplies',
      description: 'Textiles, carried by the party.',
      after: [],
      goal: {
        kind: 'requirements',
        requirements: [
          { kind: 'items', holder: 'party', items: [{ itemId: 'textiles', quantity: 2 }] },
        ],
        keep: 'once',
      },
    },
  ],
  routes: [['supplies']],
  deadlineRounds: null,
  milestones: [],
  rewards: [],
  onSuccess: [],
  onFailure: [],
};

export const REFERENCE_QUESTS: readonly QuestDefinition[] = [TIMBER, EXPEDITION, DEFENSE, REFUGEES];
