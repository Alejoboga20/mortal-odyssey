import {
  describeCampaignEncounters,
  describeCampaignQuests,
  type EncounterView,
} from '@mortal-odyssey/game-core';
import { useMemo, useState } from 'react';

import { Toggle } from '../../../components/asset-studio/Toggle.tsx';
import { StatusRow } from '../../../components/StatusRow.tsx';
import { describe } from '../../board/panels/format.ts';
import { chancesText, costText, nameOf, words } from '../describe.ts';
import { GAMEPLAY_RULES } from '../diagnostic-campaign.ts';
import { useGameplayStore } from '../gameplay-store.ts';
import { CommandButton, Note, Section } from './parts.tsx';

export function EncounterSection() {
  const campaign = useGameplayStore((state) => state.campaign);
  const characterId = useGameplayStore((state) => state.characterId);
  const [companions, setCompanions] = useState<readonly string[]>([]);
  const { characters } = campaign.session.party;
  const participantIds = useMemo(
    () => [characterId, ...companions.filter((id) => id !== characterId)],
    [characterId, companions],
  );
  const encounters = useMemo(
    () => describeCampaignEncounters(campaign, { characterId, participantIds }, GAMEPLAY_RULES),
    [campaign, characterId, participantIds],
  );
  return (
    <Section title="Encounters">
      <Note>
        {nameOf(campaign, characterId)} decides, makes the checks and gets the rewards. Who takes
        part:
      </Note>
      <div>
        {characters
          .filter(({ id }) => id !== characterId)
          .map(({ id, name }) => (
            <Toggle
              key={id}
              label={name}
              isOn={companions.includes(id)}
              onChange={(isOn) => {
                setCompanions(
                  isOn ? [...companions, id] : companions.filter((each) => each !== id),
                );
              }}
            />
          ))}
      </div>
      {encounters.length === 0 && <Note>The party knows none.</Note>}
      {encounters.map((view) => (
        <Encounter key={view.encounterId} view={view} participantIds={participantIds} />
      ))}
    </Section>
  );
}

function Encounter({
  view: { encounterId, title, status, situation, coordinate, choices },
  participantIds,
}: {
  view: EncounterView;
  participantIds: readonly string[];
}) {
  const characterId = useGameplayStore((state) => state.characterId);
  return (
    <article aria-label={title} className="flex flex-col gap-2 rounded-lg border p-2">
      <h3 className="text-sm font-medium">{title}</h3>
      <StatusRow label="Status" value={`${words(status)}, ${describe(coordinate)}`} />
      {choices.length > 0 && <Note>{situation}</Note>}
      {choices.map(({ choiceId, title: choice, check, cost, actionPoints }) => (
        <div key={choiceId} className="flex flex-col">
          <CommandButton
            command={{
              system: 'encounters',
              command: {
                type: 'choose-in-encounter',
                encounterId,
                choiceId,
                characterId,
                performerId: characterId,
                recipientId: characterId,
                participantIds,
              },
            }}
            label={[
              choice,
              `${actionPoints} action`,
              ...(cost ? [costText({ materials: cost.items, drachmas: cost.drachmas })] : []),
            ].join(', ')}
          />
          {check && (
            <span className="px-2 text-xs text-muted-foreground">
              Against {check.specification.difficulty}: {chancesText(check.probabilities)}
            </span>
          )}
        </div>
      ))}
    </article>
  );
}

export function QuestSection() {
  const campaign = useGameplayStore((state) => state.campaign);
  const characterId = useGameplayStore((state) => state.characterId);
  const quests = useMemo(() => describeCampaignQuests(campaign, GAMEPLAY_RULES), [campaign]);
  return (
    <Section title="Quests">
      {quests.map(({ questId, title, line, status, objectives, rewardsDue, remainingRounds }) => (
        <article key={questId} aria-label={title} className="flex flex-col rounded-lg border p-2">
          <h3 className="text-sm font-medium">{title}</h3>
          <StatusRow label="Status" value={`${words(line)} line, ${words(status).toLowerCase()}`} />
          {remainingRounds !== null && (
            <StatusRow label="Rounds left" value={String(remainingRounds)} />
          )}
          {objectives.map((objective) => (
            <StatusRow
              key={objective.objectiveId}
              label={objective.title}
              value={words(objective.status)}
            />
          ))}
          {status === 'available' && (
            <CommandButton
              command={{
                system: 'encounters',
                command: { type: 'accept-quest', questId, characterId },
              }}
              label="Accept"
            />
          )}
          {rewardsDue.map((rewardId) => (
            <CommandButton
              key={rewardId}
              command={{
                system: 'encounters',
                command: { type: 'claim-quest-reward', questId, rewardId, characterId },
              }}
              label={`Claim ${words(rewardId).toLowerCase()}`}
            />
          ))}
        </article>
      ))}
    </Section>
  );
}
