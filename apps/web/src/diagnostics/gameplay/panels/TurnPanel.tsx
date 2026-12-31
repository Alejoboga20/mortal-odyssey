import {
  describeCampaign,
  describeCampaignActions,
  describeCampaignCombat,
  describeExploration,
  hexEquals,
  previewCampaignAbility,
  previewCampaignMovement,
} from '@mortal-odyssey/game-core';
import { useMemo } from 'react';

import { StatusRow } from '../../../components/StatusRow.tsx';
import { Button } from '../../../components/ui/button.tsx';
import { describe, NONE } from '../../board/panels/format.ts';
import { itemName, nameOf, percent, words } from '../describe.ts';
import { GAMEPLAY_RULES } from '../diagnostic-campaign.ts';
import { useGameplayStore } from '../gameplay-store.ts';
import { CommandButton, Note, Section } from './parts.tsx';

export function SituationSection() {
  const campaign = useGameplayStore((state) => state.campaign);
  const overview = useMemo(() => describeCampaign(campaign), [campaign]);
  const { participantId, playerId, budgets, order } = overview;
  return (
    <Section title="Situation">
      <div>
        <StatusRow label="Mode" value={words(overview.mode)} />
        <StatusRow label="Revision" value={String(overview.revision)} />
        <StatusRow label="Party level" value={String(overview.level)} />
        <StatusRow label="Rounds of the world" value={String(overview.worldRounds)} />
        <StatusRow label="Round" value={String(overview.round)} />
        <StatusRow label="Phase" value={words(overview.phase)} />
        <StatusRow
          label="Turn of"
          value={participantId === null ? NONE : nameOf(campaign, participantId)}
        />
        <StatusRow label="Player" value={playerId === null ? NONE : words(playerId)} />
        <StatusRow label="Movement points" value={String(budgets?.movement.remaining ?? 0)} />
        <StatusRow label="Action points" value={String(budgets?.action.remaining ?? 0)} />
        <StatusRow
          label="Order"
          value={order
            .map((slot) => nameOf(campaign, slot.participantId) + (slot.eligible ? '' : ' (out)'))
            .join(', ')}
        />
      </div>
    </Section>
  );
}

const ACTION_LABELS: Readonly<Record<string, string>> = {
  'begin-round': 'Begin round',
  'start-turn': 'Start turn',
  'end-turn': 'End turn',
  'advance-enemy': 'Let the enemy act',
};

export function TurnSection() {
  const campaign = useGameplayStore((state) => state.campaign);
  const characterId = useGameplayStore((state) => state.characterId);
  const { passUntil } = useGameplayStore.getState();
  const actions = useMemo(
    () => describeCampaignActions(campaign, characterId, GAMEPLAY_RULES),
    [campaign, characterId],
  );
  return (
    <Section title="Turn">
      {actions.map(({ command, refusal }) => {
        const { type } = command.command;
        const cacheId = 'cacheId' in command.command ? command.command.cacheId : null;
        return (
          <CommandButton
            key={type + (cacheId ?? '')}
            command={command}
            refusal={refusal}
            label={ACTION_LABELS[type] ?? `Collect ${words(cacheId ?? '').toLowerCase()}`}
          />
        );
      })}
      <Button
        size="sm"
        variant="outline"
        onClick={() => {
          passUntil(characterId);
        }}
      >
        Pass until the next turn of {nameOf(campaign, characterId)}
      </Button>
    </Section>
  );
}

/** What can be done with the chosen tile, on the map or in the arena. */
export function TileSection() {
  const campaign = useGameplayStore((state) => state.campaign);
  const characterId = useGameplayStore((state) => state.characterId);
  const selected = useGameplayStore((state) => state.selected);
  const isCombat = campaign.combat !== null;
  return (
    <Section title={isCombat ? 'Target' : 'Tile'}>
      <StatusRow label="Chosen tile" value={describe(selected)} />
      {!selected && (
        <Note>Click a tile on the board to go there{isCombat && ' or to act on it'}.</Note>
      )}
      {selected &&
        (isCombat ? (
          <CommandButton
            command={{
              system: 'combat',
              command: { type: 'move', characterId, destination: selected },
            }}
            label="Move here"
          />
        ) : (
          <MoveHere />
        ))}
      {isCombat ? <Abilities /> : <Caches />}
    </Section>
  );
}

function MoveHere() {
  const campaign = useGameplayStore((state) => state.campaign);
  const characterId = useGameplayStore((state) => state.characterId);
  const selected = useGameplayStore((state) => state.selected);
  if (!selected) return null;
  const plan = previewCampaignMovement(campaign, characterId, selected);
  return (
    <>
      <StatusRow
        label="Way"
        value={plan.found ? `${plan.cost} movement points` : words(plan.reason)}
      />
      <CommandButton
        command={{
          system: 'exploration',
          command: { type: 'move-character', characterId, destination: selected },
        }}
        label="Move here"
      />
    </>
  );
}

function Caches() {
  const campaign = useGameplayStore((state) => state.campaign);
  const caches = describeExploration(campaign, GAMEPLAY_RULES)?.caches ?? [];
  return caches.map(({ id, items }) => (
    <StatusRow
      key={id}
      label={`Here: ${words(id).toLowerCase()}`}
      value={items
        .map((item) =>
          item.kind === 'stack'
            ? `${item.quantity} ${itemName(item.itemId)}`
            : itemName(item.itemId),
        )
        .join(', ')}
    />
  ));
}

function Abilities() {
  const campaign = useGameplayStore((state) => state.campaign);
  const characterId = useGameplayStore((state) => state.characterId);
  const selected = useGameplayStore((state) => state.selected);
  const view = useMemo(() => describeCampaignCombat(campaign, GAMEPLAY_RULES), [campaign]);
  if (!view) return null;
  const position = view.combatants.find((each) => each.participantId === characterId)?.position;
  const target = selected ?? position;
  const occupant = view.combatants.find(
    (each) => target && hexEquals(each.position, target) && each.condition !== 'gone',
  );
  return (
    <>
      <StatusRow
        label="On the tile"
        value={occupant ? nameOf(campaign, occupant.participantId) : NONE}
      />
      {target &&
        view.abilities.map(({ abilityId, featureId, name, cooldown, usesLeft }) => {
          const use = {
            participantId: characterId,
            abilityId,
            target,
            ...(featureId !== null && { featureId }),
          };
          const preview = previewCampaignAbility(campaign, use, GAMEPLAY_RULES);
          const attack = preview && 'attacks' in preview ? preview.attacks[0] : undefined;
          const notes = [
            attack && `${percent(attack.hitChance)} to hit`,
            cooldown > 0 && `ready in ${cooldown} rounds`,
            usesLeft !== null && `${usesLeft} uses left`,
          ].filter(Boolean);
          return (
            <CommandButton
              key={`${abilityId} ${featureId ?? ''}`}
              command={{
                system: 'combat',
                command: {
                  type: 'use-ability',
                  characterId,
                  abilityId,
                  target,
                  ...(featureId !== null && { featureId }),
                },
              }}
              label={notes.length > 0 ? `${name} (${notes.join(', ')})` : name}
            />
          );
        })}
    </>
  );
}

export function CombatantsSection() {
  const campaign = useGameplayStore((state) => state.campaign);
  const view = useMemo(() => describeCampaignCombat(campaign, GAMEPLAY_RULES), [campaign]);
  if (!view) return null;
  return (
    <Section title="Combatants">
      <div>
        {view.combatants.map((each) => (
          <StatusRow
            key={each.participantId}
            label={nameOf(campaign, each.participantId)}
            value={[
              `${each.health}/${each.maximumHealth}`,
              describe(each.position),
              ...(each.condition === 'able' ? [] : [each.condition]),
              ...each.effects.map(({ name }) => name),
            ].join(', ')}
          />
        ))}
      </div>
    </Section>
  );
}
