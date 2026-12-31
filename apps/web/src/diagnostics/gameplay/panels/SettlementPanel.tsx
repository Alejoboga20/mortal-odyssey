import {
  describeCampaignConstruction,
  describeCampaignProposals,
  type CampaignConstructionOption,
  type CampaignProposalOperation,
  type ConstructionProject,
} from '@mortal-odyssey/game-core';
import { useMemo, useState } from 'react';

import { Choice } from '../../../components/Choice.tsx';
import { StatusRow } from '../../../components/StatusRow.tsx';
import { Button } from '../../../components/ui/button.tsx';
import { describe } from '../../board/panels/format.ts';
import { chancesText, costText, itemName, refusalText, words } from '../describe.ts';
import { GAMEPLAY_RULES } from '../diagnostic-campaign.ts';
import { useGameplayStore } from '../gameplay-store.ts';
import { CommandButton, Note, Section } from './parts.tsx';

const SOURCES = ['storage', 'inventory'] as const;

export function ConstructionSection() {
  const campaign = useGameplayStore((state) => state.campaign);
  const characterId = useGameplayStore((state) => state.characterId);
  const [source, setSource] = useState<(typeof SOURCES)[number]>('storage');
  const [chosen, setChosen] = useState(0);
  const { buildings, projects, recipes, newBuildings, upgrades } = useMemo(
    () => describeCampaignConstruction(campaign, characterId, source, GAMEPLAY_RULES),
    [campaign, characterId, source],
  );
  const options = [...newBuildings, ...upgrades, ...recipes];
  const option = options[chosen] ?? options[0];
  const { storage } = campaign.session;
  return (
    <Section title="Construction">
      <StatusRow
        label="Storage"
        value={
          storage.items
            .map((item) =>
              item.kind === 'stack'
                ? `${item.quantity} ${itemName(item.itemId)}`
                : itemName(item.itemId),
            )
            .join(', ') || 'empty'
        }
      />
      <Choice label="Pay from" options={SOURCES} value={source} onChange={setSource} />
      <Choice
        label="Plan"
        options={options.map((_, index) => index)}
        value={options[chosen] ? chosen : 0}
        format={(index) => planText(options[index])}
        onChange={setChosen}
      />
      {option && <Plan option={option} />}
      {projects.map(({ projectId, task, sessions }) => (
        <CommandButton
          key={projectId}
          command={{
            system: 'construction',
            command: { type: 'work-on-project', characterId, projectId, source },
          }}
          label={`Work on ${taskText(task)} (${sessions} sessions done)`}
        />
      ))}
      {buildings.map(({ building: { buildingId, level }, definition }) => (
        <div key={buildingId} className="flex flex-col gap-2 rounded-lg border p-2">
          <StatusRow label={definition.name} value={`Level ${level}`} />
          <Operation
            operation={{ type: 'demolish-building', characterId, buildingId }}
            name={`demolishing ${definition.name}`}
            label={`Demolish ${definition.name}`}
          />
        </div>
      ))}
    </Section>
  );
}

function taskText(task: ConstructionProject['task']): string {
  if ('recipeId' in task) return words(task.recipeId);
  return words(task.definitionId);
}

function planText(option: CampaignConstructionOption | undefined): string {
  if (!option) return '';
  const { command, name } = option;
  if (command.type === 'start-building') {
    const { place } = command;
    const where = place.kind === 'settlement' ? place.siteId : describe(place.coordinate);
    return `${name}, ${where}`;
  }
  return command.type === 'start-upgrade' ? `${name}, next level` : name;
}

function Plan({ option }: { option: CampaignConstructionOption }) {
  const { command, name, cost, probabilities, approval } = option;
  return (
    <div className="flex flex-col gap-2 rounded-lg border p-2">
      <StatusRow label="Cost" value={costText(cost)} />
      <StatusRow label="Chances" value={chancesText(probabilities)} />
      <StatusRow
        label="Approval"
        value={
          approval
            ? `${words(approval.requirement)}, ${approval.isApproved ? 'given' : 'not given'}`
            : 'Not needed'
        }
      />
      {command.type === 'start-building' || command.type === 'start-upgrade' ? (
        <Operation operation={command} name={name} label={`Start ${name}`} />
      ) : (
        <CommandButton command={{ system: 'construction', command }} label={`Make ${name}`} />
      )}
    </div>
  );
}

function Operation({
  operation,
  name,
  label,
}: {
  operation: CampaignProposalOperation;
  name: string;
  label: string;
}) {
  return (
    <>
      <CommandButton
        command={{ system: 'campaign', command: { type: 'propose-construction', operation } }}
        label={`Propose ${name}`}
      />
      <CommandButton command={{ system: 'construction', command: operation }} label={label} />
    </>
  );
}

/** Diagnostic. Everyone votes on one screen, which is not how the game will ask. */
export function ProposalSection() {
  const campaign = useGameplayStore((state) => state.campaign);
  const refusal = useGameplayStore((state) => state.refusal);
  const { send } = useGameplayStore.getState();
  const proposals = describeCampaignProposals(campaign, GAMEPLAY_RULES);
  return (
    <Section title="Collective approval">
      {proposals.length === 0 && (
        <Note>
          Nobody proposes anything. One vote belongs to each player, not to each character.
        </Note>
      )}
      {proposals.map(({ proposalId, operation, votes, voterIds, ...proposal }) => (
        <article key={proposalId} aria-label={words(proposalId)} className="rounded-lg border p-2">
          <StatusRow
            label={words(operation.type)}
            value={words(
              operation.type === 'start-building' ? operation.definitionId : operation.buildingId,
            )}
          />
          <StatusRow label="Cost" value={costText(proposal.cost)} />
          <StatusRow
            label={words(proposal.requirement)}
            value={`${proposal.approvals} of ${proposal.approvalsNeeded}`}
          />
          {voterIds.map((playerId) => (
            <div key={playerId} className="flex items-center justify-between py-1 text-sm">
              <span>
                {words(playerId)}: {votes[playerId] ?? 'no vote'}
              </span>
              <span className="flex gap-1">
                {(['approve', 'reject'] as const).map((vote) => (
                  <Button
                    key={vote}
                    size="xs"
                    variant="outline"
                    aria-label={`${words(playerId)} ${vote}s`}
                    onClick={() => {
                      const command = { type: 'vote-on-proposal', proposalId, vote } as const;
                      send({ system: 'campaign', command }, playerId);
                    }}
                  >
                    {words(vote)}
                  </Button>
                ))}
              </span>
            </div>
          ))}
          <Button
            size="xs"
            variant="outline"
            onClick={() => {
              const command = { type: 'withdraw-proposal', proposalId } as const;
              send({ system: 'campaign', command }, proposal.proposedBy);
            }}
          >
            Withdraw
          </Button>
        </article>
      ))}
      {refusal?.reason === 'approval-pending' && <Note>{refusalText(refusal)}</Note>}
    </Section>
  );
}
