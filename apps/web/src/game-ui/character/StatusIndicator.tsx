import { Icon, type IconName } from '../icons/Icon.tsx';

export type StatusKind = 'helpful' | 'harmful' | 'divine' | 'curse' | 'neutral';

export interface StatusView {
  readonly id: string;
  readonly label: string;
  readonly kind: StatusKind;
  /** As text, such as "2 rounds". */
  readonly remaining?: string | undefined;
}

const KINDS: Record<StatusKind, { icon: IconName; color: string }> = {
  helpful: { icon: 'up', color: 'text-success-text' },
  harmful: { icon: 'down', color: 'text-danger-text' },
  divine: { icon: 'divine', color: 'text-divine-text' },
  curse: { icon: 'curse', color: 'text-curse-text' },
  neutral: { icon: 'info', color: 'text-content-muted' },
};

export function StatusIndicator({ label, kind, remaining }: Omit<StatusView, 'id'>) {
  const { icon, color } = KINDS[kind];
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-surface-line px-2.5 py-0.5 type-secondary">
      <Icon name={icon} label={kind} className={color} />
      {label}
      {remaining !== undefined && <span className="numeric text-content-muted">{remaining}</span>}
    </span>
  );
}
