import { FocusableCard } from '../controls/FocusableCard.tsx';
import { FocusRegion } from '../navigation/FocusRegion.tsx';
import type { Press } from '../navigation/navigation-system.ts';
import { Portrait, type CharacterView } from './CharacterCard.tsx';
import { HealthBar } from './Meters.tsx';
import { PlayerIndicator } from './PlayerIndicator.tsx';

/** The whole party in one row. Give `onInspect` only where looking at a character is allowed. */
export function PartyStrip({
  characters,
  activeId,
  onInspect,
}: {
  characters: readonly CharacterView[];
  activeId?: string | undefined;
  onInspect?: ((id: string, press: Press) => void) | undefined;
}) {
  return (
    <FocusRegion role="group" aria-label="Party" remembersFocus className="flex flex-wrap gap-3">
      {characters.map((character) => {
        const isActive = character.id === activeId;
        const content = <StripEntry character={character} isActive={isActive} />;
        return onInspect ? (
          <FocusableCard
            key={character.id}
            id={character.id}
            label={character.name}
            className="w-64 p-3!"
            onPress={(press) => {
              onInspect(character.id, press);
            }}
          >
            {content}
          </FocusableCard>
        ) : (
          <div
            key={character.id}
            className={`w-64 rounded-panel border-2 bg-panel p-3 ${isActive ? 'border-gold' : 'border-line'}`}
          >
            {content}
          </div>
        );
      })}
    </FocusRegion>
  );
}

function StripEntry({ character, isActive }: { character: CharacterView; isActive: boolean }) {
  return (
    <div className="flex items-center gap-3" aria-current={isActive || undefined}>
      <Portrait character={character} className="size-12" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate type-hud">{character.name}</span>
          <PlayerIndicator player={character.owner} />
        </div>
        <HealthBar {...character.health} />
        {isActive && <span className="type-secondary text-accent-text">In turn</span>}
      </div>
    </div>
  );
}
