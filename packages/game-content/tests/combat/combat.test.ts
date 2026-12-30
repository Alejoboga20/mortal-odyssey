import {
  acquireItems,
  BASIC_RESOURCES,
  combatEffectIds,
  createCharacter,
  createCharacterCatalog,
  createCharacterInventory,
  createCombatCatalog,
  createGameSession,
  createHexBoard,
  createItemCatalog,
  createParty,
  decideForEnemy,
  distributeCharacters,
  equipItem,
  executeCombatCommand,
  hexesInRadius,
  parseIntegrationMessage,
  previewCombatAbility,
  PROVISIONAL_COMBAT_TURN_CONFIG,
  PROVISIONAL_EQUIPMENT_SLOTS,
  PROVISIONAL_EXPLORATION_TURN_CONFIG,
  PROVISIONAL_INVENTORY_CAPACITY,
  startCombat,
  combatAbilities,
  type CombatCommand,
  type CombatContext,
  type CombatEvent,
  type CombatSuccess,
  type GameSession,
  type SessionRules,
} from '@mortal-odyssey/game-core';
import { describe, expect, it } from 'vitest';

import {
  CHARACTER_DEFINITIONS,
  COMBAT_DEFINITIONS,
  COMBAT_EFFECTS,
  ITEMS,
  PROVISIONAL_COMBAT_RULES,
} from '../../src/index.js';

const characters = createCharacterCatalog(CHARACTER_DEFINITIONS);
const items = createItemCatalog([...BASIC_RESOURCES, ...ITEMS], PROVISIONAL_EQUIPMENT_SLOTS);
const session: SessionRules = {
  characters,
  items,
  carryingCapacity: PROVISIONAL_INVENTORY_CAPACITY,
  turn: PROVISIONAL_EXPLORATION_TURN_CONFIG,
  sightRadius: 1,
  actionCosts: { collect: 0, exchange: 0, storage: 0, equipment: 0 },
};
const context: CombatContext = {
  catalog: createCombatCatalog(COMBAT_DEFINITIONS),
  rules: PROVISIONAL_COMBAT_RULES,
  session,
  // Without the effects system, nothing ever has an effect.
  effects: () => ({
    condition: 'able',
    canAct: true,
    canMove: true,
    modifiers: [],
    definitionIds: [],
  }),
};
const IDS = ['one', 'two', 'three', 'four'];

/** Four characters of these professions, each with these items equipped. */
function party(
  professionIds: readonly string[],
  equipment: Readonly<Record<string, readonly (readonly [string, string])[]>>,
  seed: string,
): GameSession {
  const rules = { catalog: items, capacity: PROVISIONAL_INVENTORY_CAPACITY };
  const inventories = Object.fromEntries(
    IDS.map((id) => {
      let inventory = createCharacterInventory(id);
      for (const [equipmentSlot, itemId] of equipment[id] ?? []) {
        const instanceId = `${id}-${itemId}`;
        const entry = { kind: 'instance', itemId, instanceId } as const;
        ({ inventory } = acquireItems(inventory, [entry], rules, 'all-or-nothing'));
        const equipped = equipItem(
          inventory,
          { instanceId, equipmentSlot, wearer: { attributes: {}, skills: {} } },
          rules,
        );
        if (!equipped.ok) throw new Error(`Cannot equip ${itemId}`);
        ({ inventory } = equipped);
      }
      return [id, inventory];
    }),
  );
  const origin = { q: 0, r: 0 };
  return createGameSession(
    {
      scenarioId: 'combat-content',
      seed,
      party: createParty(
        characters,
        IDS.map((id, index) =>
          createCharacter(characters, { id, name: id, professionId: professionIds[index] ?? '' }),
        ),
      ),
      ownership: distributeCharacters(IDS, ['player']),
      board: createHexBoard(
        hexesInRadius(origin, 1).map((coordinate) => ({
          coordinate,
          terrainId: 'grass',
          elevation: 0,
          traversable: true,
          movementCost: 1,
        })),
      ),
      positions: Object.fromEntries(IDS.map((id) => [id, origin])),
      settlement: origin,
      inventories,
    },
    session,
  );
}

const start = (from: GameSession, enemies: readonly string[]): CombatSuccess =>
  accepted(
    startCombat(
      from,
      {
        type: 'start-combat',
        combatId: 'fight',
        cause: { system: 'encounters', id: 'test' },
        characterIds: IDS,
        enemies: enemies.map((definitionId, index) => ({
          participantId: `enemy-${index}`,
          definitionId,
        })),
        arenaId: 'diagnostic-clearing',
      },
      context,
    ),
  );

function accepted(result: ReturnType<typeof startCombat>): CombatSuccess {
  if (!result.ok) throw new Error(result.reason);
  return result;
}

/** Characters use the first ability that works from where they are or can go. */
function commandFor({ session: current, state }: CombatSuccess): CombatCommand {
  const { phase } = state.turns;
  if (phase.status === 'between-rounds') return { type: 'begin-round' };
  const { participantId } = phase;
  if (!state.characterIds.includes(participantId)) return { type: 'advance-enemy' };
  if (phase.status === 'awaiting-turn') return { type: 'start-turn', characterId: participantId };
  const foes = state.enemies.filter(({ health }) => health > 0);
  for (const { abilityId } of combatAbilities(current, state, participantId, context)) {
    const isAttack = context.catalog.abilities.get(abilityId)?.damage;
    for (const foe of isAttack ? foes : []) {
      const target = state.positions[foe.participantId];
      if (!target) continue;
      const shown = previewCombatAbility(
        current,
        state,
        { participantId, abilityId, target },
        context,
      );
      if ('hexes' in shown && !shown.refusal) {
        return { type: 'use-ability', characterId: participantId, abilityId, target };
      }
    }
  }
  return { type: 'end-turn', characterId: participantId };
}

function fight(from: CombatSuccess, limit = 600) {
  let current = from;
  const events: CombatEvent[] = [...from.events];
  for (let count = 0; count < limit && !current.state.outcome; count += 1) {
    const before = current.session.revision;
    current = accepted(
      executeCombatCommand(
        current.session,
        current.state,
        commandFor(current),
        { playerId: 'player', expectedRevision: before },
        context,
      ),
    );
    expect(current.session.revision).toBe(before + 1);
    for (const request of current.requests) {
      expect(parseIntegrationMessage(request)).toEqual(request);
    }
    events.push(...current.events);
  }
  return { ...current, events };
}

const SWORD = [['weapon', 'bronze-sword']] as const;

describe('combat content', () => {
  it('is plain, valid data that names only its own effects', () => {
    expect(JSON.parse(JSON.stringify(COMBAT_DEFINITIONS))).toEqual(COMBAT_DEFINITIONS);
    expect(combatEffectIds(context.catalog)).toEqual(Object.values(COMBAT_EFFECTS).sort());
    for (const { itemId } of COMBAT_DEFINITIONS.equipment)
      expect(items.items.has(itemId)).toBe(true);
    for (const { techniqueId } of COMBAT_DEFINITIONS.techniques) {
      expect(characters.techniques.has(techniqueId)).toBe(true);
    }
    const skills = COMBAT_DEFINITIONS.abilities.flatMap(({ resolution }) =>
      resolution.kind === 'automatic' || resolution.skillId === null ? [] : [resolution.skillId],
    );
    for (const skillId of skills) expect(characters.skills.has(skillId)).toBe(true);
    expect(PROVISIONAL_COMBAT_RULES.turns).toBe(PROVISIONAL_COMBAT_TURN_CONFIG);
  });

  it.each(CHARACTER_DEFINITIONS.professions.map(({ id }) => id))(
    'lets a %s fight with any weapon',
    (professionId) => {
      const from = party(
        [professionId, professionId, professionId, professionId],
        {
          one: SWORD,
          two: [['weapon', 'spear']],
          three: [['weapon', 'bow']],
          four: [['weapon', 'philosophical-tome']],
        },
        'weapons',
      );
      const { state } = start(from, ['diagnostic-bandit']);
      const near = { ...state, positions: { ...state.positions, 'enemy-0': { q: -2, r: 1 } } };
      const chances = IDS.flatMap((participantId) =>
        combatAbilities(from, near, participantId, context).flatMap(({ abilityId }) => {
          const shown = previewCombatAbility(
            from,
            near,
            { participantId, abilityId, target: { q: -2, r: 1 } },
            context,
          );
          return 'attacks' in shown ? shown.attacks.map(({ hitChance }) => hitChance) : [];
        }),
      );
      expect(Math.max(...chances)).toBeGreaterThanOrEqual(0.5);
    },
  );
});

describe('representative combats', () => {
  it('a party defeats two bandits, the same way every time', () => {
    const from = party(
      ['soldier', 'hunter', 'philosopher', 'priest'],
      {
        one: [
          ['weapon', 'spear'],
          ['secondary', 'round-shield'],
        ],
        two: [['weapon', 'bow']],
        three: [['weapon', 'philosophical-tome']],
        four: SWORD,
      },
      'bandits',
    );
    const began = start(from, ['diagnostic-bandit', 'diagnostic-bandit']);
    const result = fight(began);
    expect(result.state.outcome).toBe('victory');
    expect(result.events.at(-1)).toMatchObject({
      type: 'combat-ended',
      outcome: 'victory',
      defeatedEnemyIds: ['enemy-0', 'enemy-1'],
    });
    expect(fight(began)).toEqual(result);
  });

  it('a Minotaur defeats a party that is not prepared', () => {
    const from = party(['merchant', 'physician', 'engineer', 'navigator'], {}, 'minotaur');
    const result = fight(start(from, ['diagnostic-minotaur']));
    expect(result.state.outcome).toBe('defeat');
    const used = result.events.flatMap((event) =>
      event.type === 'ability-used' && event.participantId === 'enemy-0' ? [event.abilityId] : [],
    );
    expect(new Set(used)).toEqual(new Set(['minotaur-axe', 'minotaur-sweep']));
    expect(decideForEnemy(result.session, result.state, context)).toBeNull();
  });
});
