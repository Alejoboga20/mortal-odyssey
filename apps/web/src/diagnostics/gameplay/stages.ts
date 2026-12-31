/** The stages of the vertical slice, and the facts that show that each was reached. */
export const STAGES: readonly {
  readonly name: string;
  /** All of them have to be seen. */
  readonly events: readonly string[];
}[] = [
  { name: 'Preparation', events: ['round-started'] },
  { name: 'Exploration', events: ['character-moved', 'tiles-discovered'] },
  { name: 'Encounter with a check', events: ['encounter-choice-made', 'check-resolved'] },
  { name: 'Combat', events: ['combat-started', 'combat-ended'] },
  { name: 'Consequences', events: ['context-resumed', 'encounter-outcome'] },
  { name: 'Settlement', events: ['proposal-made', 'building-completed'] },
  { name: 'Gods', events: ['temple-dedicated', 'building-demolished', 'wrath-started'] },
  { name: 'Progression', events: ['quest-milestone-reached', 'party-level-raised'] },
  { name: 'Restoration', events: ['campaign-restored'] },
];
