import type { CharacterDefinitions } from '@mortal-odyssey/game-core';

import { PROFESSIONS } from './professions.js';
import { CHARACTER_RULES } from './rules.js';
import { SKILLS } from './skills.js';
import { TECHNIQUES } from './techniques.js';

/** Pass it to `createCharacterCatalog` of `game-core`, which validates it. */
export const CHARACTER_DEFINITIONS: CharacterDefinitions = {
  rules: CHARACTER_RULES,
  skills: SKILLS,
  techniques: TECHNIQUES,
  professions: PROFESSIONS,
};
