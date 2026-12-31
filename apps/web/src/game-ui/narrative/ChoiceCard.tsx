import { FocusableCard } from '../controls/FocusableCard.tsx';
import { Icon } from '../icons/Icon.tsx';
import type { Press } from '../navigation/navigation-system.ts';

/** One way to answer an encounter. Only what the players may know belongs here. */
export interface ChoiceView {
  readonly id: string;
  readonly title: string;
  readonly description?: string | undefined;
  readonly check?:
    | {
        /** Such as "Persuasion (Charisma)". */
        readonly skill: string;
        readonly difficulty: number;
        readonly probability?:
          | {
              /** What the number means, such as "Success or better". Never leave it out. */
              readonly meaning: string;
              /** As text, such as "55%". From the game, which must not use up randomness for it. */
              readonly value: string;
            }
          | undefined;
      }
    | undefined;
  readonly costs?: readonly string[] | undefined;
  readonly risks?: readonly string[] | undefined;
  readonly unavailable?: string | undefined;
}

export function ChoiceCard({
  choice,
  onChoose,
}: {
  choice: ChoiceView;
  onChoose: (id: string, press: Press) => void;
}) {
  const { id, title, description, check, costs = [], risks = [], unavailable } = choice;
  return (
    <FocusableCard
      id={id}
      label={title}
      unavailable={unavailable}
      className="h-full"
      onPress={(press) => {
        onChoose(id, press);
      }}
    >
      <h3 className="type-control">{title}</h3>
      {description !== undefined && <p className="type-secondary">{description}</p>}
      {check && (
        <p className="flex flex-wrap items-baseline gap-x-5 numeric type-hud">
          <span>{check.skill}</span>
          <span>Difficulty {check.difficulty}</span>
          {check.probability && (
            <span className="text-accent-text">
              {check.probability.meaning}: {check.probability.value}
            </span>
          )}
        </p>
      )}
      {costs.length > 0 && <p className="type-secondary">Costs {costs.join(', ')}</p>}
      {risks.map((risk) => (
        <p key={risk} className="flex items-center gap-2 type-secondary text-danger-text">
          <Icon name="warning" label="Risk" />
          {risk}
        </p>
      ))}
    </FocusableCard>
  );
}
