import {
  BuildingCard,
  DeityCard,
  ErrorMessage,
  FocusableGrid,
  Panel,
  RecipeCard,
  WrathWarning,
} from '../../game-ui/index.ts';
import { BUILDINGS, DEITIES, RECIPES } from './fixtures.ts';

export function SettlementSection({ onNews }: { onNews: (text: string) => void }) {
  const choose = (id: string) => {
    onNews(`Chose “${id}”. Nothing is built or made`);
  };
  return (
    <div className="flex flex-col gap-6">
      <Panel title="Construction and crafting">
        <FocusableGrid label="Projects" columns={3}>
          {BUILDINGS.map((building) => (
            <BuildingCard key={building.id} view={building} onChoose={choose} />
          ))}
          {RECIPES.map((recipe) => (
            <RecipeCard key={recipe.id} view={recipe} onChoose={choose} />
          ))}
        </FocusableGrid>
      </Panel>
      <div className="grid gap-6 lg:grid-cols-3">
        {DEITIES.map((deity) => (
          <DeityCard key={deity.name} deity={deity} />
        ))}
        <div className="flex flex-col gap-6">
          <WrathWarning
            deity="Hephaestus"
            consequence="Demolishing his temple ends the blessing, and crafting becomes harder for a time."
          />
          <ErrorMessage title="The forge could not be built">
            Someone used the stone in the meantime. Nothing was spent.
          </ErrorMessage>
        </div>
      </div>
    </div>
  );
}
