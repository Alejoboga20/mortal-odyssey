import { useBoardSandboxStore } from '../board-sandbox-store.ts';
import { eventText } from './describe-session.ts';

const SHOWN = 30;

/** What the session reported, newest first. */
export function EventSection() {
  const events = useBoardSandboxStore((state) => state.events);
  const { session } = useBoardSandboxStore((state) => state.game);
  const lines = events.flatMap(({ number, revision, event }) => {
    const text = eventText(event, session);
    return text === null ? [] : [{ number, revision, text }];
  });
  return (
    <section aria-label="Events">
      <h2 className="font-medium">Events</h2>
      <ol
        aria-label="Session events"
        className="max-h-60 overflow-auto pt-1 text-sm text-muted-foreground"
      >
        {lines.slice(0, SHOWN).map(({ number, revision, text }) => (
          <li key={number}>
            {revision}: {text}
          </li>
        ))}
      </ol>
      {lines.length === 0 && <p className="text-sm">Nothing has happened yet.</p>}
    </section>
  );
}
