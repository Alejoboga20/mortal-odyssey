import { type CampaignPolicies } from '@mortal-odyssey/game-core';
import { describe, expect, it } from 'vitest';

import { ENGINEER, PHYSICIAN, PRIEST, RULES, SOLDIER, Table } from './table.js';

/* The decisions that the design leaves open are configuration. Each works in more than one way. */

const withPolicies = (policies: Partial<CampaignPolicies>) => ({
  ...RULES,
  policies: { ...RULES.policies, ...policies },
});

describe('time after a combat', () => {
  it('can pass, and then the effects of the world count it', () => {
    const table = new Table({ rules: withPolicies({ worldRoundsPerCombat: 2 }) });
    table.move(SOLDIER, -1, 0).move(SOLDIER, -2, 0);
    table.apply(PRIEST, 'poisoned', 5);
    const { currentHealth } = table.hero(PRIEST).statistics;
    const { worldRounds } = table.overview;
    table.choose(SOLDIER, 'ambush-in-the-pass', 'fight', [SOLDIER, ENGINEER]);
    table.fight();
    expect(table.overview.worldRounds).toBe(worldRounds + 2);
    expect(table.hero(PRIEST).statistics.currentHealth).toBe(currentHealth - 2);
  });
});

describe('whoever is incapacitated', () => {
  const afterFall = (incapacitated: CampaignPolicies['incapacitated']) => {
    const table = new Table({ rules: withPolicies({ incapacitated }) });
    table.startAmbush([SOLDIER, ENGINEER]);
    table.hurt(SOLDIER, 999);
    table.direct({ type: 'withdraw-from-combat' });
    return table;
  };

  it('stays where they fell, or waits at the settlement', () => {
    expect(afterFall('stay').hero(SOLDIER)).toMatchObject({
      condition: 'incapacitated',
      position: { q: -2, r: 0 },
    });
    const table = afterFall('return-to-settlement');
    expect(table.hero(SOLDIER)).toMatchObject({
      condition: 'incapacitated',
      position: { q: 0, r: 0 },
    });
    expect(table.has('character-relocated')).toBe(1);
    table.do({
      system: 'effects',
      command: {
        type: 'perform-recovery',
        procedureId: 'settlement-recovery',
        performerId: SOLDIER,
        patientId: SOLDIER,
      },
    });
    expect(table.hero(SOLDIER).condition).toBe('able');
  });

  it('leaves the encounter as the content says', () => {
    // Withdrawing is not a defeat: the bandits stay.
    expect(afterFall('stay').statusOf('ambush-in-the-pass')).toBe('in-progress');
  });
});

describe('who may take others into an encounter', () => {
  it.each([
    ['whole-party', true],
    ['own-characters', false],
  ] as const)('%s', (encounterConsent, isAllowed) => {
    const table = new Table({
      players: ['ana', 'ben'],
      rules: withPolicies({ encounterConsent }),
    });
    const other = [ENGINEER, PHYSICIAN, PRIEST].find(
      (id) => table.ownerOf(id) !== table.ownerOf(SOLDIER),
    );
    table.move(SOLDIER, -1, 0).move(SOLDIER, -2, 0);
    const participantIds = [SOLDIER, other ?? ''];
    const result = table.try({
      system: 'encounters',
      command: {
        type: 'choose-in-encounter',
        encounterId: 'ambush-in-the-pass',
        choiceId: 'fight',
        characterId: SOLDIER,
        performerId: SOLDIER,
        recipientId: SOLDIER,
        participantIds,
      },
    });
    expect(result.ok).toBe(isAllowed);
  });
});

describe('approvals that the design leaves open', () => {
  it('can ask for field structures too', () => {
    const { approvals } = RULES.policies;
    const rules = withPolicies({ approvals: { ...approvals, fieldStructures: 'majority' } });
    const operation = {
      type: 'start-building',
      characterId: ENGINEER,
      definitionId: 'field-camp',
      place: { kind: 'field', coordinate: { q: 0, r: 1 } },
      source: 'inventory',
    } as const;
    const command = { system: 'construction', command: operation } as const;
    const strict = new Table({ rules });
    strict.turnOf(ENGINEER);
    expect(strict.refusal(command).reason).toBe('approval-required');
    const free = new Table();
    free.turnOf(ENGINEER);
    free.do(command);
    expect(
      free.refusal({
        system: 'campaign',
        command: { type: 'propose-construction', operation },
      }).ok,
    ).toBe(false);
  });
});

it('gives the host directives for what no player decides', () => {
  const table = new Table();
  table.direct({ type: 'pass-world-rounds', rounds: 3, reason: 'a journey' });
  expect(table.overview.worldRounds).toBe(3);
  table.direct({ type: 'change-fatigue', characterId: SOLDIER, amount: 5, reason: 'test' });
  expect(table.hero(SOLDIER).fatigue).toBe(5);
});
