import { currentParticipant, getPartyCharacter } from '@mortal-odyssey/game-core';

import { Choice } from '../../../components/Choice.tsx';
import { StatusRow } from '../../../components/StatusRow.tsx';
import { Button } from '../../../components/ui/button.tsx';
import type { BoardModel } from '../../../features/board-rendering/index.ts';
import { useInputState } from '../../../hooks/use-input.ts';
import type { InputState, LocalPlayerSlot } from '../../../input/index.ts';
import { useBoardSandboxStore } from '../board-sandbox-store.ts';
import { CHARACTER_LOOKS } from '../character-looks.ts';
import { CHARACTER_IDS, ownerOf, PLAYER_COUNTS, playersOf } from '../party.ts';
import { focusActiveCharacter, positionOf } from '../sandbox-board.ts';
import { describe, NONE } from './format.ts';

/** The device that the input system has for a player. */
const deviceOf =
  (slot: LocalPlayerSlot) =>
  ({ assignments, devices }: InputState): string => {
    const assignment = assignments[slot];
    if (!assignment) return NONE;
    const isConnected = devices.some(({ id }) => id === assignment.deviceId);
    return `${assignment.deviceName}${isConnected ? '' : ' (disconnected)'}`;
  };

export function PlayerDevice({ label, slot }: { label: string; slot: LocalPlayerSlot }) {
  return <StatusRow label={label} value={useInputState(deviceOf(slot))} />;
}

/** Who plays, with which device, and which characters they control. Not the game's party screen. */
export function PartySection({ model }: { model: BoardModel }) {
  const session = useBoardSandboxStore((state) => state.game.session);
  const { ownership, party, turns } = session;
  const active = useBoardSandboxStore((state) => state.activeCharacter);
  const { setPlayerCount, assignCharacter, activateCharacter } = useBoardSandboxStore.getState();
  const players = playersOf(ownership);
  const count = PLAYER_COUNTS.find((each) => each === players.length) ?? 1;
  const participant = turns.context === 'exploration' ? currentParticipant(turns) : null;
  return (
    <section aria-label="Party">
      <h2 className="font-medium">Players and characters</h2>
      <Choice
        label="Human players"
        options={PLAYER_COUNTS}
        value={count}
        onChange={setPlayerCount}
      />
      {players.map((slot) => (
        <PlayerDevice key={slot} label={`Player ${slot} input`} slot={slot} />
      ))}
      <ul>
        {CHARACTER_IDS.map((id) => {
          const { name } = getPartyCharacter(party, id);
          const position = positionOf(session, id);
          const { color, shape } = CHARACTER_LOOKS[id];
          return (
            <li key={id} className="flex items-center justify-between gap-2 border-b py-2 text-sm">
              <Button
                variant={id === active ? 'default' : 'outline'}
                aria-pressed={id === active}
                onClick={() => {
                  activateCharacter(id);
                  focusActiveCharacter(model);
                }}
              >
                <span
                  aria-hidden
                  className="size-3 rounded-full border"
                  style={{ backgroundColor: color }}
                />
                {name}
              </Button>
              <span className="text-xs text-muted-foreground">
                {id === participant ? 'in turn' : shape},{' '}
                <span data-testid={`${id}-position`}>{describe(position)}</span>
              </span>
              <select
                aria-label={`${name} is controlled by`}
                className="h-8 rounded-lg border bg-background px-1"
                value={ownerOf(ownership, id)}
                onChange={(event) => {
                  const player = players[event.target.selectedIndex];
                  if (player) assignCharacter(id, player);
                }}
              >
                {players.map((player) => (
                  <option key={player} value={player}>
                    P{player}
                  </option>
                ))}
              </select>
            </li>
          );
        })}
      </ul>
      <Button
        variant="outline"
        className="mt-3 w-full"
        onClick={() => {
          setPlayerCount(count);
        }}
      >
        Distribute characters automatically
      </Button>
      <p className="pt-3 text-sm text-muted-foreground">
        A character can be looked at whenever you like, but only acts in their own turn. Every
        player keeps at least one character: taking the last one exchanges two. Devices are changed
        on the controllers page.
      </p>
    </section>
  );
}
