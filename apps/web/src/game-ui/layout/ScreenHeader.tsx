import type { ReactNode } from 'react';

/** Title of a screen. The right edge stays free for the shell's full-screen button. */
export function ScreenHeader({
  title,
  description,
  children,
}: {
  title: string;
  description?: string | undefined;
  /** Such as `Tabs`, or whose turn it is. */
  children?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-10 gap-y-3 border-b border-bronze/60 py-4 pr-[calc(var(--screen-margin)+1.5rem)] pl-(--screen-margin)">
      <div>
        <h1 className="type-screen text-ivory">{title}</h1>
        {description !== undefined && (
          <p className="type-secondary text-content-muted">{description}</p>
        )}
      </div>
      {children}
    </header>
  );
}
