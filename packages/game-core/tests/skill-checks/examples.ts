import {
  BINARY_OUTCOME_POLICY,
  type CheckModifier,
  type OutcomePolicy,
  PROVISIONAL_D20_OUTCOME_POLICY,
  type SkillCheckSpecification,
} from '../../src/index.js';

// Diagnostic data. The numbers are invented for these tests and are not game content.

const D20 = { count: 1, sides: 20 };

/** What a character system could supply. */
export const attribute = (id: string, value: number): CheckModifier => ({
  id: `attribute.${id}`,
  source: 'attribute',
  label: `attribute.${id}`,
  value,
});

export const skill = (id: string, value: number): CheckModifier => ({
  id: `skill.${id}`,
  source: 'skill',
  label: `skill.${id}`,
  value,
});

/** What an inventory system could supply. */
export const equipment = (id: string, value: number): CheckModifier => ({
  id: `equipment.${id}`,
  source: 'equipment',
  label: `equipment.${id}`,
  value,
});

/** The example of section 07 of the Game Design Document: +7 against 15. */
export const repairBridge: SkillCheckSpecification = {
  checkId: 'example.repair-bridge',
  dice: D20,
  difficulty: 15,
  modifiers: [attribute('intellect', 1), skill('engineering', 4), equipment('tools', 2)],
  policy: PROVISIONAL_D20_OUTCOME_POLICY,
};

/** Criticals only when the total agrees. */
export const cautiousPolicy: OutcomePolicy = {
  id: 'example.cautious',
  criticalFailure: { naturalAtMost: 2, condition: 'with-qualifying-total' },
  partialSuccess: { maxShortfall: 2 },
  criticalSuccess: { naturalAtLeast: 19, condition: 'with-qualifying-total' },
};

export const treatInjury: SkillCheckSpecification = {
  checkId: 'example.treat-injury',
  dice: D20,
  difficulty: 12,
  modifiers: [
    attribute('intellect', 1),
    skill('medicine', 3),
    { id: 'fatigue', source: 'fatigue', label: 'fatigue', value: -2 },
  ],
  policy: cautiousPolicy,
};

export const readInscription: SkillCheckSpecification = {
  checkId: 'example.read-inscription',
  dice: D20,
  difficulty: 13,
  modifiers: [attribute('intellect', 2), skill('research', 2)],
  policy: {
    id: 'example.no-criticals',
    criticalFailure: null,
    partialSuccess: { maxShortfall: 4 },
    criticalSuccess: null,
  },
};

export const persuadeMerchant: SkillCheckSpecification = {
  checkId: 'example.persuade-merchant',
  dice: D20,
  difficulty: 14,
  modifiers: [attribute('charisma', -1), skill('persuasion', 0)],
  policy: {
    id: 'example.no-disaster',
    criticalFailure: null,
    partialSuccess: { maxShortfall: 3 },
    criticalSuccess: { naturalAtLeast: 20, condition: 'always' },
  },
};

export const findHiddenObject: SkillCheckSpecification = {
  checkId: 'example.find-hidden-object',
  dice: D20,
  difficulty: 11,
  modifiers: [
    attribute('wisdom', 1),
    skill('perception', 2),
    { id: 'darkness', source: 'environment', label: 'darkness', value: -4 },
  ],
  policy: BINARY_OUTCOME_POLICY,
};

export const interpretRitual: SkillCheckSpecification = {
  checkId: 'example.interpret-ritual',
  dice: D20,
  difficulty: 30,
  modifiers: [
    attribute('wisdom', 2),
    skill('religion', 4),
    { id: 'favor', source: 'divine-favor', label: 'favor', value: 1 },
    { id: 'wrath', source: 'divine-wrath', label: 'wrath', value: -3 },
  ],
  policy: PROVISIONAL_D20_OUTCOME_POLICY,
};

export const EXAMPLES = [
  repairBridge,
  treatInjury,
  readInscription,
  persuadeMerchant,
  findHiddenObject,
  interpretRitual,
];
