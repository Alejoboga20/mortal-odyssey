import { FocusableGrid } from '../controls/FocusableGrid.tsx';
import type { Press } from '../navigation/navigation-system.ts';
import type { ItemView } from './item-view.ts';
import { ItemSlot } from './ItemSlot.tsx';

export interface SlotView {
  readonly id: string;
  readonly item: ItemView | null;
}

export function ItemGrid({
  label,
  slots,
  columns,
  selectedId,
  onChoose,
  onContext,
}: {
  label: string;
  slots: readonly SlotView[];
  columns: number;
  selectedId?: string | undefined;
  onChoose?: ((slotId: string, press: Press) => void) | undefined;
  onContext?: ((slotId: string, press: Press) => void) | undefined;
}) {
  return (
    <FocusableGrid label={label} columns={columns} className="gap-3">
      {slots.map(({ id, item }) => (
        <ItemSlot
          key={id}
          id={id}
          item={item}
          isSelected={id === selectedId}
          onPress={
            onChoose &&
            ((press) => {
              onChoose(id, press);
            })
          }
          onContext={
            onContext &&
            ((press) => {
              onContext(id, press);
            })
          }
        />
      ))}
    </FocusableGrid>
  );
}
