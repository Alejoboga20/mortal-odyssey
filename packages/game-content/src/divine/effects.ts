import type { ContentMetadata, EffectDefinition } from '@mortal-odyssey/game-core';

const PROVISIONAL: ContentMetadata = {
  balance: 'provisional',
  notes: 'Numbers and stacking: placeholders. GDD section 13.',
};

/**
 * The effects that the gods ask for. The effects system applies them, as part of
 * `EFFECTS_DEFINITIONS`. Asking for one again makes it last longer and never
 * stronger, and only the gods end their wrath. PROVISIONAL: every number.
 */
export const DIVINE_EFFECTS: readonly EffectDefinition[] = [
  {
    id: 'divine-zeus-aegis',
    name: 'Aegis',
    category: 'blessing',
    subjects: ['character'],
    durations: ['world', 'combat'],
    stacking: { kind: 'refresh', refresh: 'longest' },
    removal: 'anyone',
    source: 'divine-favor',
    modifiers: [{ target: { type: 'statistic', id: 'defense' }, value: 2 }],
    metadata: PROVISIONAL,
  },
  {
    id: 'divine-zeus-storm-winds',
    name: 'Storm winds',
    category: 'curse',
    subjects: ['character'],
    durations: ['world', 'combat'],
    stacking: { kind: 'refresh', refresh: 'longest' },
    removal: 'cause-system',
    source: 'divine-wrath',
    modifiers: [{ target: { type: 'statistic', id: 'movementModifier' }, value: -1 }],
    metadata: PROVISIONAL,
  },
  {
    id: 'divine-ares-fury',
    name: 'Battle fury',
    category: 'blessing',
    subjects: ['character'],
    durations: ['world', 'combat'],
    stacking: { kind: 'refresh', refresh: 'longest' },
    removal: 'anyone',
    source: 'divine-favor',
    modifiers: [{ target: { type: 'skill', id: 'melee' }, value: 2 }],
    metadata: PROVISIONAL,
  },
  {
    id: 'divine-ares-enemy-fury',
    name: 'Fury of Ares',
    category: 'blessing',
    subjects: ['enemy'],
    durations: ['world', 'combat'],
    stacking: { kind: 'refresh', refresh: 'longest' },
    removal: 'cause-system',
    source: 'divine-wrath',
    // The nearest thing to an attack bonus: modifiers have no target for attacks.
    modifiers: [
      { target: { type: 'skill', id: 'melee' }, value: 2 },
      { target: { type: 'skill', id: 'marksmanship' }, value: 2 },
    ],
    metadata: PROVISIONAL,
  },
  {
    id: 'divine-hephaestus-inspiration',
    name: 'Inspiration of the forge',
    category: 'blessing',
    subjects: ['character'],
    durations: ['world', 'combat'],
    stacking: { kind: 'refresh', refresh: 'longest' },
    removal: 'anyone',
    source: 'divine-favor',
    modifiers: [{ target: { type: 'skill', id: 'fabrication' }, value: 2 }],
    metadata: PROVISIONAL,
  },
];
