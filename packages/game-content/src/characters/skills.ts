import type { SkillDefinition } from '@mortal-odyssey/game-core';

/** The candidates of section 07 of the Game Design Document. */
export const SKILLS: readonly SkillDefinition[] = [
  { id: 'engineering', name: 'Engineering', attributeId: 'INT' },
  { id: 'fabrication', name: 'Fabrication', attributeId: 'INT' },
  { id: 'medicine', name: 'Medicine', attributeId: 'INT' },
  { id: 'herbalism', name: 'Herbalism', attributeId: 'WIS' },
  { id: 'research', name: 'Research', attributeId: 'INT' },
  { id: 'philosophy', name: 'Philosophy', attributeId: 'WIS' },
  { id: 'persuasion', name: 'Persuasion', attributeId: 'CHA' },
  { id: 'melee', name: 'Melee', attributeId: 'STR' },
  { id: 'defense', name: 'Defense', attributeId: 'CON' },
  { id: 'athletics', name: 'Athletics', attributeId: 'STR' },
  { id: 'marksmanship', name: 'Marksmanship', attributeId: 'DEX' },
  { id: 'tracking', name: 'Tracking', attributeId: 'WIS' },
  { id: 'perception', name: 'Perception', attributeId: 'WIS' },
  { id: 'survival', name: 'Survival', attributeId: 'CON' },
  { id: 'religion', name: 'Religion', attributeId: 'WIS' },
  { id: 'trade', name: 'Trade', attributeId: 'CHA' },
  { id: 'navigation', name: 'Navigation', attributeId: 'WIS' },
  { id: 'stealth', name: 'Stealth', attributeId: 'DEX' },
];
