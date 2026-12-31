import { Icon, type IconName } from '../icons/Icon.tsx';

export interface QuestView {
  readonly title: string;
  readonly kind: 'main' | 'side';
  readonly status: 'active' | 'completed' | 'failed' | 'expired';
  readonly summary: string;
  readonly objectives: readonly {
    readonly label: string;
    readonly isDone: boolean;
    /** As text, such as "2/5". */
    readonly progress?: string | undefined;
  }[];
  /** Only for a real limit of this quest. As text, such as "3 rounds left". */
  readonly deadline?: string | undefined;
}

const STATUSES: Record<QuestView['status'], { label: string; icon: IconName }> = {
  active: { label: 'Active', icon: 'info' },
  completed: { label: 'Completed', icon: 'check' },
  failed: { label: 'Failed', icon: 'cross' },
  expired: { label: 'Expired', icon: 'wait' },
};

export function QuestEntry({ quest }: { quest: QuestView }) {
  const { title, kind, status, summary, objectives, deadline } = quest;
  return (
    <article aria-label={title} className="flex flex-col gap-3">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="flex items-center gap-3 type-panel">
          <Icon name={kind} label={kind === 'main' ? 'Main quest' : 'Side quest'} />
          {title}
        </h3>
        <span className="flex items-center gap-2 type-hud text-content-muted">
          <Icon name={STATUSES[status].icon} />
          {STATUSES[status].label}
        </span>
      </header>
      <p>{summary}</p>
      <ul aria-label="Objectives" className="flex flex-col gap-1 type-secondary">
        {objectives.map(({ label, isDone, progress }) => (
          <li key={label} className="flex items-center gap-2">
            <span className="inline-flex size-5 items-center justify-center border border-control-line">
              {isDone && <Icon name="check" label="Done" className="text-success-text" />}
            </span>
            {label}
            {progress !== undefined && <span className="numeric">{progress}</span>}
          </li>
        ))}
      </ul>
      {deadline !== undefined && (
        <p className="flex items-center gap-2 type-hud text-danger-text">
          <Icon name="wait" />
          {deadline}
        </p>
      )}
    </article>
  );
}
