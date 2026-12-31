import { FocusableCard } from '../controls/FocusableCard.tsx';
import { Icon } from '../icons/Icon.tsx';
import type { Press } from '../navigation/navigation-system.ts';
import { RARITIES, type ItemView } from './item-view.ts';

export interface ItemSlotProps {
  id: string;
  /** Null for an empty slot, which can have the focus too. */
  item: ItemView | null;
  isSelected?: boolean | undefined;
  onPress?: ((press: Press) => void) | undefined;
  onContext?: ((press: Press) => void) | undefined;
}

export function ItemSlot({ id, item, isSelected = false, onPress, onContext }: ItemSlotProps) {
  const rarity = item?.rarity && RARITIES[item.rarity];
  const label = item
    ? [
        item.name,
        item.quantity === undefined ? null : `${item.quantity}`,
        rarity?.label,
        item.isEquipped ? 'equipped' : null,
      ]
        .filter(Boolean)
        .join(', ')
    : 'Empty slot';
  return (
    <FocusableCard
      id={id}
      label={label}
      isSelected={isSelected}
      onPress={item ? onPress : undefined}
      commands={item && onContext ? { context: onContext } : undefined}
      className={`aspect-square p-2! ${rarity?.border ?? 'border-line!'}`}
    >
      {item && (
        <div className="relative flex size-full min-h-0 items-center justify-center">
          {item.icon === undefined ? (
            <span className="line-clamp-3 text-center type-secondary">{item.name}</span>
          ) : (
            <img src={item.icon} alt="" className="absolute inset-0 size-full object-contain" />
          )}
          {item.quantity !== undefined && (
            <span className="absolute right-0 bottom-0 rounded-sm bg-canvas px-1.5 numeric type-hud">
              {item.quantity}
            </span>
          )}
          {item.isEquipped && (
            <Icon name="equipped" className="absolute top-0 left-0 text-accent-text" />
          )}
          {rarity && (
            <span aria-hidden className="absolute bottom-1 left-0 flex gap-0.5">
              {Array.from({ length: rarity.dots }, (_, index) => (
                <span key={index} className="size-1.5 rounded-full bg-content" />
              ))}
            </span>
          )}
        </div>
      )}
    </FocusableCard>
  );
}
