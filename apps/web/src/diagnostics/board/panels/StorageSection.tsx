import { storageAccess } from '@mortal-odyssey/game-core';
import { useState } from 'react';

import { Toggle } from '../../../components/asset-studio/Toggle.tsx';
import { Choice } from '../../../components/Choice.tsx';
import { StatusRow } from '../../../components/StatusRow.tsx';
import { Button } from '../../../components/ui/button.tsx';
import { useBoardSandboxStore } from '../board-sandbox-store.ts';
import { itemName } from '../gameplay-fixtures.ts';
import { itemText } from './describe-session.ts';
import { describe } from './format.ts';
import { AMOUNTS, selectionOf, type Amount } from './item-amounts.ts';

/** The communal storage. Anyone can look at it, and only characters who are there can use it. */
export function StorageSection() {
  const { session } = useBoardSandboxStore((state) => state.game);
  const id = useBoardSandboxStore((state) => state.activeCharacter);
  const { dispatch } = useBoardSandboxStore.getState();
  const [amount, setAmount] = useState<Amount>(5);
  const [isPartial, setPartial] = useState(false);
  const { settlement, storage } = session;
  const isThere = storageAccess(session, id).granted;
  return (
    <section aria-label="Storage">
      <h2 className="font-medium">Settlement storage</h2>
      <StatusRow label="Settlement" value={describe(settlement)} />
      <StatusRow label="Access" value={isThere ? 'yes' : 'no, the character is elsewhere'} />
      <Choice label="Amount to withdraw" options={AMOUNTS} value={amount} onChange={setAmount} />
      <Toggle label="Withdraw a part of it" isOn={isPartial} onChange={setPartial} />
      <ul aria-label="Stored items">
        {storage.items.map((entry) => (
          <li
            key={entry.kind === 'stack' ? entry.itemId : entry.instanceId}
            className="flex items-center gap-1 border-b py-2 text-sm"
          >
            <span className="grow">{itemText(entry)}</span>
            <Button
              size="xs"
              variant="outline"
              aria-label={`Withdraw ${itemName(entry.itemId)}`}
              disabled={!isThere}
              onClick={() =>
                dispatch({
                  type: 'withdraw-items',
                  characterId: id,
                  items: [selectionOf(entry, amount)],
                  policy: isPartial ? 'partial' : 'all-or-nothing',
                })
              }
            >
              Withdraw
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
