import type { ReactNode } from 'react';

import { Panel } from '../layout/Panel.tsx';

/** The story of an encounter on parchment. Its choices go inside, below the text. */
export function EncounterCard({
  title,
  illustration,
  narrative,
  children,
}: {
  title: string;
  /** Address of a picture that belongs to the game. */
  illustration?: string | undefined;
  narrative: string;
  children?: ReactNode;
}) {
  return (
    <Panel title={title} surface="paper">
      <div className="flex gap-6">
        {illustration !== undefined && (
          <img
            src={illustration}
            alt=""
            className="size-40 shrink-0 rounded-control border border-ornament bg-paper-inset object-contain"
          />
        )}
        <p className="max-w-[65ch]">{narrative}</p>
      </div>
      {children}
    </Panel>
  );
}
