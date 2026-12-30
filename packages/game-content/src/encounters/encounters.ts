import {
  PROVISIONAL_D20_OUTCOME_POLICY,
  type EncounterCost,
  type EncounterDefinition,
  type EncounterOutcomeDefinition,
} from '@mortal-odyssey/game-core';

/*
 * REFERENCE CONTENT, not a campaign: it shows what encounters can do and keeps the engine honest. The
 * stories are invented. PROVISIONAL: every number (difficulties, costs, amounts, rounds, attempts,
 * distances) is a placeholder that nobody has balanced.
 */

const ONCE = { maximum: 1, afterRounds: 0 } as const;
const HERE = { kind: 'tile', radius: 0, terrainIds: null } as const;
const SEEN = { kind: 'tile', status: 'discovered', conditions: [] } as const;
/** Anyone who agreed, from wherever they are: the invitation radius is an open decision. */
const ANYONE = { minimum: 1, maximum: 4, maximumDistance: null } as const;

const RESOLVED = { kind: 'resolved' } as const;
const FAILED = { kind: 'failed' } as const;
const stage = (stageId: string) => ({ kind: 'stage', stageId }) as const;

const carried = (itemId: string, quantity: number): EncounterCost => ({
  source: 'inventory',
  items: [{ itemId, quantity }],
  drachmas: 0,
});

/** Costs nothing and changes nothing, so an encounter is never a trap. */
const withdraw = (stageId: string) =>
  ({
    id: `withdraw-from-${stageId}`,
    title: 'Withdraw',
    description: 'Leave it for now.',
    requirements: [],
    actionPoints: 0,
    cost: null,
    risks: [],
    maximumAttempts: null,
    resolution: {
      kind: 'automatic',
      outcome: {
        id: `withdrew-from-${stageId}`,
        narrative: 'You step back. It will still be here.',
        consequences: [],
        then: stage(stageId),
      },
    },
  }) as const;

/** Investigation, with all five outcomes. A failure leads to another situation. */
const INSCRIPTION: EncounterDefinition = {
  id: 'diagnostic-inscription',
  title: 'The worn inscription',
  description: 'Letters older than the road, half eaten by moss.',
  tags: ['investigation'],
  location: HERE,
  discovery: SEEN,
  availability: [],
  participants: ANYONE,
  stages: [
    {
      id: 'stone',
      description: 'Most of the text can still be read.',
      choices: [
        {
          id: 'read',
          title: 'Read the inscription',
          description: 'Compare the old letters with those you know.',
          requirements: [],
          actionPoints: 1,
          cost: null,
          risks: ['The stone is brittle.'],
          maximumAttempts: null,
          resolution: {
            kind: 'check',
            check: {
              skillId: 'research',
              attributeId: null,
              difficulty: 13,
              policy: PROVISIONAL_D20_OUTCOME_POLICY,
              situation: [
                {
                  modifier: {
                    id: 'diagnostic.old-letters',
                    source: 'profession',
                    label: 'diagnostic.old-letters',
                    value: 2,
                  },
                  professionIds: ['philosopher', 'priest'],
                },
              ],
            },
            outcomes: {
              'critical-success': {
                id: 'inscription-understood',
                narrative: 'It names a hiding place, and warns of who watches it.',
                consequences: [
                  {
                    kind: 'reveal-tiles',
                    area: {
                      origin: 'encounter',
                      coordinates: [
                        { q: 1, r: 0 },
                        { q: 2, r: 0 },
                      ],
                    },
                  },
                  { kind: 'unlock-encounter', definitionId: 'diagnostic-storehouse' },
                  {
                    kind: 'reward',
                    reward: {
                      id: 'offering',
                      recipient: 'chosen',
                      items: [],
                      drachmas: 5,
                    },
                  },
                ],
                then: RESOLVED,
              },
              success: {
                id: 'inscription-read',
                narrative: 'It names a hiding place.',
                consequences: [{ kind: 'unlock-encounter', definitionId: 'diagnostic-storehouse' }],
                then: RESOLVED,
              },
              'partial-success': {
                id: 'inscription-guessed',
                narrative: 'It names a hiding place, but reading it takes its toll on your eyes.',
                consequences: [
                  { kind: 'unlock-encounter', definitionId: 'diagnostic-storehouse' },
                  { kind: 'change-health', to: 'performer', amount: -1 },
                ],
                then: RESOLVED,
              },
              failure: {
                id: 'inscription-crumbled',
                narrative: 'The surface crumbles under your fingers. Only fragments are left.',
                consequences: [],
                then: stage('fragments'),
              },
              'critical-failure': {
                id: 'inscription-shattered',
                narrative: 'The slab breaks and falls on you.',
                consequences: [{ kind: 'change-health', to: 'performer', amount: -3 }],
                then: stage('fragments'),
              },
            },
          },
        },
        withdraw('stone'),
      ],
    },
    {
      id: 'fragments',
      description: 'Fragments cover the ground. With patience they fit together.',
      choices: [
        {
          id: 'assemble',
          title: 'Put the fragments together',
          description: 'Slow, but certain.',
          requirements: [],
          actionPoints: 2,
          cost: null,
          risks: [],
          maximumAttempts: null,
          resolution: {
            kind: 'automatic',
            outcome: {
              id: 'inscription-assembled',
              narrative: 'Piece by piece, a hiding place gets its name back.',
              consequences: [{ kind: 'unlock-encounter', definitionId: 'diagnostic-storehouse' }],
              then: RESOLVED,
            },
          },
        },
        withdraw('fragments'),
      ],
    },
  ],
  combats: [],
  repeatability: ONCE,
  deadline: null,
};

/** More than one character can carry: the rest waits on the tile. */
const STOREHOUSE: EncounterDefinition = {
  id: 'diagnostic-storehouse',
  title: 'The forgotten storehouse',
  description: 'Dry timber, stacked for a ship that was never built.',
  tags: ['treasure'],
  location: HERE,
  discovery: { kind: 'unlocked' },
  availability: [],
  participants: ANYONE,
  stages: [
    {
      id: 'door',
      description: 'The door is open.',
      choices: [
        {
          id: 'take-timber',
          title: 'Take the timber',
          description: 'What you cannot carry stays here.',
          requirements: [],
          actionPoints: 1,
          cost: null,
          risks: [],
          maximumAttempts: null,
          resolution: {
            kind: 'automatic',
            outcome: {
              id: 'timber-taken',
              narrative: 'Good wood, and more than one back can bear.',
              consequences: [
                {
                  kind: 'reward',
                  reward: {
                    id: 'timber',
                    recipient: 'chosen',
                    items: [{ itemId: 'wood', quantity: 25 }],
                    drachmas: 0,
                  },
                },
              ],
              then: RESOLVED,
            },
          },
        },
      ],
    },
  ],
  combats: [],
  repeatability: ONCE,
  deadline: null,
};

const farewell = (id: string, drachmas: number): EncounterOutcomeDefinition => ({
  id,
  narrative: 'The traveler tells you what is happening on the coast.',
  consequences: [
    { kind: 'activate-quest', questId: 'diagnostic-timber-for-the-bridge' },
    ...(drachmas > 0
      ? [
          {
            kind: 'reward',
            reward: { id, recipient: 'chosen', items: [], drachmas },
          } as const,
        ]
      : []),
  ],
  then: RESOLVED,
});

/** Negotiation, treatment or an offering: several ways to the same story. */
const TRAVELER: EncounterDefinition = {
  id: 'diagnostic-traveler',
  title: 'A wary traveler',
  description: 'Someone limps along the road and watches your hands.',
  tags: ['negotiation'],
  location: { kind: 'tile', radius: 1, terrainIds: null },
  discovery: { kind: 'presence', radius: 2, conditions: [] },
  availability: [],
  participants: ANYONE,
  stages: [
    {
      id: 'road',
      description: 'The traveler keeps a distance.',
      choices: [
        {
          id: 'persuade',
          title: 'Talk',
          description: 'Win some trust.',
          requirements: [],
          actionPoints: 1,
          cost: null,
          risks: ['A careless word ends the conversation.'],
          maximumAttempts: 1,
          resolution: {
            kind: 'check',
            check: {
              skillId: 'persuasion',
              attributeId: null,
              difficulty: 12,
              policy: {
                ...PROVISIONAL_D20_OUTCOME_POLICY,
                id: 'diagnostic-no-criticals',
                criticalFailure: null,
                criticalSuccess: null,
              },
              situation: [],
            },
            outcomes: {
              success: farewell('traveler-trusts', 4),
              'partial-success': farewell('traveler-talks', 0),
              failure: {
                id: 'traveler-silent',
                narrative: 'Words are not enough.',
                consequences: [],
                then: stage('road'),
              },
            },
          },
        },
        {
          id: 'treat',
          title: 'Treat the leg',
          description: 'Herbs and a steady hand.',
          requirements: [],
          actionPoints: 1,
          cost: carried('herbs', 1),
          risks: [],
          maximumAttempts: null,
          resolution: { kind: 'automatic', outcome: farewell('traveler-healed', 2) },
        },
        withdraw('road'),
      ],
    },
  ],
  combats: [],
  repeatability: ONCE,
  deadline: null,
};

const REPAIRED = {
  kind: 'change-traversal',
  area: { origin: 'encounter', coordinates: [{ q: 1, r: 0 }] },
  effect: { kind: 'open' },
  rounds: null,
} as const;

/** Repair, whose complication needs more material. A detour keeps a failure from ending the story. */
const BRIDGE: EncounterDefinition = {
  id: 'diagnostic-bridge',
  title: 'The damaged bridge',
  description: 'The planks are gone, but the piers still stand.',
  tags: ['repair'],
  location: HERE,
  discovery: SEEN,
  availability: [],
  participants: ANYONE,
  stages: [
    {
      id: 'bank',
      description: 'The river is fast here.',
      choices: [
        {
          id: 'repair',
          title: 'Repair the bridge',
          description: 'Lay new planks. Keep some spare wood at hand.',
          requirements: [],
          actionPoints: 1,
          cost: carried('wood', 4),
          risks: ['Some of the wood can be lost.', 'Someone can fall.'],
          maximumAttempts: null,
          resolution: {
            kind: 'check',
            check: {
              skillId: 'engineering',
              attributeId: null,
              difficulty: 14,
              policy: PROVISIONAL_D20_OUTCOME_POLICY,
              situation: [],
            },
            outcomes: {
              'critical-success': {
                id: 'bridge-repaired-well',
                narrative: 'It holds, and half of the wood was not needed.',
                consequences: [
                  REPAIRED,
                  {
                    kind: 'reward',
                    reward: {
                      id: 'spare-wood',
                      recipient: 'chosen',
                      items: [{ itemId: 'wood', quantity: 2 }],
                      drachmas: 0,
                    },
                  },
                ],
                then: RESOLVED,
              },
              success: {
                id: 'bridge-repaired',
                narrative: 'It holds.',
                consequences: [REPAIRED],
                then: RESOLVED,
              },
              'partial-success': {
                id: 'bridge-patched',
                narrative: 'It holds after a second attempt, with the spare wood.',
                consequences: [
                  { kind: 'pay', policy: 'required', cost: carried('wood', 2) },
                  REPAIRED,
                ],
                then: RESOLVED,
              },
              failure: {
                id: 'bridge-slipped',
                narrative: 'The planks slip into the river.',
                consequences: [],
                then: stage('bank'),
              },
              'critical-failure': {
                id: 'bridge-collapsed',
                narrative: 'A pier gives way and takes someone with it.',
                consequences: [{ kind: 'change-health', to: 'performer', amount: -4 }],
                then: stage('bank'),
              },
            },
          },
        },
        {
          id: 'find-ford',
          title: 'Look for a ford',
          description: 'Follow the river until it is shallow. It takes the whole turn.',
          requirements: [],
          actionPoints: 2,
          cost: null,
          risks: [],
          maximumAttempts: null,
          resolution: {
            kind: 'automatic',
            outcome: {
              id: 'ford-found',
              narrative: 'There is a ford. The bridge stays as it is.',
              consequences: [REPAIRED],
              then: RESOLVED,
            },
          },
        },
        withdraw('bank'),
      ],
    },
  ],
  combats: [],
  repeatability: ONCE,
  deadline: null,
};

/** Resolved by combat, which another system decides. */
const AMBUSH: EncounterDefinition = {
  id: 'diagnostic-ambush',
  title: 'Shapes between the rocks',
  description: 'Someone waits where the road is narrow.',
  tags: ['combat'],
  location: { kind: 'tile', radius: 1, terrainIds: null },
  discovery: { kind: 'presence', radius: 1, conditions: [] },
  availability: [],
  participants: ANYONE,
  stages: [
    {
      id: 'narrow-road',
      description: 'They have not moved yet.',
      choices: [
        {
          id: 'fight',
          title: 'Fight',
          description: 'Get them before they get you.',
          requirements: [],
          actionPoints: 1,
          cost: null,
          risks: ['Starts a combat.'],
          maximumAttempts: null,
          resolution: {
            kind: 'automatic',
            outcome: {
              id: 'ambush-attacked',
              narrative: 'You strike first.',
              consequences: [],
              then: { kind: 'combat', combatId: 'bandits' },
            },
          },
        },
        {
          id: 'sneak',
          title: 'Slip past',
          description: 'Quietly, one by one.',
          requirements: [],
          actionPoints: 1,
          cost: null,
          risks: ['If they notice you, they attack.'],
          maximumAttempts: null,
          resolution: {
            kind: 'check',
            check: {
              skillId: 'stealth',
              attributeId: null,
              difficulty: 13,
              policy: {
                ...PROVISIONAL_D20_OUTCOME_POLICY,
                id: 'diagnostic-binary',
                partialSuccess: null,
                criticalFailure: null,
                criticalSuccess: null,
              },
              situation: [],
            },
            outcomes: {
              success: {
                id: 'ambush-avoided',
                narrative: 'They are still waiting when you are long gone.',
                consequences: [],
                then: RESOLVED,
              },
              failure: {
                id: 'ambush-noticed',
                narrative: 'A stone rolls. They shout.',
                consequences: [],
                then: { kind: 'combat', combatId: 'bandits' },
              },
            },
          },
        },
        withdraw('narrow-road'),
      ],
    },
  ],
  combats: [
    {
      id: 'bandits',
      arenaId: 'diagnostic-clearing',
      enemyDefinitionIds: ['diagnostic-bandit', 'diagnostic-bandit'],
      outcomes: {
        victory: {
          id: 'bandits-beaten',
          narrative: 'They leave what they had taken from others.',
          consequences: [
            {
              kind: 'reward',
              reward: {
                id: 'loot',
                recipient: 'chosen',
                items: [{ itemId: 'metal', quantity: 3 }],
                drachmas: 6,
              },
            },
          ],
          then: RESOLVED,
        },
        defeat: {
          id: 'robbed',
          narrative: 'You wake up lighter than before.',
          consequences: [
            {
              kind: 'pay',
              policy: 'available',
              cost: { source: 'inventory', items: [], drachmas: 5 },
            },
          ],
          then: FAILED,
        },
        withdrawal: {
          id: 'bandits-escaped',
          narrative: 'You get away. They stay.',
          consequences: [],
          then: stage('narrow-road'),
        },
      },
    },
  ],
  repeatability: ONCE,
  deadline: null,
};

export const REFERENCE_ENCOUNTERS: readonly EncounterDefinition[] = [
  INSCRIPTION,
  STOREHOUSE,
  TRAVELER,
  BRIDGE,
  AMBUSH,
];
