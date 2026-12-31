import type { ReactNode } from 'react';

import { FocusableCard } from '../controls/FocusableCard.tsx';
import type { Press } from '../navigation/navigation-system.ts';
import { ResourceCost, type CostView } from './ResourceCost.tsx';

interface ProjectView {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly costs: readonly CostView[];
  /** Such as "Engineering, difficulty 14". */
  readonly check?: string | undefined;
  readonly unavailable?: string | undefined;
}

export interface BuildingView extends ProjectView {
  /** As text, such as "Not built", "Under construction" or "Level 1". */
  readonly status: string;
}

export interface RecipeView extends ProjectView {
  /** Such as "Forge". */
  readonly facility?: string | undefined;
}

interface CardProps<View> {
  view: View;
  onChoose: (id: string, press: Press) => void;
}

/** A building on one of the settlement's sites. */
export const BuildingCard = ({ view, onChoose }: CardProps<BuildingView>) => (
  <ProjectCard view={view} note={view.status} onChoose={onChoose} />
);

/** A recipe that the party knows. Secret ones must not get here. */
export const RecipeCard = ({ view, onChoose }: CardProps<RecipeView>) => (
  <ProjectCard
    view={view}
    note={view.facility === undefined ? undefined : `Needs: ${view.facility}`}
    onChoose={onChoose}
  />
);

function ProjectCard({ view, note, onChoose }: CardProps<ProjectView> & { note: ReactNode }) {
  const { id, name, description, costs, check, unavailable } = view;
  return (
    <FocusableCard
      id={id}
      label={name}
      unavailable={unavailable}
      className="h-full"
      onPress={(press) => {
        onChoose(id, press);
      }}
    >
      <header className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h3 className="type-panel">{name}</h3>
        <span className="type-hud text-content-muted">{note}</span>
      </header>
      <p className="type-secondary">{description}</p>
      <ResourceCost costs={costs} />
      {check !== undefined && <p className="numeric type-hud text-content-muted">{check}</p>}
    </FocusableCard>
  );
}
