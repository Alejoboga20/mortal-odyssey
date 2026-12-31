import {
  campaignCommandRefusal,
  type CampaignCommand,
  type CampaignRefusal,
} from '@mortal-odyssey/game-core';
import type { ReactNode } from 'react';

import { Button } from '../../../components/ui/button.tsx';
import { goalOf, refusalText } from '../describe.ts';
import { GAMEPLAY_RULES, playerOf } from '../diagnostic-campaign.ts';
import { useGameplayStore } from '../gameplay-store.ts';

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h2 className="font-medium">{title}</h2>
      {children}
    </section>
  );
}

export const Note = ({ children }: { children: ReactNode }) => (
  <p className="text-sm text-muted-foreground">{children}</p>
);

/** Why a command would be refused now, for the player of its character. */
function useRefusal(command: CampaignCommand): CampaignRefusal | null {
  const campaign = useGameplayStore((state) => state.campaign);
  const characterId = useGameplayStore((state) => state.characterId);
  const owner = campaign.session.ownership.owners[characterId] ?? '';
  const playerId = playerOf(campaign, command, owner);
  return campaignCommandRefusal(campaign, command, playerId, GAMEPLAY_RULES);
}

/**
 * Sends a command. It can always be pressed, because the rules decide and not the button: what they
 * would answer stands below it.
 */
export function CommandButton({
  command,
  label,
  refusal: known,
}: {
  command: CampaignCommand;
  label: string;
  /** When a projection has said it already. */
  refusal?: CampaignRefusal | null;
}) {
  const campaign = useGameplayStore((state) => state.campaign);
  const calculated = useRefusal(command);
  const refusal = known === undefined ? calculated : known;
  return (
    <div className="flex flex-col">
      <Button
        size="sm"
        variant={refusal ? 'outline' : 'default'}
        className="h-auto min-h-7 justify-start py-1 text-left whitespace-normal"
        onClick={() => {
          useGameplayStore.getState().send(command);
        }}
      >
        {label}
      </Button>
      {refusal && (
        <span className="px-2 text-xs text-muted-foreground">
          {refusalText(refusal, goalOf(campaign, command))}
        </span>
      )}
    </div>
  );
}
