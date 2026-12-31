import {
  acquireItems,
  BASIC_RESOURCES,
  createCampaign,
  createCharacter,
  createCharacterCatalog,
  createCharacterInventory,
  createCombatCatalog,
  createConstructionCatalog,
  createDivineCatalog,
  createEffectsRules,
  createEncounterCatalog,
  createHexBoard,
  createItemCatalog,
  createParty,
  createRandom,
  describeCampaign,
  describeCampaignCombat,
  describeCampaignParty,
  distributeCharacters,
  executeCampaignCommand,
  executeCampaignDirective,
  hexDistance,
  PROVISIONAL_EQUIPMENT_SLOTS,
  PROVISIONAL_EXPLORATION_TURN_CONFIG,
  PROVISIONAL_INVENTORY_CAPACITY,
  type ApplyEffectRequest,
  type CampaignCommand,
  type CampaignDirective,
  type CampaignEvent,
  type CampaignProposalOperation,
  type CampaignRefusal,
  type CampaignRules,
  type CampaignState,
  type CampaignTransition,
  type IntegrationRequest,
  type SessionCommand,
} from '@mortal-odyssey/game-core';

import {
  CHARACTER_DEFINITIONS,
  COMBAT_DEFINITIONS,
  CONSTRUCTION_DEFINITIONS,
  DIAGNOSTIC_CAMPAIGN,
  DIVINE_DEFINITIONS,
  EFFECTS_DEFINITIONS,
  ITEMS,
  PROVISIONAL_CAMPAIGN_POLICIES,
  PROVISIONAL_COMBAT_RULES,
  PROVISIONAL_CONSTRUCTION_SETTINGS,
  PROVISIONAL_ENCOUNTER_ACTION_COSTS,
  PROVISIONAL_SESSION_SETTINGS,
  REFERENCE_ENCOUNTER_CONTENT,
  REFERENCE_ENCOUNTER_PLACEMENTS,
} from '../../src/index.js';

/*
 * The diagnostic campaign with every real engine and the real content. Tests change only what a player
 * or the host could, except for `roll`, which chooses the next natural roll of a check.
 */

export const [ENGINEER, PHYSICIAN, SOLDIER, PRIEST] = [
  'character-1',
  'character-2',
  'character-3',
  'character-4',
] as const;
export const EVERYONE = [ENGINEER, PHYSICIAN, SOLDIER, PRIEST];

const characters = createCharacterCatalog(CHARACTER_DEFINITIONS);
const items = createItemCatalog(
  [...BASIC_RESOURCES, ...ITEMS, ...DIAGNOSTIC_CAMPAIGN.items],
  PROVISIONAL_EQUIPMENT_SLOTS,
);
const catalogs = { characters, items };
const definitions = { ...CONSTRUCTION_DEFINITIONS, sites: DIAGNOSTIC_CAMPAIGN.sites };

export const RULES: CampaignRules = {
  session: {
    ...catalogs,
    ...PROVISIONAL_SESSION_SETTINGS,
    carryingCapacity: PROVISIONAL_INVENTORY_CAPACITY,
    turn: {
      ...PROVISIONAL_EXPLORATION_TURN_CONFIG,
      // Enough to get anywhere, so that no test depends on the dice of a walk.
      movement: { id: 'test-movement', dice: { count: 1, sides: 6, modifier: 6 } },
    },
  },
  combat: { catalog: createCombatCatalog(COMBAT_DEFINITIONS), rules: PROVISIONAL_COMBAT_RULES },
  construction: {
    ...PROVISIONAL_CONSTRUCTION_SETTINGS,
    catalog: createConstructionCatalog(definitions, catalogs),
  },
  encounters: {
    catalog: createEncounterCatalog(REFERENCE_ENCOUNTER_CONTENT, catalogs),
    actionCosts: PROVISIONAL_ENCOUNTER_ACTION_COSTS,
  },
  effects: createEffectsRules(EFFECTS_DEFINITIONS, catalogs),
  divine: createDivineCatalog(DIVINE_DEFINITIONS, catalogs),
  policies: PROVISIONAL_CAMPAIGN_POLICIES,
  sanctuaries: DIAGNOSTIC_CAMPAIGN.sanctuaries,
};

interface TableOptions {
  readonly players?: readonly string[];
  readonly seed?: string;
  readonly rules?: CampaignRules;
}

export class Table {
  campaign: CampaignState;
  readonly rules: CampaignRules;
  /** Everything that was committed. */
  readonly events: CampaignEvent[] = [];
  readonly requests: IntegrationRequest[] = [];
  /** What was sent, to play it again. */
  readonly log: { readonly playerId: string; readonly command: CampaignCommand }[] = [];

  constructor({ players = ['ana'], seed = 'campaign', rules = RULES }: TableOptions = {}) {
    this.rules = rules;
    const { heroes, tiles, settlement, caches, scenarioId } = DIAGNOSTIC_CAMPAIGN;
    const ids = heroes.map(({ id }) => id);
    const created = createCampaign(
      {
        session: {
          scenarioId,
          seed,
          settlement,
          caches,
          party: createParty(
            characters,
            heroes.map(({ id, name, professionId }) =>
              createCharacter(characters, { id, name, professionId }),
            ),
          ),
          ownership: distributeCharacters(ids, players),
          board: createHexBoard(tiles),
          positions: Object.fromEntries(ids.map((id) => [id, settlement])),
          inventories: Object.fromEntries(
            heroes.map(({ id, items: carried, drachmas }) => [
              id,
              {
                ...acquireItems(
                  createCharacterInventory(id),
                  carried,
                  { catalog: items, capacity: PROVISIONAL_INVENTORY_CAPACITY },
                  'all-or-nothing',
                ).inventory,
                drachmas,
              },
            ]),
          ),
        },
        encounters: REFERENCE_ENCOUNTER_PLACEMENTS,
      },
      rules,
    );
    this.campaign = created.campaign;
    this.events.push(...created.events);
  }

  get overview() {
    return describeCampaign(this.campaign);
  }

  hero(characterId: string) {
    const found = describeCampaignParty(this.campaign, this.rules).find(
      (each) => each.characterId === characterId,
    );
    if (!found) throw new Error(`No ${characterId}`);
    return found;
  }

  ownerOf(characterId: string): string {
    return this.campaign.session.ownership.owners[characterId] ?? '';
  }

  /** Whoever plays the character of the command, or the first player. */
  playerFor({ command }: CampaignCommand): string {
    if ('characterId' in command) return this.ownerOf(command.characterId);
    if ('performerId' in command) return this.ownerOf(command.performerId);
    if ('operation' in command) return this.ownerOf(command.operation.characterId);
    return this.campaign.session.ownership.playerIds[0] ?? '';
  }

  try(command: CampaignCommand, playerId = this.playerFor(command)): CampaignTransition {
    return executeCampaignCommand(
      this.campaign,
      command,
      { playerId, expectedRevision: this.campaign.session.revision },
      this.rules,
    );
  }

  refusal(command: CampaignCommand, playerId?: string): CampaignRefusal {
    const result = this.try(command, playerId);
    if (result.ok) throw new Error(`Expected a refusal of ${JSON.stringify(command)}`);
    return result;
  }

  /** The events of this command. */
  do(command: CampaignCommand, playerId = this.playerFor(command)): readonly CampaignEvent[] {
    this.log.push({ playerId, command });
    return this.#keep(this.try(command, playerId), command);
  }

  direct(directive: CampaignDirective): readonly CampaignEvent[] {
    return this.#keep(executeCampaignDirective(this.campaign, directive, this.rules), directive);
  }

  #keep(result: CampaignTransition, what: unknown): readonly CampaignEvent[] {
    if (!result.ok) throw new Error(`${JSON.stringify(what)}: ${JSON.stringify(result)}`);
    this.campaign = result.campaign;
    this.events.push(...result.events);
    this.requests.push(...result.requests);
    return result.events;
  }

  explore(command: SessionCommand): readonly CampaignEvent[] {
    return this.do({ system: 'exploration', command });
  }

  /** The next check of a character has this natural roll. */
  roll(naturalRoll: number): this {
    const { session } = this.campaign;
    const random = { ...session.random, checks: rollOf(naturalRoll) };
    this.campaign = { ...this.campaign, session: { ...session, random } };
    return this;
  }

  /** Lets everyone else pass until this character has an active turn. */
  turnOf(characterId: string): this {
    for (let step = 0; step < 20; step++) {
      const { participantId, phase } = this.overview;
      if (phase === 'between-rounds') this.explore({ type: 'begin-round' });
      else if (phase === 'awaiting-turn') {
        this.explore({ type: 'start-turn', characterId: participantId ?? '' });
      } else if (participantId === characterId) return this;
      else this.explore({ type: 'end-turn', characterId: participantId ?? '' });
    }
    throw new Error(`${characterId} has no turn`);
  }

  /** Completes rounds of the world in which nobody does anything. */
  passRounds(rounds: number): this {
    const target = this.overview.worldRounds + rounds;
    for (let step = 0; this.overview.worldRounds < target; step++) {
      if (step > 200) throw new Error('No round is completed');
      const { participantId, phase } = this.overview;
      const characterId = participantId ?? '';
      if (phase === 'between-rounds') this.explore({ type: 'begin-round' });
      else if (phase === 'awaiting-turn') this.explore({ type: 'start-turn', characterId });
      else this.explore({ type: 'end-turn', characterId });
    }
    return this;
  }

  move(characterId: string, q: number, r: number): this {
    this.turnOf(characterId);
    this.explore({ type: 'move-character', characterId, destination: { q, r } });
    return this;
  }

  choose(
    characterId: string,
    encounterId: string,
    choiceId: string,
    participantIds: readonly string[] = [characterId],
  ): readonly CampaignEvent[] {
    return this.do({
      system: 'encounters',
      command: {
        type: 'choose-in-encounter',
        encounterId,
        choiceId,
        characterId,
        performerId: characterId,
        recipientId: characterId,
        participantIds,
      },
    });
  }

  /** Everyone votes, and then it is carried out. */
  approve(operation: CampaignProposalOperation): void {
    this.do({ system: 'campaign', command: { type: 'propose-construction', operation } });
    const proposalId = this.campaign.proposals.at(-1)?.proposalId ?? '';
    const proposer = this.ownerOf(operation.characterId);
    for (const playerId of this.campaign.session.ownership.playerIds) {
      if (playerId === proposer) continue;
      const command = { type: 'vote-on-proposal', proposalId, vote: 'approve' } as const;
      this.do({ system: 'campaign', command }, playerId);
    }
  }

  /** From the supplies at the settlement into the storage. Takes the engineer one round. */
  stock(): this {
    for (const characterId of EVERYONE) {
      this.turnOf(characterId);
      this.explore({
        type: 'collect-items',
        characterId,
        cacheId: 'supplies',
        policy: 'partial',
      });
      this.explore({
        type: 'deposit-items',
        characterId,
        items: 'all-resources',
        policy: 'partial',
      });
    }
    return this;
  }

  /** Approves, pays and finishes a building of the settlement. The check always succeeds. */
  build(definitionId: string, siteId: string): string {
    const characterId = ENGINEER;
    const operation = {
      type: 'start-building',
      characterId,
      definitionId,
      place: { kind: 'settlement', siteId },
      source: 'storage',
    } as const;
    this.approve(operation);
    this.turnOf(characterId);
    this.do({ system: 'construction', command: operation });
    for (;;) {
      const project = this.campaign.construction.projects.at(-1);
      if (!project) break;
      this.passRounds(1).turnOf(characterId).roll(15);
      const { projectId } = project;
      this.do({
        system: 'construction',
        command: { type: 'work-on-project', characterId, projectId, source: 'storage' },
      });
    }
    return this.campaign.construction.buildings.at(-1)?.buildingId ?? '';
  }

  demolish(buildingId: string, characterId: string = ENGINEER): readonly CampaignEvent[] {
    const operation = { type: 'demolish-building', characterId, buildingId } as const;
    this.approve(operation);
    this.turnOf(characterId);
    return this.do({ system: 'construction', command: operation });
  }

  apply(
    characterId: string,
    definitionId: string,
    rounds: number | null = null,
    effectId = `test-${definitionId}`,
  ): readonly CampaignEvent[] {
    return this.direct({
      type: 'carry-out',
      request: applyTo(characterId, definitionId, rounds, effectId),
    });
  }

  hurt(characterId: string, amount: number): readonly CampaignEvent[] {
    return this.direct({
      type: 'carry-out',
      request: {
        type: 'change-health',
        subject: { kind: 'character', characterId },
        amount: -amount,
        cause: { system: 'exploration', id: 'test' },
      },
    });
  }

  /** Walks to the pass and starts the ambush. */
  startAmbush(participantIds: readonly string[] = [SOLDIER, ENGINEER]): readonly CampaignEvent[] {
    this.move(SOLDIER, -1, 0).move(SOLDIER, -2, 0);
    return this.choose(SOLDIER, 'ambush-in-the-pass', 'fight', participantIds);
  }

  /** One step of a simple fighter: goes to the nearest enemy and uses the first ability that works. */
  fightStep(): void {
    const { phase, participantId } = this.overview;
    if (phase === 'between-rounds') {
      this.do({ system: 'combat', command: { type: 'begin-round' } });
      return;
    }
    const view = describeCampaignCombat(this.campaign, this.rules);
    if (!view || participantId === null) throw new Error('Nobody fights');
    if (view.isEnemyTurn) {
      this.do({ system: 'combat', command: { type: 'advance-enemy' } });
      return;
    }
    const characterId = participantId;
    if (phase === 'awaiting-turn') {
      this.do({ system: 'combat', command: { type: 'start-turn', characterId } });
      return;
    }
    const self = view.combatants.find((each) => each.participantId === characterId);
    const enemies = view.combatants.filter(
      ({ side, condition }) => side === 'enemies' && condition === 'able',
    );
    const [target] = [...enemies].sort(
      (a, b) =>
        hexDistance(self?.position ?? a.position, a.position) -
        hexDistance(self?.position ?? b.position, b.position),
    );
    if (!target) throw new Error('No enemy is left');
    for (const abilityId of ['sword-slash', 'improvised-strike']) {
      const command = {
        type: 'use-ability',
        characterId,
        abilityId,
        target: target.position,
      } as const;
      if (!this.try({ system: 'combat', command }).ok) continue;
      this.do({ system: 'combat', command });
      return;
    }
    const near = (at: { readonly q: number; readonly r: number }) =>
      hexDistance(at, target.position);
    const [closest] = [...view.reachable].sort((a, b) => near(a.coordinate) - near(b.coordinate));
    const isCloser = closest && self && near(closest.coordinate) < near(self.position);
    this.do({
      system: 'combat',
      command: isCloser
        ? { type: 'move', characterId, destination: closest.coordinate }
        : { type: 'end-turn', characterId },
    });
  }

  /** Lets everyone else pass until this character has an active turn in the combat. */
  combatTurnOf(characterId: string): this {
    for (let step = 0; step < 60; step++) {
      const { phase, participantId } = this.overview;
      const isEnemy = participantId !== null && !EVERYONE.some((id) => id === participantId);
      if (phase === 'between-rounds') {
        this.do({ system: 'combat', command: { type: 'begin-round' } });
      } else if (isEnemy) this.do({ system: 'combat', command: { type: 'advance-enemy' } });
      else if (phase === 'awaiting-turn') {
        const command = { type: 'start-turn', characterId: participantId ?? '' } as const;
        this.do({ system: 'combat', command });
      } else if (participantId === characterId) return this;
      else {
        const command = { type: 'end-turn', characterId: participantId ?? '' } as const;
        this.do({ system: 'combat', command });
      }
    }
    throw new Error(`${characterId} has no turn`);
  }

  fight(): this {
    for (let step = 0; this.campaign.combat; step++) {
      if (step > 500) throw new Error('The combat does not end');
      this.fightStep();
    }
    return this;
  }

  has(type: CampaignEvent['type'], events: readonly CampaignEvent[] = this.events): number {
    return events.filter((event) => event.type === type).length;
  }

  statusOf(id: string): string | undefined {
    const { encounters, quests } = this.campaign.encounters;
    return (
      encounters.find(({ encounterId }) => encounterId === id)?.status ??
      quests.find(({ questId }) => questId === id)?.status
    );
  }
}

export const applyTo = (
  characterId: string,
  definitionId: string,
  rounds: number | null,
  effectId = `test-${definitionId}`,
): ApplyEffectRequest => ({
  type: 'apply-effect',
  effectId,
  definitionId,
  subject: { kind: 'character', characterId },
  cause: { system: 'exploration', id: 'test' },
  duration: rounds === null ? null : { clock: 'world', rounds },
});

export function rollOf(naturalRoll: number) {
  for (let seed = 0; ; seed++) {
    const random = createRandom(`roll ${seed}`);
    const state = random.serialize();
    if (random.nextInt(1, 20) === naturalRoll) return state;
  }
}
