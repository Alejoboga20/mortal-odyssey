import {
  createRandom,
  currentBoard,
  deserializeCampaign,
  describeCampaignCombat,
  describeCampaignConstruction,
  describeCampaignEncounters,
  executeCampaignCommand,
  getHexTile,
  isSameCampaign,
  partyLevel,
  previewCampaignAbility,
  serializeCampaign,
  type CampaignState,
  type HexCoordinate,
} from '@mortal-odyssey/game-core';
import { describe, expect, it } from 'vitest';

import { applyTo, ENGINEER, EVERYONE, PHYSICIAN, PRIEST, RULES, SOLDIER, Table } from './table.js';

/* The mandatory scenarios of the campaign coordinator, with every real engine and the real content. */

const isOpen = ({ campaign }: Table, { q, r }: HexCoordinate) =>
  getHexTile(currentBoard(campaign.session), { q, r })?.traversable;
const cloned = (data: unknown): unknown => JSON.parse(JSON.stringify(data));
const restored = (campaign: CampaignState) =>
  deserializeCampaign(cloned(serializeCampaign(campaign)), RULES);
const skill = (table: Table, characterId: string, id: string) =>
  table.hero(characterId).statistics.skills[id] ?? 0;
const equip = (table: Table) => {
  table.turnOf(ENGINEER);
  return table.explore({
    type: 'equip-item',
    characterId: ENGINEER,
    instanceId: 'bracers-1',
    equipmentSlot: 'accessory',
  });
};

describe('combat', () => {
  it('1: an ambush suspends exploration, is fought, and pays once', () => {
    const table = new Table();
    table.move(SOLDIER, -1, 0).move(SOLDIER, -2, 0);
    const before = table.campaign.session;
    const started = table.choose(SOLDIER, 'ambush-in-the-pass', 'fight', [SOLDIER, ENGINEER]);
    expect(started.map(({ type }) => type)).toEqual(
      expect.arrayContaining(['context-suspended', 'combat-started', 'initiative-resolved']),
    );
    expect(table.overview.mode).toBe('combat');
    expect(table.campaign.combat?.characterIds).toEqual([SOLDIER, ENGINEER]);
    expect(table.refusal({ system: 'exploration', command: { type: 'begin-round' } }).ok).toBe(
      false,
    );
    expect(table.campaign.session.positions).toEqual(before.positions);

    table.fight();

    expect(table.campaign.combat).toBeNull();
    expect(table.statusOf('ambush-in-the-pass')).toBe('resolved');
    const { turns, positions } = table.campaign.session;
    expect(turns.context).toBe('exploration');
    expect(positions).toEqual(before.positions);
    // No time of the world passes: the policy is 0 rounds.
    expect(table.overview.worldRounds).toBe(
      before.turns.context === 'exploration' ? before.turns.clock.elapsedRounds : NaN,
    );
    // The same turn goes on, one action point poorer.
    expect(table.overview).toMatchObject({ participantId: SOLDIER, phase: 'turn-active' });
    expect(table.overview.budgets?.action.remaining).toBe(1);
    expect(table.has('combat-ended')).toBe(1);
    const loot = table.events.filter(
      (event) => event.type === 'reward-delivered' && event.drachmas === 6,
    );
    expect(loot).toHaveLength(1);
    expect(table.hero(SOLDIER).inventory.drachmas).toBe(16);
    table.passRounds(2);
    expect(table.hero(SOLDIER).inventory.drachmas).toBe(16);
  });

  it.each([1, 2, 3, 4])('takes %i characters into a combat', (count) => {
    const table = new Table();
    const participants = [SOLDIER, ENGINEER, PHYSICIAN, PRIEST].slice(0, count);
    table.startAmbush(participants);
    expect(table.campaign.combat?.characterIds).toHaveLength(count);
    table.fight();
    expect(table.overview.mode).toBe('exploration');
  });

  it('17: the wrath of Ares strengthens the enemies of the next combat', () => {
    const calm = new Table();
    calm.startAmbush();
    expect(enemyMelee(calm)).toEqual([2, 2]);

    const table = new Table().stock();
    table.demolish(table.build('temple-of-ares', 'acropolis'));
    table.startAmbush();
    expect(enemyMelee(table)).toEqual([4, 4]);
    const view = describeCampaignCombat(table.campaign, table.rules);
    const enemies = view?.combatants.filter(({ side }) => side === 'enemies') ?? [];
    expect(enemies.map(({ effects }) => effects.map(({ definitionId }) => definitionId))).toEqual([
      ['divine-ares-enemy-fury'],
      ['divine-ares-enemy-fury'],
    ]);
    table.fight();
    // Nothing of the combat stays behind.
    expect(table.campaign.effects.effects.every(({ subject }) => subject.kind !== 'enemy')).toBe(
      true,
    );
  });
});

/** The skill that enemies attack with, taken from their attacks. */
function enemyMelee(table: Table): number[] {
  const { combat } = table.campaign;
  return (combat?.enemies ?? []).map(({ participantId, definitionId }) => {
    const base = RULES.combat.catalog.enemies.get(definitionId)?.skills?.melee ?? 0;
    const effects = table.campaign.effects.effects.filter(
      ({ subject }) => subject.kind === 'enemy' && subject.participantId === participantId,
    );
    const added = effects.flatMap(
      (effect) => RULES.effects.effects.get(effect.definitionId)?.modifiers ?? [],
    );
    return added.reduce(
      (sum, { target, value }) =>
        target.type === 'skill' && target.id === 'melee' ? sum + value : sum,
      base,
    );
  });
}

describe('gods and buildings', () => {
  it('2: demolishing a temple ends the blessing at once and brings a wrath that expires', () => {
    const table = new Table().stock();
    const persuasion = skill(table, SOLDIER, 'persuasion');
    const temple = table.build('temple-of-zeus', 'acropolis');
    expect(skill(table, SOLDIER, 'persuasion')).toBe(persuasion + 1);

    const events = table.demolish(temple);
    expect(events.map(({ type }) => type)).toContain('building-demolished');
    expect(skill(table, SOLDIER, 'persuasion')).toBe(persuasion);
    expect(table.campaign.divine.wraths).toHaveLength(1);
    for (const characterId of EVERYONE) {
      expect(table.hero(characterId).effects.map(({ definitionId }) => definitionId)).toEqual([
        'divine-zeus-storm-winds',
      ]);
    }
    expect(table.campaign.session.traversalChanges).toHaveLength(2);

    table.passRounds(5);
    expect(table.campaign.divine.wraths).toEqual([]);
    expect(table.campaign.effects.effects).toEqual([]);
    // Changes that are over have no effect, and the next round forgets them.
    const { session } = table.campaign;
    expect([...currentBoard(session).tiles.values()]).toEqual([...session.board.tiles.values()]);
    table.explore({ type: 'begin-round' });
    expect(table.campaign.session.traversalChanges).toEqual([]);
  });

  it('3: the temple of another god does not end an old wrath', () => {
    // Longer than the reference wrath, so that it outlasts the building of the next temple.
    const zeus = RULES.divine.deities.get('zeus');
    if (!zeus?.wrath) throw new Error('No wrath');
    const long = {
      ...zeus,
      wrath: {
        ...zeus.wrath,
        rounds: 30,
        consequences: zeus.wrath.consequences.map((each) => ({ ...each, rounds: 30 })),
      },
    } as typeof zeus;
    const temples = new Map(RULES.divine.temples).set('temple-of-zeus', long);
    const deities = new Map(RULES.divine.deities).set('zeus', long);
    const rules = { ...RULES, divine: { ...RULES.divine, temples, deities } };
    const table = new Table({ rules }).stock();
    const melee = skill(table, SOLDIER, 'melee');
    table.demolish(table.build('temple-of-zeus', 'acropolis'));
    table.passRounds(1);
    table.build('temple-of-ares', 'acropolis');
    expect(table.campaign.divine.temple?.deityId).toBe('ares');
    expect(skill(table, SOLDIER, 'melee')).toBe(melee + 1);
    expect(table.campaign.divine.wraths.map(({ deityId }) => deityId)).toEqual(['zeus']);
    expect(table.hero(SOLDIER).effects.map(({ definitionId }) => definitionId)).toEqual([
      'divine-zeus-storm-winds',
    ]);
  });

  describe('4: a storm over a bridge', () => {
    const BRIDGE = { q: 2, r: 0 };

    /** A bridge that the wrath of Zeus will block, found by trying the random numbers of the gods. */
    function underTheStorm(): Table {
      const table = new Table().stock();
      const temple = table.build('temple-of-zeus', 'acropolis');
      // Everything was put into the storage. Field structures are paid by whoever builds them.
      table.turnOf(ENGINEER);
      table.explore({
        type: 'withdraw-items',
        characterId: ENGINEER,
        items: [
          { kind: 'stack', itemId: 'wood', quantity: 6 },
          { kind: 'stack', itemId: 'textiles', quantity: 2 },
        ],
        policy: 'all-or-nothing',
      });
      table.move(ENGINEER, 1, 0).turnOf(ENGINEER).roll(15);
      table.do({
        system: 'construction',
        command: {
          type: 'start-building',
          characterId: ENGINEER,
          definitionId: 'field-bridge',
          place: { kind: 'field', coordinate: BRIDGE },
          source: 'inventory',
        },
      });
      const work = table.campaign.construction.projects[0];
      if (work) {
        const { projectId } = work;
        table.do({
          system: 'construction',
          command: {
            type: 'work-on-project',
            characterId: ENGINEER,
            projectId,
            source: 'inventory',
          },
        });
      }
      expect(isOpen(table, BRIDGE)).toBe(true);
      const demolition = {
        type: 'demolish-building',
        characterId: PRIEST,
        buildingId: temple,
      } as const;
      table.approve(demolition);
      table.turnOf(PRIEST);
      const calm = table.campaign;
      for (let seed = 0; seed < 500; seed++) {
        const random = createRandom(`storm ${seed}`).serialize();
        table.campaign = { ...calm, divine: { ...calm.divine, random } };
        table.do({ system: 'construction', command: demolition });
        if (!isOpen(table, BRIDGE)) return table;
      }
      throw new Error('No storm hits the bridge');
    }

    it('blocks it, and it opens again when the storm is over', () => {
      const table = underTheStorm();
      expect(table.campaign.construction.buildings).toHaveLength(1);
      // The block lasts three rounds, less than the wrath.
      table.passRounds(3);
      expect(isOpen(table, BRIDGE)).toBe(true);
      expect(table.campaign.divine.wraths).toHaveLength(1);
    });

    it('opens it when Zeus is appeased', () => {
      const table = underTheStorm();
      const [wrath] = table.campaign.divine.wraths;
      table.explore({
        type: 'withdraw-items',
        characterId: PRIEST,
        items: [{ kind: 'stack', itemId: 'metal', quantity: 4 }],
        policy: 'all-or-nothing',
      });
      table.roll(18);
      const events = table.do({
        system: 'divine',
        command: {
          type: 'appease-wrath',
          characterId: PRIEST,
          appeasementId: 'zeus-atonement',
          wrathId: wrath?.id ?? '',
        },
      });
      expect(events.map(({ type }) => type)).toContain('traversal-change-ended');
      expect(isOpen(table, BRIDGE)).toBe(true);
      expect(table.campaign.effects.effects).toEqual([]);
    });

    it('does not depend on which came first', () => {
      const block = {
        type: 'change-traversal',
        changeId: 'storm',
        cause: { system: 'divine', id: 'test' },
        coordinates: [BRIDGE],
        effect: { kind: 'block' },
        rounds: null,
      } as const;
      const open = {
        ...block,
        changeId: 'way',
        cause: { system: 'exploration', id: 'test' },
        effect: { kind: 'open' },
      } as const;
      const results = [
        [block, open],
        [open, block],
      ].map((requests) => {
        const table = new Table();
        for (const request of requests) table.direct({ type: 'carry-out', request });
        const during = isOpen(table, BRIDGE);
        const request = {
          type: 'end-traversal-changes',
          cause: block.cause,
        } as const;
        table.direct({ type: 'carry-out', request });
        return [during, isOpen(table, BRIDGE)];
      });
      expect(results).toEqual([
        [false, true],
        [false, true],
      ]);
    });
  });
});

describe('modifiers', () => {
  it('5: equipment, an effect and a blessing each count once, in checks and in attacks', () => {
    const table = new Table();
    const melee = skill(table, ENGINEER, 'melee');
    const engineering = skill(table, ENGINEER, 'engineering');
    equip(table);
    expect(skill(table, ENGINEER, 'melee')).toBe(melee + 1);
    // A bridge is repaired with engineering, and the chances that players see use the same number.
    expect(skill(table, ENGINEER, 'engineering')).toBe(engineering + 1);
    table.stock();
    table.build('temple-of-ares', 'acropolis');
    expect(skill(table, ENGINEER, 'melee')).toBe(melee + 2);
    table.apply(ENGINEER, 'confused', 9);
    expect(skill(table, ENGINEER, 'melee')).toBe(melee + 2 - 2);
    table.apply(ENGINEER, 'divine-ares-fury', 9);
    expect(skill(table, ENGINEER, 'melee')).toBe(melee + 2 - 2 + 2);

    table.startAmbush([SOLDIER, ENGINEER]);
    table.combatTurnOf(ENGINEER);
    const enemy = table.campaign.combat?.enemies[0]?.participantId ?? '';
    const target = table.campaign.combat?.positions[enemy] ?? { q: 0, r: 0 };
    const use = { participantId: ENGINEER, abilityId: 'improvised-strike', target };
    const preview = previewCampaignAbility(table.campaign, use, table.rules);
    expect(preview && 'attacks' in preview && preview.attacks[0]?.modifiers).toEqual(
      expect.arrayContaining([{ id: 'skill.melee', value: melee + 2 }]),
    );
  });

  it('5: a check uses each of them once', () => {
    const chance = (table: Table) => {
      const [bridge] = describeCampaignEncounters(
        table.campaign,
        { characterId: ENGINEER },
        table.rules,
      ).filter(({ encounterId }) => encounterId === 'bridge-over-the-river');
      const repair = bridge?.choices.find(({ choiceId }) => choiceId === 'repair');
      return (repair?.check?.specification.modifiers ?? []).reduce(
        (sum, { value }) => sum + value,
        0,
      );
    };
    const table = new Table();
    table.move(ENGINEER, 1, 0);
    const before = chance(table);
    equip(table);
    expect(chance(table)).toBe(before + 1);
    table.roll(15);
    const events = table.choose(ENGINEER, 'bridge-over-the-river', 'repair');
    const check = events.find((event) => event.type === 'check-resolved');
    const { result } = check ?? {};
    expect(result && result.total - 15).toBe(before + 1);
  });

  it('5: gods change costs once, through the construction system', () => {
    const table = new Table();
    const costs = (campaign: CampaignState) =>
      describeCampaignConstruction(campaign, PHYSICIAN, 'storage', table.rules)
        .newBuildings.find(({ name }) => name === 'Harbor')
        ?.cost.materials.map(({ quantity }) => quantity);
    expect(costs(table.campaign)).toEqual([16, 8, 4]);
    // The content has no temple of Hephaestus yet, so his wrath is put there.
    const { divine } = table.campaign;
    const angry: CampaignState = {
      ...table.campaign,
      divine: {
        ...divine,
        nextCause: divine.nextCause + 1,
        wraths: [
          {
            id: 'wrath-1',
            endedParts: [],
            deityId: 'hephaestus',
            buildingId: 'old',
            duration: { clock: 'world', startedAt: 0, rounds: 5 },
          } as unknown as (typeof divine.wraths)[number],
        ],
      },
    };
    expect(costs(angry)).toEqual([20, 10, 5]);
  });
});

describe('health', () => {
  it('6 and 7: poison brings someone down, who has no turn until they recover', () => {
    const table = new Table();
    table.passRounds(1);
    const { currentHealth } = table.hero(PHYSICIAN).statistics;
    table.hurt(PHYSICIAN, currentHealth - 1);
    table.apply(PHYSICIAN, 'poisoned', 2);
    expect(table.hero(PHYSICIAN).condition).toBe('able');
    table.passRounds(1);
    expect(table.hero(PHYSICIAN)).toMatchObject({ condition: 'downed', canAct: false });
    const slot = () => table.overview.order.find((each) => each.participantId === PHYSICIAN);
    expect(slot()?.eligible).toBe(false);
    table.passRounds(1);
    expect(
      table.refusal({
        system: 'exploration',
        command: { type: 'start-turn', characterId: PHYSICIAN },
      }).ok,
    ).toBe(false);

    const events = table.do({
      system: 'effects',
      command: {
        type: 'perform-recovery',
        procedureId: 'settlement-recovery',
        performerId: PHYSICIAN,
        patientId: PHYSICIAN,
      },
    });
    expect(events.map(({ type }) => type)).toContain('eligibility-changed');
    expect(table.hero(PHYSICIAN)).toMatchObject({ condition: 'able', canAct: true });
    expect(slot()?.eligible).toBe(true);
    table.turnOf(PHYSICIAN);
    expect(table.overview.participantId).toBe(PHYSICIAN);
  });

  it('7: stabilizing in combat pays in combat and recovers through the effects', () => {
    const table = new Table();
    table.startAmbush([SOLDIER, PHYSICIAN]);
    table.hurt(SOLDIER, 999);
    expect(table.hero(SOLDIER).condition).toBe('downed');
    table.combatTurnOf(PHYSICIAN);
    const target = table.campaign.combat?.positions[SOLDIER] ?? { q: 0, r: 0 };
    const command = {
      type: 'use-ability',
      characterId: PHYSICIAN,
      abilityId: 'stabilize',
      target,
    } as const;
    table.roll(12);
    table.do({ system: 'combat', command });
    expect(table.hero(SOLDIER)).toMatchObject({ condition: 'downed', isStabilized: true });
    expect(table.overview.budgets?.action.remaining).toBe(1);

    // Combat would allow it again. The recovery refuses, and that takes everything back.
    const before = table.campaign;
    const refusal = table.refusal({ system: 'combat', command });
    expect(refusal.ok).toBe(false);
    expect(table.campaign).toBe(before);
    expect(table.overview.budgets?.action.remaining).toBe(1);

    table.fight();
    // Whoever is incapacitated afterwards waits at the settlement: a provisional policy.
    if (table.hero(SOLDIER).condition === 'incapacitated') {
      expect(table.hero(SOLDIER).position).toEqual({ q: 0, r: 0 });
    }
  });
});

describe('transactions', () => {
  it('8: a refusal of any system takes everything back', () => {
    const table = new Table();
    table.startAmbush();
    const before = serializeCampaign(table.campaign);
    const refusal = table.try({ system: 'exploration', command: { type: 'begin-round' } });
    expect(refusal.ok).toBe(false);
    expect(() =>
      table.direct({
        type: 'carry-out',
        request: {
          type: 'start-combat',
          combatId: 'second',
          arenaId: 'diagnostic-clearing',
          characterIds: [PRIEST],
          enemies: [{ participantId: 'e1', definitionId: 'diagnostic-bandit' }],
          cause: { system: 'exploration', id: 'test' },
        },
      }),
    ).toThrow('combat-in-progress');
    expect(serializeCampaign(table.campaign)).toEqual(before);
  });

  it('8: a combat that cannot start takes back the check, the points and the encounter', () => {
    const table = new Table();
    table.move(SOLDIER, -1, 0).move(SOLDIER, -2, 0).roll(2);
    const before = serializeCampaign(table.campaign);
    // Content that lost its arena after the campaign began.
    const { combat } = RULES;
    const broken = { ...combat, catalog: { ...combat.catalog, arenas: new Map() } };
    const attempt = () =>
      executeCampaignCommand(
        table.campaign,
        {
          system: 'encounters',
          command: {
            type: 'choose-in-encounter',
            encounterId: 'ambush-in-the-pass',
            choiceId: 'sneak',
            characterId: SOLDIER,
            performerId: SOLDIER,
            recipientId: SOLDIER,
            participantIds: [SOLDIER],
          },
        },
        { playerId: 'ana', expectedRevision: table.campaign.session.revision },
        { ...RULES, combat: broken },
      );
    expect(attempt).toThrow(RangeError);
    expect(serializeCampaign(table.campaign)).toEqual(before);
    // With the content in place, the same roll starts it.
    table.choose(SOLDIER, 'ambush-in-the-pass', 'sneak');
    expect(table.overview.mode).toBe('combat');
  });

  it('8: names what waits when systems never stop answering each other', () => {
    const table = new Table();
    const command = { system: 'exploration', command: { type: 'begin-round' } } as const;
    const authority = { playerId: 'ana', expectedRevision: table.campaign.session.revision };
    const rules = { ...RULES, maximumReactions: 0 };
    expect(() => executeCampaignCommand(table.campaign, command, authority, rules)).toThrow(
      'More than 0 reactions to one command. Still waiting: event round-started',
    );
  });

  it('9: refused commands use no random numbers', () => {
    const table = new Table();
    table.turnOf(ENGINEER);
    const before = table.campaign;
    const wall = {
      type: 'start-building',
      characterId: ENGINEER,
      definitionId: 'defensive-wall',
      place: { kind: 'settlement', siteId: 'gate' },
      source: 'storage',
    } as const;
    expect(table.refusal({ system: 'construction', command: wall }).reason).toBe(
      'approval-required',
    );
    table.refusal({
      system: 'exploration',
      command: { type: 'move-character', characterId: ENGINEER, destination: { q: 4, r: 0 } },
    });
    table.refusal({
      system: 'encounters',
      command: {
        type: 'choose-in-encounter',
        encounterId: 'bridge-over-the-river',
        choiceId: 'repair',
        characterId: ENGINEER,
        performerId: ENGINEER,
        recipientId: ENGINEER,
        participantIds: [ENGINEER],
      },
    });
    table.refusal({ system: 'combat', command: { type: 'begin-round' } });
    expect(table.campaign).toBe(before);
  });

  it('12: a command is carried out once, and only for the state that it was meant for', () => {
    const table = new Table();
    const command = { system: 'exploration', command: { type: 'begin-round' } } as const;
    const authority = { playerId: 'ana', expectedRevision: table.campaign.session.revision };
    table.do(command);
    expect(executeCampaignCommand(table.campaign, command, authority, RULES)).toMatchObject({
      ok: false,
      reason: 'stale-command',
    });
    expect(
      executeCampaignCommand(
        table.campaign,
        command,
        { playerId: 'nobody', expectedRevision: table.campaign.session.revision },
        RULES,
      ),
    ).toMatchObject({ ok: false, reason: 'unknown-player' });
    // A decision of the host is a new situation too.
    const { revision } = table.campaign.session;
    table.apply(SOLDIER, 'blessed', 1);
    expect(table.campaign.session.revision).toBe(revision + 1);
  });
});

/** A game with every system in it. */
function play(table: Table): Table {
  table.stock();
  table.demolish(table.build('temple-of-zeus', 'acropolis'));
  table.apply(SOLDIER, 'poisoned', 3);
  table.startAmbush([SOLDIER, ENGINEER, PHYSICIAN]);
  return table;
}

describe('determinism', () => {
  it('10: the same commands give the same states and the same events in the same order', () => {
    const [first, second] = [play(new Table()).fight(), play(new Table()).fight()];
    expect(serializeCampaign(second.campaign)).toEqual(serializeCampaign(first.campaign));
    expect(second.events).toEqual(first.events);
    expect(second.requests).toEqual(first.requests);
    const other = play(new Table({ seed: 'another' })).fight();
    expect(other.events).not.toEqual(first.events);
  });

  it('11: a restored campaign goes on in exactly the same way, also in the middle of a combat', () => {
    const table = play(new Table({ players: ['ana', 'ben'] }));
    table.combatTurnOf(SOLDIER);
    const copy = new Table({ players: ['ana', 'ben'] });
    copy.campaign = restored(table.campaign);
    expect(isSameCampaign(copy.campaign, table.campaign)).toBe(true);
    const from = [table.events.length, copy.events.length] as const;
    for (const each of [table, copy]) each.fight().passRounds(3);
    expect(copy.events.slice(from[1])).toEqual(table.events.slice(from[0]));
    expect(isSameCampaign(copy.campaign, table.campaign)).toBe(true);
  });

  it('11: every state of a game can be restored', () => {
    const table = play(new Table()).fight().passRounds(2);
    const replay = new Table();
    // `roll` is not a command, so the states are compared with themselves and not with a replay.
    expect(isSameCampaign(restored(table.campaign), table.campaign)).toBe(true);
    for (const { command, playerId } of table.log.slice(0, 40)) {
      if (!replay.try(command, playerId).ok) break;
      replay.do(command, playerId);
      expect(isSameCampaign(restored(replay.campaign), replay.campaign)).toBe(true);
    }
  });
});

describe('quests', () => {
  it('13: a milestone of the main line raises the level once', () => {
    const table = new Table().stock();
    expect(partyLevel(table.campaign.session.party)).toBe(1);
    // All four are at the settlement, so the harbor is the last thing that is missing.
    table.build('harbor', 'shore');
    expect(table.statusOf('diagnostic-expedition')).toBe('completed');
    expect(partyLevel(table.campaign.session.party)).toBe(2);
    expect(table.has('party-level-raised')).toBe(1);
    table.passRounds(3);
    expect(table.has('party-level-raised')).toBe(1);
    expect(partyLevel(restored(table.campaign).session.party)).toBe(2);
  });

  it('14: a milestone of a side quest does not', () => {
    const table = sideQuest();
    const milestones = table.events.filter((event) => event.type === 'quest-milestone-reached');
    expect(milestones).toMatchObject([{ milestoneId: 'diagnostic-river-crossed', line: 'side' }]);
    expect(partyLevel(table.campaign.session.party)).toBe(1);
    expect(table.has('party-level-raised')).toBe(0);
  });

  it('15: what nobody can carry waits on the tile', () => {
    const table = new Table();
    table.move(PRIEST, 0, 1).roll(20);
    // Whoever reads learns about the storehouse.
    table.choose(PRIEST, 'inscription-by-the-road', 'read');
    table.move(ENGINEER, 0, 1).move(ENGINEER, -1, 2);
    table.turnOf(ENGINEER);
    table.choose(ENGINEER, 'storehouse-in-the-grove', 'take-timber');
    const wood = () =>
      table
        .hero(ENGINEER)
        .inventory.slots.reduce(
          (sum, slot) =>
            slot?.kind === 'stack' && slot.itemId === 'wood' ? sum + slot.quantity : sum,
          0,
        );
    expect(wood()).toBe(20);
    const cache = table.campaign.session.caches.find(({ position }) => position.q === -1);
    expect(cache?.items).toEqual([{ kind: 'stack', itemId: 'wood', quantity: 15 }]);
    table.move(PHYSICIAN, 0, 1).move(PHYSICIAN, -1, 2);
    table.turnOf(PHYSICIAN);
    table.explore({
      type: 'collect-items',
      characterId: PHYSICIAN,
      cacheId: cache?.id ?? '',
      policy: 'partial',
    });
    expect(table.campaign.session.caches.some(({ id }) => id === cache?.id)).toBe(false);
  });
});

function sideQuest(): Table {
  const table = new Table();
  table.turnOf(PHYSICIAN);
  table.choose(PHYSICIAN, 'traveler-on-the-road', 'treat');
  expect(table.statusOf('diagnostic-timber-for-the-bridge')).toBe('active');
  table.move(ENGINEER, 1, 0).turnOf(ENGINEER).roll(17);
  table.choose(ENGINEER, 'bridge-over-the-river', 'repair');
  expect(table.statusOf('diagnostic-timber-for-the-bridge')).toBe('completed');
  return table;
}

describe('collective approval', () => {
  const temple = {
    type: 'start-building',
    characterId: ENGINEER,
    definitionId: 'temple-of-zeus',
    place: { kind: 'settlement', siteId: 'acropolis' },
    source: 'storage',
  } as const;

  it.each([
    [['ana'], 1],
    [['ana', 'ben'], 2],
    [['ana', 'ben', 'eva'], 2],
    [['ana', 'ben', 'eva', 'leo'], 3],
  ])('16: %j need %i votes for a building, however many characters each has', (players, votes) => {
    const table = new Table({ players }).stock();
    table.do({ system: 'campaign', command: { type: 'propose-construction', operation: temple } });
    const [proposal] = table.campaign.proposals;
    const others = players.filter((id) => id !== table.ownerOf(ENGINEER));
    for (let count = 1; count < votes; count++) {
      table.turnOf(ENGINEER);
      expect(table.refusal({ system: 'construction', command: temple }).reason).toBe(
        'approval-pending',
      );
      table.do(
        {
          system: 'campaign',
          command: {
            type: 'vote-on-proposal',
            proposalId: proposal?.proposalId ?? '',
            vote: 'approve',
          },
        },
        others[count - 1],
      );
    }
    table.turnOf(ENGINEER);
    table.do({ system: 'construction', command: temple });
    expect(table.campaign.construction.projects).toHaveLength(1);
    // It was for one time.
    expect(table.campaign.proposals).toEqual([]);
  });

  it('16: a temple is only demolished when everyone agrees', () => {
    const players = ['ana', 'ben', 'eva'];
    const table = new Table({ players }).stock();
    const buildingId = table.build('temple-of-zeus', 'acropolis');
    const operation = { type: 'demolish-building', characterId: ENGINEER, buildingId } as const;
    table.do({ system: 'campaign', command: { type: 'propose-construction', operation } });
    const proposalId = table.campaign.proposals[0]?.proposalId ?? '';
    const vote = (playerId: string, choice: 'approve' | 'reject') =>
      table.do(
        {
          system: 'campaign',
          command: { type: 'vote-on-proposal', proposalId, vote: choice },
        },
        playerId,
      );
    const [second = '', third = ''] = players.filter((id) => id !== table.ownerOf(ENGINEER));
    vote(second, 'approve');
    vote(third, 'reject');
    table.turnOf(ENGINEER);
    const demolish = { system: 'construction', command: operation } as const;
    expect(table.refusal(demolish).reason).toBe('approval-pending');
    vote(third, 'approve');
    table.do(demolish);
    expect(table.campaign.construction.buildings).toEqual([]);
  });

  it('does not use an approval for anything else', () => {
    const table = new Table().stock();
    table.do({ system: 'campaign', command: { type: 'propose-construction', operation: temple } });
    table.turnOf(ENGINEER);
    for (const other of [
      { ...temple, definitionId: 'temple-of-ares' },
      { ...temple, source: 'inventory' },
      { ...temple, place: { kind: 'settlement', siteId: 'agora' } },
    ] as const) {
      expect(table.refusal({ system: 'construction', command: other }).reason).toBe(
        'approval-required',
      );
    }
    table.turnOf(PRIEST);
    expect(
      table.refusal({ system: 'construction', command: { ...temple, characterId: PRIEST } }).reason,
    ).toBe('approval-required');
  });

  it('forgets a proposal that became something else', () => {
    const table = new Table({ players: ['ana', 'ben'] }).stock();
    const ares = { ...temple, definitionId: 'temple-of-ares' };
    table.do({ system: 'campaign', command: { type: 'propose-construction', operation: ares } });
    table.build('temple-of-zeus', 'acropolis');
    expect(table.campaign.proposals).toEqual([]);
    expect(table.events).toContainEqual({
      type: 'proposal-ended',
      proposalId: 'proposal-1',
      reason: 'outdated',
    });
  });

  it('needs none for crafting from the storage', () => {
    const table = new Table({ players: ['ana', 'ben'] }).stock();
    table.turnOf(PHYSICIAN).roll(12);
    table.do(
      {
        system: 'construction',
        command: {
          type: 'start-crafting',
          characterId: PHYSICIAN,
          recipeId: 'bandages',
          source: 'storage',
        },
      },
      table.ownerOf(PHYSICIAN),
    );
    expect(table.campaign.proposals).toEqual([]);
  });
});

it('end to end: the five systems of the second wave in one campaign', () => {
  const table = new Table({ players: ['ana', 'ben'] });
  // Encounters and quests.
  table.turnOf(PHYSICIAN);
  table.choose(PHYSICIAN, 'traveler-on-the-road', 'treat');
  // Construction, with the approval of both, and the gods.
  table.stock();
  const temple = table.build('temple-of-zeus', 'acropolis');
  // Effects.
  table.direct({ type: 'carry-out', request: applyTo(SOLDIER, 'poisoned', 6) });
  table.demolish(temple);
  // Combat, with the poison, the storm and the equipment.
  equip(table);
  table.startAmbush([SOLDIER, ENGINEER]);
  table.campaign = restored(table.campaign);
  table.fight().passRounds(6);
  // The main line.
  table.build('harbor', 'shore');
  table.move(SOLDIER, -1, 0).move(SOLDIER, 0, 0);
  expect(partyLevel(table.campaign.session.party)).toBe(2);
  expect(table.statusOf('ambush-in-the-pass')).not.toBe('combat');
  expect(table.campaign.divine.wraths).toEqual([]);
  expect(table.has('combat-ended')).toBe(1);
  expect(isSameCampaign(restored(table.campaign), table.campaign)).toBe(true);
});
