import { isRecord } from '../board/board.js';
import type { CapacityChange } from './capacity.js';
import type { EquipmentModifier } from './types.js';
import { assertInteger, assertText } from './validation.js';

export const BASIC_RESOURCE_IDS = ['wood', 'stone', 'metal', 'herbs', 'textiles'] as const;
export type BasicResourceId = (typeof BASIC_RESOURCE_IDS)[number];

export const ITEM_RARITIES = ['common', 'uncommon', 'rare', 'epic', 'legendary'] as const;
export type ItemRarity = (typeof ITEM_RARITIES)[number];

interface ItemDefinitionBase {
  /** Lower-case words joined by hyphens. Saved states refer to it, so it must not change. */
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly rarity?: ItemRarity;
  /** Free data for content tools and interfaces. No rule reads it. */
  readonly metadata?: Readonly<Record<string, string | number | boolean>>;
}

export interface BasicResourceDefinition extends ItemDefinitionBase {
  readonly category: 'basic-resource';
  readonly id: BasicResourceId;
  readonly stackLimit: number;
}

export interface StackableItemDefinition extends ItemDefinitionBase {
  readonly category: 'special-material' | 'consumable';
  readonly stackLimit: number;
}

export interface QuestItemDefinition extends ItemDefinitionBase {
  readonly category: 'quest';
  /** `null` when every unit is an individual instance. */
  readonly stackLimit: number | null;
}

/** A minimum that the wearer must reach. There is deliberately no profession requirement. */
export interface EquipmentRequirement {
  readonly kind: 'attribute' | 'skill';
  readonly id: string;
  readonly minimum: number;
}

/** Weapons, armor, accessories, relics and tools. Always individual instances. */
export interface EquipmentDefinition extends ItemDefinitionBase {
  readonly category: 'weapon' | 'armor' | 'accessory' | 'relic' | 'tool';
  readonly stackLimit: null;
  /** Where it can be equipped. Only relics and tools may have none. */
  readonly equipmentSlots: readonly string[];
  readonly requirements?: readonly EquipmentRequirement[];
  readonly modifiers?: readonly EquipmentModifier[];
  /** Applied while equipped, not while merely carried. */
  readonly capacityChanges?: readonly CapacityChange[];
}

export type ItemDefinition =
  BasicResourceDefinition | StackableItemDefinition | QuestItemDefinition | EquipmentDefinition;

export type ItemCategory = ItemDefinition['category'];

export const MATERIAL_CATEGORIES: readonly ItemCategory[] = ['basic-resource', 'special-material'];

/** The definitions in use. Static content: pass it to operations, never save it with a state. */
export interface ItemCatalog {
  readonly items: ReadonlyMap<string, ItemDefinition>;
  /** Every equipment slot of a character, in the order in which modifiers are listed. */
  readonly equipmentSlots: readonly string[];
}

/** @throws RangeError when a definition is invalid or two share an identifier. */
export function createItemCatalog(
  definitions: Iterable<ItemDefinition>,
  equipmentSlots: readonly string[],
): ItemCatalog {
  for (const slot of equipmentSlots) assertId(slot, 'equipment slot');
  assertDistinct(equipmentSlots, 'equipment slot');
  const items = new Map<string, ItemDefinition>();
  for (const definition of definitions) {
    assertDefinition(definition, equipmentSlots);
    if (items.has(definition.id)) throw new RangeError(`Duplicate item "${definition.id}"`);
    items.set(definition.id, definition);
  }
  for (const definition of items.values()) {
    if (!isEquipment(definition)) continue;
    for (const change of definition.capacityChanges ?? []) {
      if (change.kind === 'resource' && !items.has(change.itemId)) {
        throw new RangeError(`"${definition.id}" changes the limit of an unknown item`);
      }
    }
  }
  return { items, equipmentSlots: [...equipmentSlots] };
}

/** @throws RangeError when the catalog has no such item. */
export function getItemDefinition(catalog: ItemCatalog, itemId: string): ItemDefinition {
  const definition = catalog.items.get(itemId);
  if (!definition) throw new RangeError(`Unknown item "${itemId}"`);
  return definition;
}

export function isEquipment(definition: ItemDefinition): definition is EquipmentDefinition {
  return 'equipmentSlots' in definition;
}

export function isBasicResourceId(id: string): id is BasicResourceId {
  return (BASIC_RESOURCE_IDS as readonly string[]).includes(id);
}

export function assertModifiers(modifiers: unknown): readonly EquipmentModifier[] {
  if (!Array.isArray(modifiers)) throw new RangeError('Invalid modifiers: expected a list');
  return modifiers.map((modifier: unknown): EquipmentModifier => {
    if (!isRecord(modifier)) throw new RangeError('Invalid modifier: expected an object');
    const amount = assertInteger(modifier.amount, 'modifier amount', Number.MIN_SAFE_INTEGER);
    switch (modifier.kind) {
      case 'attribute':
      case 'skill':
        return { kind: modifier.kind, id: assertText(modifier.id, 'modifier id'), amount };
      case 'defense':
      case 'armor':
      case 'movement':
      case 'action':
        return { kind: modifier.kind, amount };
      default:
        throw new RangeError(`Unknown modifier kind ${JSON.stringify(modifier.kind)}`);
    }
  });
}

/** Content may come from data files, so what the types promise is checked as well. */
function assertDefinition(definition: ItemDefinition, equipmentSlots: readonly string[]): void {
  const { id, category, rarity } = definition;
  assertId(id, 'item id');
  assertText(definition.name, `name of "${id}"`);
  if (typeof definition.description !== 'string') {
    throw new RangeError(`Invalid description of "${id}": expected a string`);
  }
  if (rarity !== undefined && !ITEM_RARITIES.includes(rarity)) {
    throw new RangeError(`Unknown rarity of "${id}"`);
  }
  if (isBasicResourceId(id) !== (category === 'basic-resource')) {
    throw new RangeError(`"${id}" does not match the category "${category}"`);
  }

  switch (category) {
    case 'basic-resource':
    case 'special-material':
    case 'consumable':
      assertInteger(definition.stackLimit, `stack limit of "${id}"`, 1);
      return;
    case 'quest':
      if (definition.stackLimit !== null) {
        assertInteger(definition.stackLimit, `stack limit of "${id}"`, 1);
      }
      return;
    case 'weapon':
    case 'armor':
    case 'accessory':
    case 'relic':
    case 'tool':
      assertEquipment(definition, equipmentSlots);
      return;
    default:
      // The types rule this out, but data files can get here.
      throw new RangeError(`Unknown category ${JSON.stringify(category)}`);
  }
}

function assertEquipment(definition: EquipmentDefinition, equipmentSlots: readonly string[]): void {
  const { id, category } = definition;
  // Widened because the value may come from data files.
  const stackLimit: unknown = definition.stackLimit;
  if (stackLimit !== null) throw new RangeError(`Equipment "${id}" cannot be stackable`);
  if (definition.equipmentSlots.length === 0 && category !== 'relic' && category !== 'tool') {
    throw new RangeError(`"${id}" needs an equipment slot`);
  }
  for (const slot of definition.equipmentSlots) {
    if (!equipmentSlots.includes(slot)) {
      throw new RangeError(`Unknown equipment slot "${slot}" of "${id}"`);
    }
  }
  assertModifiers(definition.modifiers ?? []);
  for (const requirement of definition.requirements ?? []) {
    if (!['attribute', 'skill'].includes(requirement.kind)) {
      throw new RangeError(`Unknown requirement of "${id}"`);
    }
    assertText(requirement.id, `requirement of "${id}"`);
    assertInteger(requirement.minimum, `requirement of "${id}"`, Number.MIN_SAFE_INTEGER);
  }
  const changes = definition.capacityChanges ?? [];
  for (const change of changes) {
    assertInteger(change.amount, `capacity change of "${id}"`, Number.MIN_SAFE_INTEGER);
  }
  assertDistinct(
    changes.map((change) => (change.kind === 'slots' ? 'slots' : `resource ${change.itemId}`)),
    `capacity change of "${id}":`,
  );
}

function assertId(value: string, name: string): void {
  if (typeof value !== 'string' || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(value)) {
    throw new RangeError(`Invalid ${name} ${JSON.stringify(value)}`);
  }
}

function assertDistinct(values: readonly string[], name: string): void {
  const repeated = values.find((value, index) => values.indexOf(value) !== index);
  if (repeated !== undefined) throw new RangeError(`Duplicate ${name} ${repeated}`);
}
