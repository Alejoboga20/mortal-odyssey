import {
  describeCampaignDivine,
  describeCampaignParty,
  describeCampaignRecovery,
  type CampaignCharacterView,
  type CampaignEffectView,
  type ItemCost,
} from '@mortal-odyssey/game-core';
import { useMemo, useState } from 'react';

import { Choice } from '../../../components/Choice.tsx';
import { StatusRow } from '../../../components/StatusRow.tsx';
import { Button } from '../../../components/ui/button.tsx';
import { describe, NONE } from '../../board/panels/format.ts';
import { costText, itemName, nameOf, words } from '../describe.ts';
import { GAMEPLAY_RULES } from '../diagnostic-campaign.ts';
import { useGameplayStore } from '../gameplay-store.ts';
import { CommandButton, Note, Section } from './parts.tsx';

const effectText = ({ name, stacks, remaining }: CampaignEffectView): string =>
  [
    stacks > 1 ? `${name} ×${stacks}` : name,
    remaining ? `${remaining.rounds} ${remaining.clock} rounds` : 'until removed',
  ].join(', ');

const conditionText = ({ condition, isStabilized, rescueRounds }: CampaignCharacterView): string =>
  [
    words(condition),
    ...(isStabilized ? ['stabilized'] : []),
    ...(rescueRounds === null ? [] : [`${rescueRounds} rounds to rescue`]),
  ].join(', ');

export function PartySection() {
  const campaign = useGameplayStore((state) => state.campaign);
  const characterId = useGameplayStore((state) => state.characterId);
  const { update } = useGameplayStore.getState();
  const party = useMemo(() => describeCampaignParty(campaign, GAMEPLAY_RULES), [campaign]);
  const shown = party.find((each) => each.characterId === characterId);
  return (
    <Section title="Party">
      <div className="flex flex-col gap-1">
        {party.map((each) => (
          <Button
            key={each.characterId}
            size="sm"
            variant={each.characterId === characterId ? 'default' : 'outline'}
            className="h-auto justify-between py-1"
            aria-pressed={each.characterId === characterId}
            onClick={() => {
              update({ characterId: each.characterId });
            }}
          >
            <span>
              {each.name}, {each.professionId}
            </span>
            <span>
              {each.statistics.currentHealth}/{each.statistics.maximumHealth}
            </span>
          </Button>
        ))}
      </div>
      {shown && <Details view={shown} />}
    </Section>
  );
}

function Details({ view }: { view: CampaignCharacterView }) {
  const { characterId, inventory, effects, statistics, playerId, position } = view;
  const carried = inventory.slots.flatMap((slot) => slot ?? []);
  return (
    <>
      <div>
        <StatusRow label="Played by" value={words(playerId)} />
        <StatusRow label="Condition" value={conditionText(view)} />
        <StatusRow label="Position" value={describe(position)} />
        <StatusRow label="Effects" value={effects.map(effectText).join('; ') || NONE} />
        <StatusRow
          label="Skills"
          value={
            Object.entries(statistics.skills)
              .filter(([, value]) => value !== 0)
              .map(([id, value]) => `${words(id)} ${value}`)
              .join(', ') || NONE
          }
        />
        <StatusRow label="Defense, armor" value={`${statistics.defense}, ${statistics.armor}`} />
        <StatusRow label="Drachmas" value={String(inventory.drachmas)} />
        <StatusRow
          label="Carries"
          value={
            carried
              .map((slot) =>
                slot.kind === 'stack'
                  ? `${slot.quantity} ${itemName(slot.itemId)}`
                  : itemName(slot.itemId),
              )
              .join(', ') || 'nothing'
          }
        />
        <StatusRow
          label="Equipment"
          value={
            Object.values(inventory.equipment)
              .map(({ itemId }) => itemName(itemId))
              .join(', ') || NONE
          }
        />
      </div>
      {carried.flatMap((slot) => {
        if (slot.kind === 'stack') return [];
        const definition = GAMEPLAY_RULES.session.items.items.get(slot.itemId);
        const slots = definition && 'equipmentSlots' in definition ? definition.equipmentSlots : [];
        const equipmentSlot = slots?.[0];
        if (!equipmentSlot) return [];
        const { instanceId, itemId } = slot;
        return [
          <CommandButton
            key={instanceId}
            command={{
              system: 'exploration',
              command: { type: 'equip-item', characterId, instanceId, equipmentSlot },
            }}
            label={`Equip ${itemName(itemId)}`}
          />,
        ];
      })}
      <CommandButton
        command={{
          system: 'exploration',
          command: {
            type: 'deposit-items',
            characterId,
            items: 'all-resources',
            policy: 'partial',
          },
        }}
        label="Deposit all resources"
      />
    </>
  );
}

export function RecoverySection() {
  const campaign = useGameplayStore((state) => state.campaign);
  const performerId = useGameplayStore((state) => state.characterId);
  const [chosen, setPatient] = useState<string | null>(null);
  const patientId = chosen ?? performerId;
  const options = useMemo(
    () => describeCampaignRecovery(campaign, { performerId, patientId }, GAMEPLAY_RULES),
    [campaign, performerId, patientId],
  );
  return (
    <Section title="Recovery">
      <Choice
        label="Patient"
        options={campaign.session.party.characters.map(({ id }) => id)}
        value={patientId}
        format={(id) => nameOf(campaign, id)}
        onChange={setPatient}
      />
      {options.map(({ procedure: { id, name, actionPoints }, command, refusal }, index) => (
        <CommandButton
          key={`${id} ${index}`}
          command={command}
          refusal={refusal}
          label={`${name}, ${actionPoints} action`}
        />
      ))}
    </Section>
  );
}

export function DivineSection() {
  const campaign = useGameplayStore((state) => state.campaign);
  const characterId = useGameplayStore((state) => state.characterId);
  const view = useMemo(() => describeCampaignDivine(campaign, GAMEPLAY_RULES), [campaign]);
  const own = view.characters.find((each) => each.characterId === characterId);
  const patron = own?.patronId ? GAMEPLAY_RULES.divine.deities.get(own.patronId) : undefined;
  const options = GAMEPLAY_RULES.sanctuaries.map(({ deityId }) => deityId);
  return (
    <Section title="Gods">
      <div>
        <StatusRow label="Temple" value={view.temple ? words(view.temple.deityId) : NONE} />
        <StatusRow
          label="Patron"
          value={patron ? `${patron.name}, favor ${own?.favor ?? 0}` : NONE}
        />
        {view.wraths.map(({ wrathId, deityId, remainingRounds, remainingParts }) => (
          <StatusRow
            key={wrathId}
            label={`Wrath of ${words(deityId)}`}
            value={`${remainingRounds} rounds: ${remainingParts.join(', ')}`}
          />
        ))}
      </div>
      {!view.temple && !patron && (
        <Note>
          Sanctuaries:{' '}
          {GAMEPLAY_RULES.sanctuaries
            .map(({ deityId, coordinate }) => `${words(deityId)} at ${describe(coordinate)}`)
            .join('; ')}
        </Note>
      )}
      {options
        .filter((deityId) => deityId !== own?.patronId)
        .map((deityId) => (
          <CommandButton
            key={deityId}
            command={{
              system: 'divine',
              command: { type: 'choose-patron', characterId, deityId },
            }}
            label={`Choose ${words(deityId)} as patron`}
          />
        ))}
      {patron?.offerings.map(({ id, name, cost }) => (
        <CommandButton
          key={id}
          command={{
            system: 'divine',
            command: { type: 'make-offering', characterId, offeringId: id },
          }}
          label={`${name}: ${offeringCost(cost)}`}
        />
      ))}
      {patron?.interventions.map(({ id, name, favorCost }) => (
        <CommandButton
          key={id}
          command={{
            system: 'divine',
            command: { type: 'request-intervention', characterId, interventionId: id },
          }}
          label={`${name}: ${favorCost} favor`}
        />
      ))}
      {view.wraths.flatMap(({ wrathId, deityId }) =>
        (GAMEPLAY_RULES.divine.deities.get(deityId)?.appeasements ?? []).flatMap((appeasement) =>
          appeasement.kind === 'offering'
            ? [
                <CommandButton
                  key={`${wrathId} ${appeasement.id}`}
                  command={{
                    system: 'divine',
                    command: {
                      type: 'appease-wrath',
                      characterId,
                      appeasementId: appeasement.id,
                      wrathId,
                    },
                  }}
                  label={`${appeasement.name}: ${offeringCost(appeasement.cost)}`}
                />,
              ]
            : [],
        ),
      )}
    </Section>
  );
}

const offeringCost = ({ items, drachmas = 0 }: ItemCost): string =>
  costText({ materials: items.flatMap((item) => (item.kind === 'stack' ? item : [])), drachmas });
