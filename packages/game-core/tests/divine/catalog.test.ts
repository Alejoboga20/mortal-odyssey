import { describe, expect, it } from 'vitest';

import {
  createDivineCatalog,
  type DeityDefinition,
  type DivineDefinitions,
} from '../../src/index.js';
import { RULES } from '../session/helpers.js';
import { CATALOG, DEFINITIONS } from './helpers.js';

const [SKY, WAR] = DEFINITIONS.deities as [DeityDefinition, DeityDefinition];
const { offerings, interventions, wrath, appeasements } = SKY;
const [offering] = offerings;
const [intervention] = interventions;
const [appeasement] = appeasements;
if (!offering || !intervention || !wrath || !appeasement) throw new Error('Incomplete fixtures');

const withSky = (change: Partial<DeityDefinition>): DivineDefinitions => ({
  ...DEFINITIONS,
  deities: [{ ...SKY, ...change }],
  rewards: [],
});

describe('definitions', () => {
  it('finds everything by identifier', () => {
    expect(CATALOG.temples.get('test-temple-of-poseidon')?.id).toBe('sea');
    expect(CATALOG.offerings.get('song-for-sky')?.deity.id).toBe('sky');
    expect([...CATALOG.effectDefinitionIds].sort()).toEqual([
      'test-enemy-fury',
      'test-shield',
      'test-weakened',
      'test-winds',
    ]);
  });

  it.each<[string, DivineDefinitions]>([
    ['a god twice', { ...DEFINITIONS, deities: [WAR, WAR], rewards: [] }],
    [
      'one building for two gods',
      { ...DEFINITIONS, deities: [SKY, { ...WAR, temple: SKY.temple }], rewards: [] },
    ],
    [
      'an unknown skill',
      withSky({
        favorThresholds: [
          { favor: 5, modifiers: [{ target: { type: 'skill', id: 'x' }, value: 1 }] },
        ],
      }),
    ],
    ['a threshold twice', withSky({ favorThresholds: [{ favor: 5 }, { favor: 5 }] })],
    ['a threshold out of reach', withSky({ favorThresholds: [{ favor: 101 }] })],
    ['an offering of nothing', withSky({ offerings: [{ ...offering, cost: { items: [] } }] })],
    [
      'an unknown item',
      withSky({
        offerings: [
          { ...offering, cost: { items: [{ kind: 'stack', itemId: 'gold', quantity: 1 }] } },
        ],
      }),
    ],
    [
      'an endless free intervention',
      withSky({ interventions: [{ ...intervention, favorCost: 0 }] }),
    ],
    [
      'an intervention without effect',
      withSky({ interventions: [{ ...intervention, consequences: [] }] }),
    ],
    ['an endless wrath', withSky({ wrath: { ...wrath, rounds: Infinity } })],
    ['a consequence that outlasts its wrath', withSky({ wrath: { ...wrath, rounds: 1 } })],
    [
      'appeasing a part that does not exist',
      withSky({
        appeasements: [
          {
            kind: 'milestone',
            id: 'm',
            name: 'M',
            questId: 'q',
            milestoneId: 'm',
            ends: ['costs'],
          },
        ],
      }),
    ],
    ['appeasing a god without wrath', withSky({ wrath: null })],
    [
      'a reward of an unknown god',
      {
        ...DEFINITIONS,
        deities: [SKY],
        rewards: [
          { id: 'r', trigger: { type: 'combat-ended', outcome: 'victory' }, deityId: 'moon' },
        ],
      },
    ],
    [
      'initial favor out of bounds',
      {
        ...DEFINITIONS,
        rules: {
          ...DEFINITIONS.rules,
          patronage: { ...DEFINITIONS.rules.patronage, initialFavor: 101 },
        },
      },
    ],
  ])('rejects %s', (_, definitions) => {
    expect(() => createDivineCatalog(definitions, RULES)).toThrow(RangeError);
  });
});
