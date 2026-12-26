import { useEffect, useState } from 'react';

import { inputSystem, type ActionEvent } from '../../../input/index.ts';

const LENGTH = 8;

/** The latest action events. They are few enough to go through React state. */
export function ActionLog() {
  const [entries, setEntries] = useState<{ id: number; event: ActionEvent }[]>([]);

  useEffect(
    () =>
      inputSystem.onAction((event) => {
        setEntries((previous) =>
          [{ id: (previous[0]?.id ?? 0) + 1, event }, ...previous].slice(0, LENGTH),
        );
      }),
    [],
  );

  return (
    <section aria-label="Action events" className="flex flex-col gap-2 text-sm">
      <h2 className="font-medium">Action events</h2>
      <ol className="min-h-40 border p-3 font-mono text-xs">
        {entries.map(({ id, event }) => (
          <li key={id}>
            {event.player ? `Player ${event.player}` : 'No player'} · {event.action} · {event.type}{' '}
            · {event.value.toFixed(2)} · {event.deviceId}
          </li>
        ))}
      </ol>
    </section>
  );
}
