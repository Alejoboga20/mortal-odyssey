import {
  changeCharacterHealth,
  getPartyCharacter,
  resolveCharacterStatistics,
  updatePartyCharacter,
  type Character,
  type CharacterId,
  type CharacterModifier,
  type CharacterModifierTarget,
  type CharacterStatisticsView,
} from '../characters/index.js';
import {
  equipmentModifiers,
  modifyCapacity,
  type CarryingRules,
  type EquipmentModifier,
} from '../inventory/index.js';
import { ofCharacter, succeed } from './transitions.js';
import type { GameSession, SessionRules, SessionSuccess } from './types.js';

/**
 * Every external modifier of a character: equipped items, and what `rules.modifiersOf` supplies. The
 * only place where they are put together, so that none is applied twice.
 */
export function characterModifiers(
  session: GameSession,
  characterId: CharacterId,
  rules: SessionRules,
): readonly CharacterModifier[] {
  const inventory = ofCharacter(session.inventories, characterId);
  const equipped = equipmentModifiers(inventory, rules.items).map(
    ({ sourceId, modifier }, index): CharacterModifier => ({
      // One item can have several modifiers.
      id: `${sourceId}:${index}`,
      source: 'equipment',
      target: targetOf(modifier),
      value: modifier.amount,
    }),
  );
  return [...equipped, ...(rules.modifiersOf?.(characterId) ?? [])];
}

/** The numbers of a character now, with every modifier. Calculated, never stored. */
export function characterStatistics(
  session: GameSession,
  characterId: CharacterId,
  rules: SessionRules,
): CharacterStatisticsView {
  return resolveCharacterStatistics(
    rules.characters,
    getPartyCharacter(session.party, characterId),
    characterModifiers(session, characterId, rules),
  );
}

/** The limits of one character, for the operations of the inventory. */
export function carryingRules(
  session: GameSession,
  characterId: CharacterId,
  rules: SessionRules,
): CarryingRules {
  const { inventorySlotModifier: amount } = characterStatistics(session, characterId, rules);
  return {
    catalog: rules.items,
    capacity: modifyCapacity(rules.carryingCapacity, [
      { sourceId: `character:${characterId}`, kind: 'slots', amount },
    ]),
  };
}

/**
 * Damages with a negative amount or heals with a positive one, between 0 and the maximum. What 0
 * means belongs to combat and recovery.
 *
 * @param reason For the event. Nothing reads it.
 */
export function changeHealth(
  session: GameSession,
  {
    characterId,
    amount,
    reason,
  }: { readonly characterId: CharacterId; readonly amount: number; readonly reason: string },
  rules: SessionRules,
): SessionSuccess {
  const { characters: catalog } = rules;
  const before = getPartyCharacter(session.party, characterId);
  const after: Character = changeCharacterHealth(
    catalog,
    before,
    amount,
    characterModifiers(session, characterId, rules),
  );
  if (after === before) return succeed(session);
  return succeed({ ...session, party: updatePartyCharacter(catalog, session.party, after) }, [
    {
      type: 'health-changed',
      characterId,
      from: before.currentHealth,
      to: after.currentHealth,
      reason,
    },
  ]);
}

function targetOf(modifier: EquipmentModifier): CharacterModifierTarget {
  switch (modifier.kind) {
    // An unknown attribute or skill is rejected with the statistics.
    case 'attribute':
      return { type: 'attribute', id: modifier.id } as CharacterModifierTarget;
    case 'skill':
      return { type: 'skill', id: modifier.id };
    case 'defense':
    case 'armor':
      return { type: 'statistic', id: modifier.kind };
    case 'movement':
      return { type: 'statistic', id: 'movementModifier' };
    case 'action':
      return { type: 'statistic', id: 'actionModifier' };
  }
}
