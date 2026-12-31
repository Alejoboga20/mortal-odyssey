import {
  campaignCommandRefusal,
  describeCampaign,
  describeCampaignActions,
  describeCampaignCombat,
  describeCampaignConstruction,
  describeCampaignDivine,
  describeCampaignEncounters,
  describeCampaignParty,
  describeCampaignProposals,
  describeCampaignQuests,
  describeCampaignRecovery,
  describeExploration,
  previewCampaignMovement,
  serializeCampaign,
} from '@mortal-odyssey/game-core';
import { expect, it } from 'vitest';

import { ENGINEER, PHYSICIAN, RULES, SOLDIER, Table } from './table.js';

/** Freezes everything, so that a projection that changed anything would throw. */
function frozen<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(frozen);
  }
  return value;
}

/** Everything that an interface can ask. */
function askEverything({ campaign, rules }: Table): void {
  describeCampaign(campaign);
  describeCampaignParty(campaign, rules);
  describeExploration(campaign, rules);
  describeCampaignCombat(campaign, rules);
  describeCampaignEncounters(campaign, { characterId: SOLDIER }, rules);
  describeCampaignQuests(campaign, rules);
  describeCampaignConstruction(campaign, ENGINEER, 'storage', rules);
  describeCampaignProposals(campaign, rules);
  describeCampaignDivine(campaign, rules);
  describeCampaignActions(campaign, ENGINEER, rules);
  describeCampaignRecovery(campaign, { performerId: PHYSICIAN, patientId: SOLDIER }, rules);
  previewCampaignMovement(campaign, SOLDIER, { q: 0, r: 1 });
}

it('changes nothing and rolls nothing, in exploration and in combat', () => {
  const table = new Table({ players: ['ana', 'ben'] }).stock();
  table.build('temple-of-zeus', 'acropolis');
  table.apply(SOLDIER, 'poisoned', 5);
  for (const step of [() => undefined, () => table.startAmbush()]) {
    step();
    const before = serializeCampaign(table.campaign);
    const text = JSON.stringify(before);
    frozen(before);
    askEverything(table);
    expect(JSON.stringify(serializeCampaign(table.campaign))).toBe(text);
  }
});

it('tells whose turn it is, and what may be done with a reason why not', () => {
  const table = new Table({ players: ['ana', 'ben'] });
  table.turnOf(ENGINEER);
  expect(table.overview).toMatchObject({
    mode: 'exploration',
    level: 1,
    phase: 'turn-active',
    participantId: ENGINEER,
    playerId: table.ownerOf(ENGINEER),
  });
  const actions = describeCampaignActions(table.campaign, ENGINEER, table.rules);
  const refusalOf = (type: string) =>
    actions.find(({ command }) => command.command.type === type)?.refusal?.reason ?? null;
  expect(refusalOf('end-turn')).toBeNull();
  expect(refusalOf('collect-items')).toBeNull();
  expect(refusalOf('begin-round')).not.toBeNull();
  expect(
    campaignCommandRefusal(
      table.campaign,
      { system: 'exploration', command: { type: 'end-turn', characterId: ENGINEER } },
      table.ownerOf(PHYSICIAN),
      table.rules,
    ),
  ).not.toBeNull();
});

it('never shows what the party does not know', () => {
  const table = new Table();
  table.turnOf(ENGINEER);
  const known = table.campaign.session.exploration;
  const reachable = describeExploration(table.campaign, table.rules)?.reachable ?? [];
  expect(reachable.length).toBeGreaterThan(0);
  expect(known).toBeDefined();
  // Sight is one tile, so nothing farther can be reached, although the points would be enough.
  expect(
    reachable.every(({ coordinate: { q, r } }) => Math.max(Math.abs(q), Math.abs(r)) <= 1),
  ).toBe(true);
  expect(previewCampaignMovement(table.campaign, ENGINEER, { q: -3, r: 0 })).toEqual({
    found: false,
    reason: 'tile-not-discovered',
  });
  const encounters = describeCampaignEncounters(
    table.campaign,
    { characterId: ENGINEER },
    table.rules,
  );
  expect(encounters.map(({ encounterId }) => encounterId)).not.toContain('ambush-in-the-pass');
  const quests = describeCampaignQuests(table.campaign, table.rules);
  expect(quests.map(({ questId }) => questId)).toEqual(['diagnostic-expedition']);
  // The second objective is not open yet.
  expect(quests[0]?.objectives.map(({ objectiveId }) => objectiveId)).toEqual(['harbor']);
});

it('explains constructions with their cost, their obstacle and the approval that they need', () => {
  const table = new Table({ players: ['ana', 'ben'] }).stock();
  table.turnOf(ENGINEER);
  const options = () => describeCampaignConstruction(table.campaign, ENGINEER, 'storage', RULES);
  const temple = () => options().newBuildings.find(({ name }) => name === 'Temple of Zeus');
  expect(temple()).toMatchObject({
    obstacle: null,
    approval: { requirement: 'majority', proposalId: null, isApproved: false },
  });
  const command = temple()?.command;
  if (command?.type !== 'start-building') throw new Error('No temple');
  table.do({ system: 'campaign', command: { type: 'propose-construction', operation: command } });
  expect(temple()?.approval).toMatchObject({ proposalId: 'proposal-1', isApproved: false });
  expect(describeCampaignProposals(table.campaign, RULES)).toMatchObject([
    { approvals: 1, approvalsNeeded: 2, isApproved: false, isCurrent: true },
  ]);
  // Crafting asks nobody. The sword has no forge yet.
  const sword = options().recipes.find(({ name }) => name === 'Bronze sword');
  expect(sword?.approval).toBeNull();
  expect(sword?.obstacle?.ok).toBe(false);
});

it('offers treatments only for what can be treated', () => {
  const table = new Table();
  table.apply(SOLDIER, 'poisoned', 9);
  table.turnOf(PHYSICIAN);
  const treatments = describeCampaignRecovery(
    table.campaign,
    { performerId: PHYSICIAN, patientId: SOLDIER },
    RULES,
  ).filter(({ procedure }) => procedure.id === 'treat');
  expect(treatments).toHaveLength(1);
  expect(treatments[0]?.refusal).toBeNull();
  const [treatment] = treatments;
  if (!treatment) throw new Error('No treatment');
  table.roll(18);
  table.do(treatment.command);
  expect(table.hero(SOLDIER).effects).toEqual([]);
});
