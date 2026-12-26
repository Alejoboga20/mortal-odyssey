import type { ReactNode } from 'react';

import { navigate } from '../hooks/use-pathname.ts';

/** A link between the application's own pages. */
export function PageLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <a
      href={to}
      className="self-start text-sm underline"
      onClick={(event) => {
        // Leave "open in a new tab" and similar to the browser.
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        navigate(to);
      }}
    >
      {children}
    </a>
  );
}
