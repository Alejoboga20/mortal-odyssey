import type { DiceRollResult } from '@mortal-odyssey/game-core';
import { useState } from 'react';

import { Choice } from '../../../components/Choice.tsx';
import { StatusRow } from '../../../components/StatusRow.tsx';
import { Button } from '../../../components/ui/button.tsx';
import { useBoardSandboxStore } from '../board-sandbox-store.ts';
import { DICE_SIDES } from '../sandbox-dice.ts';
import { NONE, range } from './format.ts';

const COUNTS = range(1, 10);
const MODIFIERS = range(-10, 10);

const signed = (value: number) => (value < 0 ? String(value) : `+${value}`);
const notation = ({
  count,
  sides,
  modifier,
}: Pick<DiceRollResult, 'count' | 'sides' | 'modifier'>) =>
  `${count}d${sides}${modifier === 0 ? '' : signed(modifier)}`;

/** Diagnostic dice, rolled by game-core. */
export function DiceSection() {
  const dice = useBoardSandboxStore((state) => state.dice);
  const spec = useBoardSandboxStore((state) => state.diceSpec);
  const { setDiceSpec, resetDice, roll, rollBudget } = useBoardSandboxStore.getState();
  const [seed, setSeed] = useState(dice.seed);
  const [problem, setProblem] = useState<string | null>(null);
  const latest = dice.history[0]?.result;
  return (
    <section aria-label="Dice">
      <h2 className="font-medium">Dice</h2>
      <label className="flex items-center justify-between gap-4 border-b py-2 text-sm">
        Seed
        <input
          className="h-8 w-40 rounded-lg border bg-background px-2"
          value={seed}
          onChange={(event) => {
            setSeed(event.target.value);
          }}
        />
      </label>
      <Choice
        label="Dice"
        options={COUNTS}
        value={spec.count}
        onChange={(count) => {
          setDiceSpec({ count });
        }}
      />
      <Choice
        label="Sides"
        options={DICE_SIDES}
        value={spec.sides}
        format={(sides) => `D${sides}`}
        onChange={(sides) => {
          setDiceSpec({ sides });
        }}
      />
      <Choice
        label="Modifier"
        options={MODIFIERS}
        value={spec.modifier}
        format={signed}
        onChange={(modifier) => {
          setDiceSpec({ modifier });
        }}
      />
      <div className="grid gap-2 pt-3">
        <Button onClick={roll}>Roll {notation(spec)}</Button>
        <Button variant="outline" onClick={rollBudget}>
          Roll {notation(spec)} as movement budget
        </Button>
        <Button
          variant="outline"
          onClick={() => {
            try {
              resetDice(seed);
              setProblem(null);
            } catch (error) {
              setProblem(error instanceof Error ? error.message : String(error));
            }
          }}
        >
          Restart from the seed
        </Button>
      </div>
      {problem && (
        <p role="alert" className="pt-3 text-sm">
          {problem}
        </p>
      )}
      <StatusRow label="Seed in use" value={dice.seed} />
      <StatusRow label="Individual dice" value={latest ? latest.rolls.join(', ') : NONE} />
      <StatusRow label="Total" value={latest ? String(latest.total) : NONE} />
      <StatusRow
        label="Generator state"
        value={dice.random.state.map((word) => word.toString(16).padStart(8, '0')).join(' ')}
      />
      <ol aria-label="Roll history" className="pt-3 text-sm text-muted-foreground">
        {dice.history.map(({ number, result, isMovementRoll }) => (
          <li key={number}>
            #{number}: {notation(result)} = {result.total} ({result.rolls.join(', ')})
            {isMovementRoll && ', movement budget'}
          </li>
        ))}
      </ol>
    </section>
  );
}
