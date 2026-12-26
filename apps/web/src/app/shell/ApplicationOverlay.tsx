import { useState, type ReactNode } from 'react';

import { Button } from '../../components/ui/button.tsx';
import { displaySystem, type FullscreenIssue } from '../../display/index.ts';
import { useDisplayState } from '../../hooks/use-display.ts';
import { usePwaStore } from '../../pwa/index.ts';

const FULLSCREEN_ISSUES: Record<FullscreenIssue, string> = {
  unsupported:
    'This browser does not allow full screen here. Open the page directly instead of inside a frame, or use Chrome or Edge.',
  'needs-activation':
    'Browsers only allow full screen after a click or a key press. A controller button does not count.',
  rejected: 'The browser refused full screen. Click the button to try again.',
  'browser-controlled':
    'Full screen was started from the browser, so only the browser can end it: F11, or Control + Command + F on a Mac.',
};

/** Above every screen: the full-screen control and messages from the application itself. */
export function ApplicationOverlay() {
  return (
    <div className="pointer-events-none absolute inset-0 z-50 flex flex-col items-end justify-between p-3 *:pointer-events-auto">
      <FullscreenButton />
      <div className="flex w-full max-w-sm flex-col gap-3 empty:hidden">
        <UpdateNotice />
        <FullscreenNotice />
      </div>
    </div>
  );
}

function FullscreenButton() {
  const isFullscreen = useDisplayState((state) => state.fullscreen !== 'off');
  return (
    <Button
      variant="outline"
      size="icon"
      aria-label="Toggle fullscreen"
      aria-pressed={isFullscreen}
      title={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
      onClick={(event) => {
        // After a mouse click, Enter should go back to being an action.
        if (event.detail > 0) event.currentTarget.blur();
        void displaySystem.toggleFullscreen();
      }}
    >
      <svg viewBox="0 0 16 16" aria-hidden fill="none" stroke="currentColor" strokeWidth={1.5}>
        <path
          d={
            isFullscreen
              ? 'M6 2v4H2M10 2v4h4M6 14v-4H2M10 14v-4h4'
              : 'M2 6V2h4M14 6V2h-4M2 10v4h4M14 10v4h-4'
          }
        />
      </svg>
    </Button>
  );
}

function FullscreenNotice() {
  const issue = useDisplayState((state) => state.fullscreenIssue);
  if (!issue) return null;
  const canRetry = issue === 'needs-activation' || issue === 'rejected';
  return (
    <Notice
      label="Fullscreen notice"
      onDismiss={() => {
        displaySystem.dismissFullscreenIssue();
      }}
      action={
        canRetry && (
          <Button onClick={() => void displaySystem.enterFullscreen()}>Go fullscreen</Button>
        )
      }
    >
      {FULLSCREEN_ISSUES[issue]}
    </Notice>
  );
}

function UpdateNotice() {
  const isUpdateAvailable = usePwaStore((state) => state.isUpdateAvailable);
  const [isDismissed, setIsDismissed] = useState(false);
  if (!isUpdateAvailable || isDismissed) return null;
  return (
    <Notice
      label="Update notice"
      onDismiss={() => {
        setIsDismissed(true);
      }}
      action={
        <Button
          onClick={() => {
            window.location.reload();
          }}
        >
          Reload
        </Button>
      }
    >
      A new version is available. Reloading leaves full screen, and controllers must join again.
    </Notice>
  );
}

interface NoticeProps {
  label: string;
  action: ReactNode;
  onDismiss: () => void;
  children: ReactNode;
}

function Notice({ label, action, onDismiss, children }: NoticeProps) {
  return (
    <section
      aria-label={label}
      className="flex flex-col gap-3 rounded-lg border bg-card p-4 text-sm text-card-foreground"
    >
      <p role="alert">{children}</p>
      <div className="flex gap-2">
        {action}
        <Button variant="outline" onClick={onDismiss}>
          Dismiss
        </Button>
      </div>
    </section>
  );
}
