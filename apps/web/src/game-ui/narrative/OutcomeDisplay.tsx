import type { CheckOutcome } from '@mortal-odyssey/game-core';
import type { ReactNode } from 'react';

import { Icon } from '../icons/Icon.tsx';
import { OUTCOMES } from './outcomes.ts';

/** How something ended, in words, and what follows from it. */
export function OutcomeDisplay({
  outcome,
  narrative,
  consequences = [],
  children,
}: {
  outcome: CheckOutcome;
  narrative: string;
  /** Including rewards that did not fit, and where they stay. */
  consequences?: readonly string[] | undefined;
  children?: ReactNode;
}) {
  const { label, icon, color } = OUTCOMES[outcome];
  return (
    <section
      aria-label="Outcome"
      aria-live="polite"
      className={`flex appear flex-col gap-3 border-l-4 pl-5 ${color}`}
    >
      <h3 className="flex items-center gap-3 type-panel">
        <Icon name={icon} />
        {label}
      </h3>
      <div className="flex flex-col gap-3 text-content">
        <p>{narrative}</p>
        {consequences.length > 0 && (
          <ul className="list-disc pl-6 type-secondary">
            {consequences.map((each) => (
              <li key={each}>{each}</li>
            ))}
          </ul>
        )}
        {children}
      </div>
    </section>
  );
}
