import {
  ATTRIBUTE_IDS,
  characterModifiers,
  characterStatistics,
  getPartyCharacter,
} from '@mortal-odyssey/game-core';

import { StatusRow } from '../../../components/StatusRow.tsx';
import { useBoardSandboxStore } from '../board-sandbox-store.ts';
import { rulesOf } from '../diagnostic-game.ts';
import { CHARACTERS } from '../gameplay-fixtures.ts';
import { signed } from './describe-session.ts';
import { NONE } from './format.ts';

/** The numbers of the active character, with equipment. Calculated by game-core. */
export function CharacterSection() {
  const game = useBoardSandboxStore((state) => state.game);
  const id = useBoardSandboxStore((state) => state.activeCharacter);
  const { session } = game;
  const rules = rulesOf(game);
  const { name, professionId } = getPartyCharacter(session.party, id);
  const statistics = characterStatistics(session, id, rules);
  const { attributes, attributeModifiers, skills } = statistics;
  const trained = Object.entries(skills).filter(([, value]) => value !== 0);
  const modifiers = characterModifiers(session, id, rules);
  return (
    <section aria-label="Character">
      <h2 className="font-medium">{name}</h2>
      <StatusRow
        label="Profession"
        value={CHARACTERS.professions.get(professionId)?.name ?? professionId}
      />
      <StatusRow label="Level" value={String(statistics.level)} />
      <StatusRow
        label="Health"
        value={`${statistics.currentHealth} / ${statistics.maximumHealth}`}
      />
      <StatusRow
        label="Attributes"
        value={ATTRIBUTE_IDS.map(
          (each) => `${each} ${attributes[each]} (${signed(attributeModifiers[each])})`,
        ).join(', ')}
      />
      <StatusRow
        label="Skills"
        value={
          trained
            .map(([skill, value]) => `${CHARACTERS.skills.get(skill)?.name ?? skill} ${value}`)
            .join(', ') || NONE
        }
      />
      <StatusRow
        label="Defense and armor"
        value={`${statistics.defense} and ${statistics.armor}`}
      />
      <StatusRow
        label="Modifiers"
        value={
          modifiers
            .map(({ source, target, value }) => `${source}: ${target.id} ${signed(value)}`)
            .join(', ') || NONE
        }
      />
    </section>
  );
}
