import type { CampaignDirective } from '@mortal-odyssey/game-core';

import { Choice } from '../../../components/Choice.tsx';
import { StatusRow } from '../../../components/StatusRow.tsx';
import { Button } from '../../../components/ui/button.tsx';
import { entryText, nameOf } from '../describe.ts';
import { PLAYER_COUNTS } from '../diagnostic-campaign.ts';
import { useGameplayStore } from '../gameplay-store.ts';
import { STAGES } from '../stages.ts';
import { Note, Section } from './parts.tsx';

export function StageSection() {
  const seen = useGameplayStore((state) => state.seen);
  return (
    <Section title="Stages">
      <div>
        {STAGES.map(({ name, events }) => (
          <StatusRow
            key={name}
            label={name}
            value={events.every((event) => seen.has(event)) ? 'reached' : 'open'}
          />
        ))}
      </div>
    </Section>
  );
}

export function CampaignSection() {
  const setup = useGameplayStore((state) => state.setup);
  const check = useGameplayStore((state) => state.check);
  const hasSave = useGameplayStore((state) => state.save !== null);
  const { restart, saveCampaign, restoreCampaign, replay, repeatLast } =
    useGameplayStore.getState();
  return (
    <Section title="Campaign">
      <Choice
        label="Human players"
        options={PLAYER_COUNTS}
        value={setup.players}
        onChange={(players) => {
          restart({ ...setup, players });
        }}
      />
      <StatusRow label="Seed" value={setup.seed} />
      <StatusRow label="Check" value={check ?? 'none'} />
      <div className="grid grid-cols-2 gap-2">
        <Button size="sm" variant="outline" onClick={saveCampaign}>
          Save
        </Button>
        <Button size="sm" variant="outline" disabled={!hasSave} onClick={restoreCampaign}>
          Restore
        </Button>
        <Button size="sm" variant="outline" onClick={replay}>
          Replay and compare
        </Button>
        <Button size="sm" variant="outline" onClick={repeatLast}>
          Repeat last command
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            restart(setup);
          }}
        >
          Start again
        </Button>
      </div>
      <Note>
        The save stays in this page. The last command is repeated with its old revision, so it has
        to be refused.
      </Note>
    </Section>
  );
}

const TEST = { system: 'exploration', id: 'sandbox' } as const;

/** Not commands: no player could do this. */
export function ShortcutSection() {
  const characterId = useGameplayStore((state) => state.characterId);
  const selected = useGameplayStore((state) => state.selected);
  const campaign = useGameplayStore((state) => state.campaign);
  const stepCount = useGameplayStore((state) => state.steps.length);
  const { direct } = useGameplayStore.getState();
  const { combat } = campaign;
  const subject = { kind: 'character', characterId } as const;
  const shortcuts: readonly (readonly [string, CampaignDirective])[] = [
    [
      'Poison',
      {
        type: 'carry-out',
        request: {
          type: 'apply-effect',
          effectId: `sandbox-poison-${stepCount}`,
          definitionId: 'poisoned',
          subject,
          cause: TEST,
          duration: { clock: 'world', rounds: 4 },
        },
      },
    ],
    [
      'Harm by 10',
      { type: 'carry-out', request: { type: 'change-health', subject, amount: -10, cause: TEST } },
    ],
    [
      'Heal by 10',
      { type: 'carry-out', request: { type: 'change-health', subject, amount: 10, cause: TEST } },
    ],
    ...(combat
      ? ([['Withdraw from combat', { type: 'withdraw-from-combat' }]] as const)
      : ([
          ['Pass one world round', { type: 'pass-world-rounds', rounds: 1, reason: 'sandbox' }],
        ] as const)),
    ...(selected && !combat
      ? ([
          [
            'Block the chosen tile for 2 rounds',
            {
              type: 'carry-out',
              request: {
                type: 'change-traversal',
                changeId: `sandbox-block-${stepCount}`,
                cause: TEST,
                coordinates: [selected],
                effect: { kind: 'block' },
                rounds: 2,
              },
            },
          ],
        ] as const)
      : []),
  ];
  return (
    <section
      aria-label="Diagnostic shortcuts"
      className="flex flex-col gap-2 rounded-lg border border-dashed border-destructive p-2"
    >
      <h2 className="font-medium">Diagnostic shortcuts</h2>
      <Note>
        Decisions of the host about {nameOf(campaign, characterId)}, not commands of a player.
      </Note>
      <div className="grid grid-cols-2 gap-2">
        {shortcuts.map(([label, directive]) => (
          <Button
            key={label}
            size="sm"
            variant="outline"
            className="h-auto min-h-7 whitespace-normal"
            onClick={() => {
              direct(directive);
            }}
          >
            {label}
          </Button>
        ))}
      </div>
    </section>
  );
}

const SHOWN_REPORTS = 60;

export function EventSection() {
  const reports = useGameplayStore((state) => state.reports);
  const count = useGameplayStore((state) => state.reportCount);
  const campaign = useGameplayStore((state) => state.campaign);
  return (
    <Section title="Events and requests">
      <StatusRow label="So far" value={String(count)} />
      <ol aria-label="Campaign events" className="flex flex-col gap-1 text-xs">
        {reports.slice(0, SHOWN_REPORTS).map(({ number, revision, entry }) => (
          <li key={number} className={entry.kind === 'request' ? 'italic opacity-70' : ''}>
            {revision}.{' '}
            {entry.kind === 'request'
              ? `Request: ${entryText(entry.request, campaign)}`
              : entryText(entry.event, campaign)}
          </li>
        ))}
      </ol>
    </Section>
  );
}
