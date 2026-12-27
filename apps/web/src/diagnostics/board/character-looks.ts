import type { CharacterId } from './party.ts';

export interface CharacterLook {
  readonly color: string;
  /** Distinguishes the tokens without their color. */
  readonly shape: 'ball' | 'cube' | 'cone' | 'gem';
}

/** Neutral board-game tokens. They say nothing about who the characters are. */
export const CHARACTER_LOOKS: Readonly<Record<CharacterId, CharacterLook>> = {
  'character-1': { color: '#2f6fed', shape: 'ball' },
  'character-2': { color: '#c2255c', shape: 'cube' },
  'character-3': { color: '#f1f3f5', shape: 'cone' },
  'character-4': { color: '#7c3aed', shape: 'gem' },
};
