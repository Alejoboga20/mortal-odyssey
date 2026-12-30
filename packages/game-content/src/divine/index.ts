import type { DivineDefinitions } from '@mortal-odyssey/game-core';

import { ARES } from './ares.js';
import { HEPHAESTUS } from './hephaestus.js';
import { DEITIES_WITHOUT_CONTENT } from './pantheon.js';
import { DIVINE_RULES } from './rules.js';
import { ZEUS } from './zeus.js';

export { DIVINE_EFFECTS } from './effects.js';

/** Pass it to `createDivineCatalog` of `game-core`, which validates it. */
export const DIVINE_DEFINITIONS: DivineDefinitions = {
  rules: DIVINE_RULES,
  deities: [ZEUS, ARES, HEPHAESTUS, ...DEITIES_WITHOUT_CONTENT],
  // Those of quests belong to the campaigns, which do not exist yet.
  rewards: [
    {
      id: 'ares-victory',
      trigger: { type: 'combat-ended', outcome: 'victory' },
      deityId: 'ares',
      favor: 3,
    },
  ],
};
