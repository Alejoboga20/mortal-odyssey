import type { ReactNode } from 'react';

import { Icon, type IconName } from '../icons/Icon.tsx';

type Tone = 'info' | 'success' | 'warning';

const TONES: Record<Tone, { icon: IconName; color: string }> = {
  info: { icon: 'info', color: 'border-l-bronze text-accent-text' },
  success: { icon: 'check', color: 'border-l-success text-success-text' },
  warning: { icon: 'warning', color: 'border-l-danger text-danger-text' },
};

export interface NotificationView {
  readonly id: string;
  readonly text: string;
  readonly tone?: Tone | undefined;
}

export function Notification({ text, tone = 'info' }: Omit<NotificationView, 'id'>) {
  const { icon, color } = TONES[tone];
  return (
    <p
      className={`flex appear items-center gap-3 rounded-control border border-l-8 border-line bg-elevated px-5 py-3 type-hud shadow-panel ${color}`}
    >
      <Icon name={icon} label={tone} />
      <span className="text-ivory">{text}</span>
    </p>
  );
}

/**
 * News that nobody has to answer, at the top of the screen and above windows. How long each one stays is
 * up to whoever keeps the list. Call `emitFeedback('notify')` where one is added.
 */
export function NotificationList({
  notifications,
}: {
  notifications: readonly NotificationView[];
}) {
  return (
    <div
      role="status"
      aria-label="Notifications"
      className="pointer-events-none absolute top-6 left-1/2 z-(--layer-notification) flex w-full max-w-xl -translate-x-1/2 flex-col gap-3"
    >
      {notifications.map(({ id, ...notification }) => (
        <Notification key={id} {...notification} />
      ))}
    </div>
  );
}

/** Something went wrong, what that means, and what can be done. */
export function ErrorMessage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div
      role="alert"
      className="flex gap-4 rounded-control border-2 border-danger bg-canvas p-4 text-ivory"
      data-surface="dark"
    >
      <Icon name="warning" className="mt-0.5 size-7 text-danger-text" />
      <div>
        <p className="type-control text-danger-text">{title}</p>
        <div className="type-secondary">{children}</div>
      </div>
    </div>
  );
}
