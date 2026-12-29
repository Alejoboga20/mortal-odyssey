import {
  calculateOutcomeProbabilities,
  checkSpecification,
  hexEquals,
  type CheckModifier,
  type SkillCheckResult,
} from '@mortal-odyssey/game-core';

import { StatusRow } from '../../../components/StatusRow.tsx';
import { Button } from '../../../components/ui/button.tsx';
import { useBoardSandboxStore } from '../board-sandbox-store.ts';
import { checkOf, knownInteractions, rulesOf } from '../diagnostic-game.ts';
import { CHARACTERS, itemName, type Interaction } from '../gameplay-fixtures.ts';
import { positionOf } from '../sandbox-board.ts';
import { signed } from './describe-session.ts';
import { describe, NONE } from './format.ts';

const percent = (value: number) => `${Math.round(value * 1000) / 10}%`;
const modifierText = ({ source, value }: CheckModifier) => `${source} ${signed(value)}`;

/** Places where the active character could make a check, with exact chances, and the last roll. */
export function InteractionSection() {
  const game = useBoardSandboxStore((state) => state.game);
  const check = useBoardSandboxStore(({ events }) =>
    events.map(({ event }) => event).find((event) => event.type === 'check-resolved'),
  );
  const known = knownInteractions(game);
  return (
    <section aria-label="Interactions">
      <h2 className="font-medium">Interactions</h2>
      {known.length === 0 && <p className="py-2 text-sm">None discovered.</p>}
      {known.map((interaction) => (
        <Place key={interaction.id} interaction={interaction} />
      ))}
      <LastCheck result={check?.result} />
    </section>
  );
}

function Place({ interaction }: { interaction: Interaction }) {
  const game = useBoardSandboxStore((state) => state.game);
  const characterId = useBoardSandboxStore((state) => state.activeCharacter);
  const { dispatch } = useBoardSandboxStore.getState();
  const { id, name, description, position, skillId, difficulty, actionPoints, cost } = interaction;
  const isCompleted = game.completed.includes(id);
  const isThere = hexEquals(positionOf(game.session, characterId), position);
  const specification = checkSpecification(
    game.session,
    checkOf(interaction, characterId),
    rulesOf(game),
  );
  const { supportedOutcomes, byOutcome } = calculateOutcomeProbabilities(specification);
  const price = [
    `${actionPoints} action`,
    ...(cost?.items ?? []).flatMap((item) =>
      item.kind === 'stack' ? [`${item.quantity} ${itemName(item.itemId)}`] : [],
    ),
  ].join(', ');
  return (
    <article aria-label={name} className="flex flex-col gap-1 border-b py-2 text-sm">
      <h3 className="font-medium">
        {name} ({describe(position)}){isCompleted && ', completed'}
      </h3>
      {!isCompleted && (
        <>
          <p className="text-muted-foreground">{description}</p>
          <p>
            {CHARACTERS.skills.get(skillId)?.name ?? skillId} against {difficulty}:{' '}
            {specification.modifiers.map(modifierText).join(', ')}
          </p>
          <ul aria-label={`Chances of ${name}`}>
            {supportedOutcomes.map((outcome) => (
              <li key={outcome} className="flex justify-between">
                <span>{outcome}</span>
                <span>{percent(byOutcome[outcome])}</span>
              </li>
            ))}
          </ul>
          <Button
            disabled={!isThere}
            onClick={() => dispatch({ type: 'interact', characterId, interactionId: id })}
          >
            Try: {name} ({price})
          </Button>
        </>
      )}
    </article>
  );
}

function LastCheck({ result }: { result: SkillCheckResult | undefined }) {
  return (
    <>
      <StatusRow label="Last natural roll" value={result ? String(result.naturalRoll) : NONE} />
      <StatusRow
        label="Last modifiers"
        value={result ? result.modifiers.entries.map(modifierText).join(', ') : NONE}
      />
      <StatusRow
        label="Last total"
        value={result ? `${result.total} against ${result.difficulty}` : NONE}
      />
      <StatusRow
        label="Last outcome"
        value={
          result ? `${result.outcome} (decided by the ${result.decidedBy.replace('-', ' ')})` : NONE
        }
      />
    </>
  );
}
