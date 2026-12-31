import type { ReactNode } from 'react';

export interface PanelProps {
  /** Also names the panel for screen readers. */
  title?: string | undefined;
  /** `paper` is for narration: encounters, quests and important outcomes. Operations stay `dark`. */
  surface?: 'dark' | 'elevated' | 'paper' | undefined;
  className?: string | undefined;
  children: ReactNode;
}

const SURFACES = {
  dark: 'bg-panel border-line',
  elevated: 'bg-elevated border-control-line',
  paper: 'bg-paper border-ornament',
} as const;

/** A titled surface. Colors of everything inside follow it. */
export function Panel({ title, surface = 'dark', className = '', children }: PanelProps) {
  return (
    <section
      aria-label={title}
      data-surface={surface === 'paper' ? 'paper' : 'dark'}
      className={`flex flex-col gap-4 rounded-panel border p-6 text-content shadow-panel ${SURFACES[surface]} ${className}`}
    >
      {title !== undefined && (
        <h2 className="type-panel">
          {title}
          {surface === 'paper' && <PaperRule />}
        </h2>
      )}
      {children}
    </section>
  );
}

/** The one Greek ornament: a short key pattern below a title on parchment. */
function PaperRule() {
  return (
    <svg
      viewBox="0 0 96 8"
      aria-hidden
      className="mt-2 h-2 w-24 text-ornament"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
    >
      <path d="M0 7h14V1H6v3h4M16 7h14V1h-8v3h4M32 7h14V1h-8v3h4M48 7h14V1h-8v3h4M64 7h14V1h-8v3h4M80 7h14V1h-8v3h4" />
    </svg>
  );
}
