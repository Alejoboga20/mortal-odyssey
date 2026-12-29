import { activeTurn, currentParticipant, getPartyCharacter } from '@mortal-odyssey/game-core';

import { StatusRow } from '../../../components/StatusRow.tsx';
import { Button } from '../../../components/ui/button.tsx';
import type { BoardModel } from '../../../features/board-rendering/index.ts';
import { useBoardSandboxStore } from '../board-sandbox-store.ts';
import { followActiveCharacter, positionOf, useMovement } from '../sandbox-board.ts';
import { planText, signed } from './describe-session.ts';
import { describe, NONE } from './format.ts';

/** The round, the points of the turn, and movement of the active character. */
export function TurnSection({ model }: { model: BoardModel }) {
  const session = useBoardSandboxStore((state) => state.game.session);
  const id = useBoardSandboxStore((state) => state.activeCharacter);
  const selected = useBoardSandboxStore((state) => state.selected);
  const { confirmMove } = useBoardSandboxStore.getState();
  const { reachable, plan, remaining } = useMovement();
  const { party, turns } = session;
  if (turns.context !== 'exploration') return null;

  const nameOf = (character: string) => getPartyCharacter(party, character).name;
  const participant = currentParticipant(turns);
  const turn = activeTurn(turns);
  const movement = turn?.allocations.movement;
  const route = plan?.found ? plan : null;
  return (
    <section aria-label="Turn">
      {/* Leaves room for the full-screen button. */}
      <h2 className="pr-10 font-medium">Turn and movement</h2>
      <StatusRow label="Round" value={String(turns.round)} />
      <StatusRow label="Completed rounds (world clock)" value={String(turns.clock.elapsedRounds)} />
      <StatusRow
        label="Turn order"
        value={turns.participants.map(({ participantId }) => nameOf(participantId)).join(', ')}
      />
      <StatusRow label="Turn of" value={participant ? nameOf(participant) : NONE} />
      <StatusRow
        label="Movement roll"
        value={
          movement?.roll
            ? [
                `1d${movement.roll.sides}: ${movement.base}`,
                ...movement.modifiers.map(({ amount }) => signed(amount)),
                `= ${movement.points}`,
              ].join(' ')
            : NONE
        }
      />
      <StatusRow
        label="Movement points"
        value={turn ? String(turn.budgets.movement.remaining) : NONE}
      />
      <StatusRow
        label="Action points"
        value={turn ? String(turn.budgets.action.remaining) : NONE}
      />
      <StatusRow label="Position" value={describe(positionOf(session, id))} />
      <StatusRow label="Tiles within reach" value={String(reachable.length - 1)} />
      <StatusRow label="Destination" value={describe(selected)} />
      <StatusRow label="Path length" value={route ? String(route.path.length - 1) : NONE} />
      <StatusRow label="Path cost" value={route ? String(route.cost) : NONE} />
      <StatusRow label="Movement" value={planText(plan, remaining)} />
      <Button
        className="mt-3 w-full"
        disabled={!route || route.cost > remaining}
        onClick={() => {
          confirmMove();
          followActiveCharacter(model);
        }}
      >
        Confirm movement
      </Button>
    </section>
  );
}
