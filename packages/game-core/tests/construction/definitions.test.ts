import { expect, it } from 'vitest';

import {
  createConstructionCatalog,
  type BuildingDefinition,
  type ConstructionDefinitions,
  type CraftingRecipe,
} from '../../src/index.js';
import { RULES } from '../session/helpers.js';
import { bridge, DEFINITIONS, recipe } from './helpers.js';

const create = (changed: Partial<ConstructionDefinitions>) =>
  createConstructionCatalog({ ...DEFINITIONS, ...changed }, RULES);

const { success, failure } = recipe.outcomes;
if (!success || !failure) throw new Error('The fixture has these outcomes');
const output = { itemId: 'test-tongs', quantity: 1 };

it('accepts the fixtures', () => {
  const catalog = create({});
  expect(catalog.recipes.get('tongs')).toBe(recipe);
  expect(catalog.buildings.size).toBe(DEFINITIONS.buildings.length);
});

it.each<[string, Partial<CraftingRecipe>]>([
  ['an identifier that no contract accepts', { id: 'a b' }],
  ['an unknown material', { cost: { materials: [{ itemId: 'gold', quantity: 1 }] } }],
  ['a material without a quantity', { cost: { materials: [{ itemId: 'wood', quantity: 0 }] } }],
  ['equipment as a material', { cost: { materials: [output] } }],
  [
    'a material twice',
    {
      cost: {
        materials: [
          { itemId: 'wood', quantity: 1 },
          { itemId: 'wood', quantity: 1 },
        ],
      },
    },
  ],
  ['negative Drachmas', { cost: { materials: [], drachmas: -1 } }],
  ['an unknown skill', { skillId: 'cooking' }],
  ['a fractional difficulty', { difficulty: 1.5 }],
  ['no session', { work: { sessions: 0, actionPoints: 1, sessionsPerRound: null } }],
  ['an unknown profession', { affinities: [{ professionId: 'king', materialPercent: 50 }] }],
  ['a missing outcome', { outcomes: { success } }],
  ['an outcome that the policy excludes', { policy: { ...recipe.policy, partialSuccess: null } }],
  ['a failure that succeeds', { outcomes: { ...recipe.outcomes, failure: success } }],
  ['a success that fails', { outcomes: { ...recipe.outcomes, success: failure } }],
  [
    'completion without items',
    { outcomes: { ...recipe.outcomes, success: { result: { kind: 'complete' } } } },
  ],
  [
    'an unknown output',
    {
      outcomes: {
        ...recipe.outcomes,
        success: { ...success, outputs: [{ ...output, itemId: 'x' }] },
      },
    },
  ],
  [
    'an unknown quality',
    {
      outcomes: {
        ...recipe.outcomes,
        success: { ...success, outputs: [{ ...output, qualityId: 'x' }] },
      },
    },
  ],
  [
    'quality of a material',
    {
      outcomes: {
        ...recipe.outcomes,
        success: { ...success, outputs: [{ itemId: 'wood', quantity: 1, qualityId: 'fine' }] },
      },
    },
  ],
  [
    'an unknown skill in a modifier',
    {
      outcomes: {
        ...recipe.outcomes,
        success: {
          ...success,
          outputs: [{ ...output, modifiers: [{ kind: 'skill', id: 'x', amount: 1 }] }],
        },
      },
    },
  ],
  [
    'more returned than paid',
    { outcomes: { ...recipe.outcomes, failure: { ...failure, returnedPercent: 101 } } },
  ],
  ['something essential without a way to recover', { essential: true }],
])('rejects a recipe with %s', (_, changed) => {
  expect(() => create({ recipes: [{ ...recipe, ...changed }] })).toThrow(RangeError);
});

it('accepts something essential when every end names a way to recover', () => {
  const recoveryIds = ['quarry'];
  const outcomes = {
    ...recipe.outcomes,
    failure: { ...failure, recoveryIds },
    'critical-failure': { result: { kind: 'end', reattempt: false }, recoveryIds },
  } as const;
  expect(() => create({ recipes: [{ ...recipe, essential: true, outcomes }] })).not.toThrow();
});

it.each<[string, Partial<BuildingDefinition>]>([
  ['no level', { levels: [] }],
  ['a temple in the field', { category: 'temple' }],
  ['traversal in the settlement', { placement: 'settlement', terrainIds: undefined as never }],
  ['no terrain', { terrainIds: [] }],
  ['a category that does not exist', { category: 'temples' as never }],
])('rejects a building with %s', (_, changed) => {
  expect(() => create({ buildings: [{ ...bridge, ...changed }] })).toThrow(RangeError);
});

it('rejects repeated identifiers', () => {
  expect(() => create({ recipes: [recipe, recipe] })).toThrow('Repeated recipe');
  expect(() => create({ sites: [{ id: 'a' }, { id: 'a' }] })).toThrow('Repeated site');
});
