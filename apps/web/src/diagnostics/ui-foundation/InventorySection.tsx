import { useState } from 'react';

import { ItemComparison, ItemDetails, ItemGrid, Panel } from '../../game-ui/index.ts';
import { SLOTS } from './fixtures.ts';

export function InventorySection({ onNews }: { onNews: (text: string) => void }) {
  const [selectedId, setSelectedId] = useState('slot-2');
  const selected = SLOTS.find(({ id }) => id === selectedId);
  return (
    <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
      <Panel title="Backpack">
        <ItemGrid
          label="Slots"
          slots={SLOTS}
          columns={5}
          selectedId={selectedId}
          onChoose={setSelectedId}
          onContext={(id) => {
            onNews(`More about ${SLOTS.find((slot) => slot.id === id)?.item?.name ?? 'nothing'}`);
          }}
        />
      </Panel>
      {selected?.item && (
        <Panel title="Details">
          <ItemDetails
            item={selected.item}
            category={selected.category ?? ''}
            description={selected.description ?? ''}
            properties={selected.properties}
            requirements={selected.requirements}
          >
            {selected.comparison && (
              <ItemComparison candidateName={selected.item.name} {...selected.comparison} />
            )}
          </ItemDetails>
        </Panel>
      )}
    </div>
  );
}
