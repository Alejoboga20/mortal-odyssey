import {
  checkCampaignRules,
  deserializeCampaign,
  serializeCampaign,
  type CampaignStateData,
  type ExplorationTurns,
} from '@mortal-odyssey/game-core';
import { describe, expect, it } from 'vitest';

import { ENGINEER, RULES, SOLDIER, Table } from './table.js';

type Json = Record<string, unknown>;

const copied = ({ campaign }: Table): Json =>
  JSON.parse(JSON.stringify(serializeCampaign(campaign))) as Json;

/** What a save says when it is loaded with other values, by path, such as `combat.outcome`. */
function broken(table: Table, changes: Json): () => unknown {
  const data = copied(table);
  for (const [path, value] of Object.entries(changes)) {
    const keys = path.split('.');
    const last = keys.pop() ?? '';
    const parent = keys.reduce<Json>((inner, key) => inner[key] as Json, data);
    parent[last] = value;
  }
  return () => deserializeCampaign(data, RULES);
}

const proposal = {
  type: 'start-building',
  characterId: ENGINEER,
  definitionId: 'temple-of-zeus',
  place: { kind: 'settlement', siteId: 'acropolis' },
  source: 'storage',
} as const;

describe('a save that does not fit together', () => {
  it('needs a supported version', () => {
    expect(broken(new Table(), { version: 2 })).toThrow('Unsupported campaign data');
    expect(() => deserializeCampaign(null, RULES)).toThrow(RangeError);
    expect(() => deserializeCampaign([], RULES)).toThrow(RangeError);
  });

  it('has a combat exactly when exploration waits for it', () => {
    const table = new Table();
    table.startAmbush();
    const calm = copied(new Table());
    expect(broken(table, { combat: null })).toThrow('exploration and combat');
    expect(broken(table, { session: calm['session'] })).toThrow();
    expect(broken(table, { encounters: calm['encounters'] })).toThrow(
      /no encounter waits|is still to come/,
    );
  });

  it('has effects only for enemies that are there', () => {
    const table = new Table().stock();
    table.demolish(table.build('temple-of-ares', 'acropolis'));
    table.startAmbush();
    const index = table.campaign.effects.effects.findIndex(
      ({ subject }) => subject.kind === 'enemy',
    );
    const path = `effects.effects.${index}.subject.participantId`;
    expect(broken(table, { [path]: 'nobody' })).toThrow('subject of the effect');
  });

  it('means the same temple everywhere', () => {
    const table = new Table().stock();
    table.build('temple-of-zeus', 'acropolis');
    expect(broken(table, { 'divine.temple': null })).toThrow('the temple');
    expect(broken(table, { 'construction.buildings': [] })).toThrow('the temple');
  });

  it('has no level without its milestone', () => {
    const levels = [0, 1, 2, 3].map(
      (index) => [`session.party.characters.${index}.level`, 2] as const,
    );
    expect(
      broken(new Table(), {
        ...Object.fromEntries<unknown>(levels),
        'session.party.milestoneIds': ['diagnostic-ship-departs'],
      }),
    ).toThrow('a level without its milestone');
  });

  it('has nobody with a turn who is down', () => {
    const table = new Table();
    table.passRounds(1);
    table.hurt(SOLDIER, 999);
    const { participants } = table.campaign.session.turns as ExplorationTurns;
    const everyone = participants.map((slot) => ({ ...slot, eligible: true }));
    expect(broken(table, { 'session.turns.participants': everyone })).toThrow('is still to come');
  });

  it('has only proposals that its rules would make', () => {
    const table = new Table({ players: ['ana', 'ben'] });
    table.do({
      system: 'campaign',
      command: { type: 'propose-construction', operation: proposal },
    });
    const [made] = table.campaign.proposals;
    expect(broken(table, {})).not.toThrow();
    expect(broken(table, { 'proposals.0.requirement': 'unanimity' })).toThrow('outdated');
    expect(broken(table, { 'proposals.0.cost.drachmas': 0 })).toThrow('outdated');
    expect(broken(table, { 'proposals.0.voterIds': ['ana'] })).toThrow();
    expect(broken(table, { 'proposals.0.votes.stranger': 'approve' })).toThrow('vote');
    expect(broken(table, { 'proposals.0.proposalId': 'proposal-9' })).toThrow('identifier');
    expect(broken(table, { 'proposals.0.operation.type': 'steal' })).toThrow('Unknown operation');
    expect(broken(table, { proposals: [made, made] })).toThrow('repeated');
  });
});

it('has the version of every part', () => {
  const data: CampaignStateData = serializeCampaign(new Table().campaign);
  expect(data).toMatchObject({ version: 1, combat: null, proposals: [], proposalCount: 0 });
  expect(JSON.parse(JSON.stringify(data))).toEqual(data);
});

describe('content that does not fit together', () => {
  it('is found before a campaign begins', () => {
    expect(() => {
      checkCampaignRules(RULES);
    }).not.toThrow();
    const effects = new Map(RULES.effects.effects);
    effects.delete('burning');
    const arenas = new Map();
    expect(() => {
      checkCampaignRules({
        ...RULES,
        effects: { ...RULES.effects, effects },
        combat: { ...RULES.combat, catalog: { ...RULES.combat.catalog, arenas } },
        sanctuaries: [{ deityId: 'nobody', coordinate: { q: 0, r: 0 } }],
      });
    }).toThrow(/effect "burning" of combat.*arena "diagnostic-clearing".*god "nobody"/);
  });

  it('needs a recovery for every ability that stabilizes', () => {
    const { policies } = RULES;
    const recovery = { ...policies.recovery, stabilization: {} };
    expect(() => {
      checkCampaignRules({ ...RULES, policies: { ...policies, recovery } });
    }).toThrow('recovery procedure for "stabilize"');
  });
});
