import {
  cachesAt,
  currentParticipant,
  hexEquals,
  type GameSession,
  type SessionCommand,
} from '@mortal-odyssey/game-core';

import {
  knownInteractions,
  type DiagnosticCommand,
  type DiagnosticGame,
} from './diagnostic-game.ts';
import type { CharacterId } from './party.ts';

/** What the buttons that do "the next thing" would do. They only choose a command. */

interface TurnStep {
  readonly step: 'begin-round' | 'start-turn' | 'end-turn';
  readonly command: SessionCommand;
  /** Whether it is up to this character. Otherwise the session refuses the command. */
  readonly isDue: boolean;
}

export function turnStep({ turns }: GameSession, characterId: CharacterId): TurnStep {
  if (turns.context !== 'exploration' || turns.phase.status === 'between-rounds') {
    const isDue = turns.context === 'exploration';
    return { step: 'begin-round', command: { type: 'begin-round' }, isDue };
  }
  const step = turns.phase.status === 'awaiting-turn' ? 'start-turn' : 'end-turn';
  return {
    step,
    command: { type: step, characterId },
    isDue: currentParticipant(turns) === characterId,
  };
}

/** An open interaction where the character stands, or else what lies there. */
export function actionHere(
  game: DiagnosticGame,
  characterId: CharacterId,
): DiagnosticCommand | null {
  const { session, completed } = game;
  const position = session.positions[characterId];
  if (!position) return null;
  const interaction = knownInteractions(game).find(
    (each) => hexEquals(each.position, position) && !completed.includes(each.id),
  );
  if (interaction) return { type: 'interact', characterId, interactionId: interaction.id };
  const [cache] = cachesAt(session, position);
  return cache
    ? { type: 'collect-items', characterId, cacheId: cache.id, policy: 'partial' }
    : null;
}
