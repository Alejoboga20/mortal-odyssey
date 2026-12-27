import { Choice } from '../../../components/Choice.tsx';
import { StatusRow } from '../../../components/StatusRow.tsx';
import { Button } from '../../../components/ui/button.tsx';
import type { BoardModel } from '../../../features/board-rendering/index.ts';
import { useBoardSandboxStore } from '../board-sandbox-store.ts';
import { confirmMove, useMovement } from '../sandbox-board.ts';
import type { MovementPlan } from '../simulation.ts';
import { describe, including, NONE, range } from './format.ts';

const BUDGETS = range(0, 20);

const EXPLANATIONS: Readonly<Record<MovementPlan['status'], string>> = {
  ready: 'within the budget',
  'over-budget': 'exceeds the budget',
  'already-there': 'already there',
  'unknown-tile': 'not discovered yet',
  'no-tile': 'no such tile',
  unreachable: 'no known way there',
};

/** Diagnostic movement of the active character. */
export function MovementSection({ model }: { model: BoardModel }) {
  const character = useBoardSandboxStore(
    ({ simulation, activeCharacter }) => simulation.characters[activeCharacter],
  );
  const selected = useBoardSandboxStore((state) => state.selected);
  const { setBudget, resetBudget } = useBoardSandboxStore.getState();
  const { reachable, plan } = useMovement();
  const route = plan && 'path' in plan ? plan : null;
  return (
    <section aria-label="Movement">
      {/* Leaves room for the full-screen button. */}
      <h2 className="pr-10 font-medium">Movement</h2>
      <StatusRow label="Character" value={character.name} />
      <StatusRow label="Position" value={describe(character.position)} />
      <Choice
        label="Movement budget"
        options={including(BUDGETS, character.budget)}
        value={character.budget}
        onChange={setBudget}
      />
      <StatusRow label="Remaining budget" value={String(character.remaining)} />
      <StatusRow label="Tiles within budget" value={String(reachable.length - 1)} />
      <StatusRow label="Destination" value={describe(selected)} />
      <StatusRow label="Path length" value={route ? String(route.path.length - 1) : NONE} />
      <StatusRow label="Path cost" value={route ? String(route.cost) : NONE} />
      <StatusRow label="Movement" value={plan ? EXPLANATIONS[plan.status] : NONE} />
      <div className="grid grid-cols-2 gap-2 pt-3">
        <Button
          disabled={plan?.status !== 'ready'}
          onClick={() => {
            confirmMove(model);
          }}
        >
          Confirm movement
        </Button>
        <Button variant="outline" onClick={resetBudget}>
          Reset budget
        </Button>
      </div>
    </section>
  );
}
