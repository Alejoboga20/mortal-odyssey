import {
  describeCampaign,
  deserializeCampaign,
  isSameCampaign,
  serializeCampaign,
  type CampaignCommand,
  type CampaignDirective,
  type CampaignEvent,
  type CampaignRefusal,
  type CampaignState,
  type HexCoordinate,
  type IntegrationRequest,
} from '@mortal-odyssey/game-core';
import { create } from 'zustand';

import type { LoadReport } from '../../hooks/use-models.ts';
import {
  carryOut,
  DEFAULT_SEED,
  GAMEPLAY_RULES,
  playerOf,
  startCampaign,
  type GameplaySetup,
  type Step,
} from './diagnostic-campaign.ts';

export interface Report {
  /** Counts up. */
  readonly number: number;
  /** The revision after it. */
  readonly revision: number;
  readonly entry:
    | { readonly kind: 'event'; readonly event: CampaignEvent }
    | { readonly kind: 'request'; readonly request: IntegrationRequest };
}

interface GameplayState {
  readonly setup: GameplaySetup;
  readonly campaign: CampaignState;
  /** Only what was carried out. */
  readonly steps: readonly Step[];
  /** From new to old. */
  readonly reports: readonly Report[];
  readonly reportCount: number;
  /** Types of every event so far, for the stages. */
  readonly seen: ReadonlySet<string>;
  readonly refusal: CampaignRefusal | null;
  /** What `refusal` is about. Null for a directive. */
  readonly refusedCommand: CampaignCommand | null;
  /** Whom the panels are about. Follows the turns. */
  readonly characterId: string;
  readonly selected: HexCoordinate | null;
  readonly hovered: HexCoordinate | null;
  /** What a file would hold, and what it was made of, to compare. */
  readonly save: {
    readonly json: string;
    readonly campaign: CampaignState;
    readonly steps: readonly Step[];
  } | null;
  readonly check: string | null;
  readonly arePanelsOpen: boolean;
  readonly load: LoadReport;

  /** Sends a command. Tells whether it was carried out. */
  readonly send: (command: CampaignCommand, playerId?: string) => boolean;
  /** A decision of the host, which no player could make. */
  readonly direct: (directive: CampaignDirective) => boolean;
  /** Sends the last command once more, exactly as it was. */
  readonly repeatLast: () => void;
  /** Lets everyone pass, with ordinary commands, until this character has a new turn. */
  readonly passUntil: (characterId: string) => void;
  readonly restart: (setup: GameplaySetup) => void;
  readonly saveCampaign: () => void;
  readonly restoreCampaign: () => void;
  /** Carries out every step again from the beginning, and compares. */
  readonly replay: () => void;
  readonly update: (
    change: Partial<
      Pick<GameplayState, 'characterId' | 'selected' | 'hovered' | 'arePanelsOpen' | 'load'>
    >,
  ) => void;
}

/** Enough to read, and little enough to draw. */
const MAXIMUM_REPORTS = 400;
const MAXIMUM_PASSES = 60;

const begin = (setup: GameplaySetup) => {
  const { campaign, events, requests } = startCampaign(setup);
  return {
    setup,
    campaign,
    steps: [],
    refusal: null,
    refusedCommand: null,
    selected: null,
    save: null,
    check: null,
    characterId: campaign.session.party.characters[0]?.id ?? '',
    ...reported({ reports: [], reportCount: 0, seen: new Set() }, campaign, events, requests),
  };
};

function reported(
  { reports, reportCount, seen }: Pick<GameplayState, 'reports' | 'reportCount' | 'seen'>,
  { session: { revision } }: CampaignState,
  events: readonly CampaignEvent[],
  requests: readonly IntegrationRequest[],
) {
  const entries = [
    ...events.map((event) => ({ kind: 'event', event }) as const),
    ...requests.map((request) => ({ kind: 'request', request }) as const),
  ];
  const added = entries.map((entry, index) => ({
    number: reportCount + index + 1,
    revision,
    entry,
  }));
  return {
    reports: [...added.reverse(), ...reports].slice(0, MAXIMUM_REPORTS),
    reportCount: reportCount + entries.length,
    seen: new Set([...seen, ...events.map(({ type }) => type)]),
  };
}

export const useGameplayStore = create<GameplayState>()((set, get) => {
  const attempt = (step: Step): boolean => {
    const state = get();
    const result = carryOut(state.campaign, step);
    if (!result.ok) {
      set({
        refusal: result,
        refusedCommand: step.kind === 'command' ? step.command : null,
        check: null,
      });
      return false;
    }
    const { campaign, events, requests } = result;
    const { mode, participantId } = describeCampaign(campaign);
    const isCharacter =
      participantId !== null && Object.hasOwn(campaign.session.positions, participantId);
    const hasNewTurn = participantId !== describeCampaign(state.campaign).participantId;
    set({
      campaign,
      steps: [...state.steps, step],
      refusal: null,
      check: null,
      ...reported(state, campaign, events, requests),
      ...(isCharacter && hasNewTurn && { characterId: participantId }),
      // Coordinates of the arena are not those of the world.
      ...(mode !== describeCampaign(state.campaign).mode && { selected: null }),
    });
    return true;
  };

  return {
    ...begin({ seed: DEFAULT_SEED, players: 2 }),
    hovered: null,
    arePanelsOpen: true,
    load: { status: 'none' },

    send: (command, playerId) => {
      const { campaign, characterId } = get();
      const { owners } = campaign.session.ownership;
      return attempt({
        kind: 'command',
        command,
        playerId: playerId ?? playerOf(campaign, command, owners[characterId] ?? ''),
        expectedRevision: campaign.session.revision,
      });
    },
    direct: (directive) => attempt({ kind: 'directive', directive }),
    repeatLast: () => {
      const last = get().steps.findLast(({ kind }) => kind === 'command');
      if (last) attempt(last);
    },
    passUntil: (characterId) => {
      const { send } = get();
      for (let pass = 0; pass < MAXIMUM_PASSES; pass += 1) {
        const { campaign } = get();
        const { mode, phase, participantId } = describeCampaign(campaign);
        const system = mode === 'combat' ? 'combat' : 'exploration';
        // The first pass ends a turn that this character has now.
        if (pass > 0 && phase === 'turn-active' && participantId === characterId) return;
        const isEnemy =
          participantId !== null && !Object.hasOwn(campaign.session.positions, participantId);
        const command: CampaignCommand =
          phase === 'between-rounds'
            ? { system, command: { type: 'begin-round' } }
            : isEnemy
              ? { system: 'combat', command: { type: 'advance-enemy' } }
              : {
                  system,
                  command: {
                    type: phase === 'awaiting-turn' ? 'start-turn' : 'end-turn',
                    characterId: participantId ?? '',
                  },
                };
        if (!send(command) || describeCampaign(get().campaign).mode !== mode) return;
      }
    },
    restart: (setup) => {
      set(begin(setup));
    },
    saveCampaign: () => {
      const { campaign, steps } = get();
      const json = JSON.stringify(serializeCampaign(campaign));
      set({
        save: { json, campaign, steps },
        check: `Saved ${Math.ceil(json.length / 1024)} KB`,
      });
    },
    restoreCampaign: () => {
      const { save, seen } = get();
      if (!save) return;
      const campaign = deserializeCampaign(JSON.parse(save.json), GAMEPLAY_RULES);
      set({
        campaign,
        steps: save.steps,
        refusal: null,
        selected: null,
        seen: new Set([...seen, 'campaign-restored']),
        check: isSameCampaign(campaign, save.campaign)
          ? 'Restored: identical to the saved campaign'
          : 'Restored: DIFFERENT from the saved campaign',
      });
    },
    replay: () => {
      const { setup, steps, campaign } = get();
      const start = startCampaign(setup).campaign;
      const replayed = steps.reduce<CampaignState | null>((state, step) => {
        const result = state && carryOut(state, step);
        return result?.ok ? result.campaign : null;
      }, start);
      const isSame = replayed !== null && isSameCampaign(replayed, campaign);
      set({ check: `Replay of ${steps.length} steps: ${isSame ? 'identical' : 'DIFFERENT'}` });
    },
    update: (change) => {
      set(change);
    },
  };
});
