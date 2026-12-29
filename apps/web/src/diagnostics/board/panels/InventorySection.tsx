import {
  cachesAt,
  carryingRules,
  exchangeAuthorization,
  getItemDefinition,
  getPartyCharacter,
  inspectInventory,
  isEquipment,
  storageAccess,
  type CharacterInventory,
  type ItemEntry,
  type ItemSelection,
} from '@mortal-odyssey/game-core';
import { useState } from 'react';

import { Toggle } from '../../../components/asset-studio/Toggle.tsx';
import { Choice } from '../../../components/Choice.tsx';
import { StatusRow } from '../../../components/StatusRow.tsx';
import { Button } from '../../../components/ui/button.tsx';
import { useBoardSandboxStore } from '../board-sandbox-store.ts';
import { rulesOf } from '../diagnostic-game.ts';
import { itemName } from '../gameplay-fixtures.ts';
import { CHARACTER_IDS } from '../party.ts';
import { positionOf } from '../sandbox-board.ts';
import { itemsText, itemText } from './describe-session.ts';
import { AMOUNTS, selectionOf, type Amount } from './item-amounts.ts';

/** What the active character carries, and everything that they can do with it. */
export function InventorySection() {
  const game = useBoardSandboxStore((state) => state.game);
  const id = useBoardSandboxStore((state) => state.activeCharacter);
  const { dispatch } = useBoardSandboxStore.getState();
  const [amount, setAmount] = useState<Amount>('all');
  const [isPartial, setPartial] = useState(false);
  const others = CHARACTER_IDS.filter((each) => each !== id);
  const [chosen, setChosen] = useState(others[0] ?? id);
  const receiver = others.includes(chosen) ? chosen : (others[0] ?? id);

  const { session } = game;
  const inventory = session.inventories[id];
  if (!inventory) return null;
  const rules = rulesOf(game);
  const usage = inspectInventory(inventory, carryingRules(session, id, rules));
  const policy = isPartial ? 'partial' : 'all-or-nothing';
  const isAtSettlement = storageAccess(session, id).granted;
  const isTogether = exchangeAuthorization(session, id, receiver).granted;
  const give = (items: readonly ItemSelection[]) =>
    dispatch({ type: 'give-items', characterId: id, toCharacterId: receiver, items, policy });
  const drachmas = amount === 'all' ? inventory.drachmas : amount;

  const actionsFor = (entry: ItemEntry) => {
    const definition = getItemDefinition(rules.items, entry.itemId);
    const slots =
      entry.kind === 'instance' && isEquipment(definition) ? definition.equipmentSlots : [];
    return (
      <>
        {entry.kind === 'instance' &&
          slots.map((equipmentSlot) => (
            <Action
              key={equipmentSlot}
              label={`Equip ${itemName(entry.itemId)}`}
              text="Equip"
              onClick={() => {
                const { instanceId } = entry;
                dispatch({ type: 'equip-item', characterId: id, instanceId, equipmentSlot });
              }}
            />
          ))}
        <Action
          label={`Give ${itemName(entry.itemId)}`}
          text="Give"
          isOff={!isTogether}
          onClick={() => give([selectionOf(entry, amount)])}
        />
        <Action
          label={`Deposit ${itemName(entry.itemId)}`}
          text="Deposit"
          isOff={!isAtSettlement}
          onClick={() =>
            dispatch({
              type: 'deposit-items',
              characterId: id,
              items: [selectionOf(entry, amount)],
              policy,
            })
          }
        />
      </>
    );
  };

  return (
    <section aria-label="Inventory">
      <h2 className="font-medium">Inventory</h2>
      <StatusRow label="Slots" value={`${usage.usedSlots} / ${usage.capacity.maximumSlots}`} />
      <StatusRow
        label="Carried resources"
        value={usage.resources
          .map(({ itemId, quantity, limit }) => `${itemName(itemId)} ${quantity}/${limit}`)
          .join(', ')}
      />
      <StatusRow label="Drachmas" value={String(inventory.drachmas)} />

      {cachesAt(session, positionOf(session, id)).map(({ id: cacheId, items }) => (
        <div key={cacheId} className="flex flex-col gap-2 border-b py-2 text-sm">
          <span role="status" aria-label="On this tile">
            On this tile: {itemsText(items)}
          </span>
          <Button
            onClick={() =>
              dispatch({ type: 'collect-items', characterId: id, cacheId, policy: 'partial' })
            }
          >
            Collect what fits
          </Button>
        </div>
      ))}

      <Choice label="Amount" options={AMOUNTS} value={amount} onChange={setAmount} />
      <Toggle label="Accept a part of it" isOn={isPartial} onChange={setPartial} />
      <Choice
        label="Give to"
        options={others}
        value={receiver}
        format={(each) => getPartyCharacter(session.party, each).name}
        onChange={setChosen}
      />
      <ul aria-label="Carried items">
        {carriedItems(inventory).map(({ entry, slots }) => (
          <li
            key={entry.kind === 'stack' ? entry.itemId : entry.instanceId}
            className="flex flex-wrap items-center gap-1 border-b py-2 text-sm"
          >
            <span className="grow">
              {itemText(entry)}
              {slots > 1 && ` (${slots} stacks)`}
            </span>
            {actionsFor(entry)}
          </li>
        ))}
      </ul>
      <ul aria-label="Equipment">
        {rules.items.equipmentSlots.map((equipmentSlot) => {
          const equipped = inventory.equipment[equipmentSlot];
          return (
            <li key={equipmentSlot} className="flex items-center gap-1 border-b py-2 text-sm">
              <span className="grow">
                {equipmentSlot}: {equipped ? itemText(equipped) : 'empty'}
              </span>
              {equipped && (
                <Action
                  label={`Unequip ${itemName(equipped.itemId)}`}
                  text="Unequip"
                  onClick={() => dispatch({ type: 'unequip-item', characterId: id, equipmentSlot })}
                />
              )}
            </li>
          );
        })}
      </ul>
      <div className="grid gap-2 pt-3">
        <Button
          variant="outline"
          disabled={!isTogether || drachmas === 0}
          onClick={() =>
            dispatch({
              type: 'give-drachmas',
              characterId: id,
              toCharacterId: receiver,
              amount: drachmas,
            })
          }
        >
          Give {drachmas} Drachmas
        </Button>
        <Button
          variant="outline"
          disabled={!isAtSettlement}
          onClick={() =>
            dispatch({
              type: 'deposit-items',
              characterId: id,
              items: 'all-resources',
              policy: 'partial',
            })
          }
        >
          Deposit all resources
        </Button>
      </div>
      <p className="pt-3 text-sm text-muted-foreground">
        Giving needs both characters on one tile, and storing needs the settlement. Diagnostic: all
        of this costs no action points, and nobody has to accept a gift.
      </p>
    </section>
  );
}

/** Stacks of one item together. No item of the sandbox has properties that keep stacks apart. */
function carriedItems({ slots }: CharacterInventory) {
  const items: { entry: ItemEntry; slots: number }[] = [];
  for (const entry of slots) {
    if (!entry) continue;
    const same = items.find((item) => item.entry.itemId === entry.itemId);
    if (entry.kind === 'stack' && same?.entry.kind === 'stack') {
      same.entry = { ...same.entry, quantity: same.entry.quantity + entry.quantity };
      same.slots += 1;
    } else items.push({ entry, slots: 1 });
  }
  return items;
}

interface ActionProps {
  label: string;
  text: string;
  isOff?: boolean;
  onClick: () => void;
}

const Action = ({ label, text, isOff = false, onClick }: ActionProps) => (
  <Button size="xs" variant="outline" aria-label={label} disabled={isOff} onClick={onClick}>
    {text}
  </Button>
);
