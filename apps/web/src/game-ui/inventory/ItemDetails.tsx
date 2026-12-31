import type { ReactNode } from 'react';

import { Icon } from '../icons/Icon.tsx';
import { RARITIES, type ItemView } from './item-view.ts';

export interface ItemDetailsProps {
  item: ItemView;
  category: string;
  description: string;
  properties?: readonly { readonly label: string; readonly value: string }[] | undefined;
  /** Whether each one is met is the game's answer. */
  requirements?: readonly { readonly label: string; readonly isMet: boolean }[] | undefined;
  /** Such as the buttons for what can be done with it. */
  children?: ReactNode;
}

export function ItemDetails({
  item,
  category,
  description,
  properties = [],
  requirements = [],
  children,
}: ItemDetailsProps) {
  return (
    <article aria-label={item.name} className="flex flex-col gap-4">
      <header className="flex items-center gap-4">
        {item.icon !== undefined && (
          <img src={item.icon} alt="" className="size-20 rounded-control bg-elevated p-1" />
        )}
        <div>
          <h3 className="type-panel">{item.name}</h3>
          <p className="type-secondary text-content-muted">
            {[category, item.rarity && RARITIES[item.rarity].label].filter(Boolean).join(' · ')}
          </p>
        </div>
      </header>
      <p>{description}</p>
      {properties.length > 0 && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 type-hud">
          {properties.map(({ label, value }) => (
            <div key={label} className="contents">
              <dt className="text-content-muted">{label}</dt>
              <dd className="numeric">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {requirements.length > 0 && (
        <ul aria-label="Requirements" className="flex flex-col gap-1 type-secondary">
          {requirements.map(({ label, isMet }) => (
            <li
              key={label}
              className={`flex items-center gap-2 ${isMet ? 'text-success-text' : 'text-danger-text'}`}
            >
              <Icon name={isMet ? 'check' : 'cross'} label={isMet ? 'Met' : 'Not met'} />
              {label}
            </li>
          ))}
        </ul>
      )}
      {children}
    </article>
  );
}
