import {
  describeCampaignEncounters,
  type CampaignCommand,
  type CampaignEvent,
  type CampaignRefusal,
  type CampaignState,
  type CheckProbabilities,
  type HexCoordinate,
  type IntegrationRequest,
} from '@mortal-odyssey/game-core';

import { describe as formatHex } from '../board/panels/format.ts';
import { GAMEPLAY_RULES } from './diagnostic-campaign.ts';

/** English words for plain data. Only for this sandbox. */

/** `turn-order-changed` becomes "Turn order changed". */
export const words = (id: string): string => {
  const text = id.replaceAll(/[-_:]/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
};

export const itemName = (itemId: string): string =>
  GAMEPLAY_RULES.session.items.items.get(itemId)?.name ?? itemId;

export const nameOf = ({ session, combat }: CampaignState, id: string): string => {
  const hero = session.party.characters.find((each) => each.id === id);
  if (hero) return hero.name;
  const index = combat?.enemies.findIndex(({ participantId }) => participantId === id) ?? -1;
  return index < 0 ? id : `Bandit ${index + 1}`;
};

export const percent = (share: number): string => `${Math.round(share * 100)}%`;

export const chancesText = ({ fullSuccess, partialSuccess, anyFailure }: CheckProbabilities) =>
  `${percent(fullSuccess)} success, ${percent(partialSuccess)} partial, ${percent(anyFailure)} failure`;

export function costText({
  materials,
  drachmas = 0,
}: {
  readonly materials: readonly { readonly itemId: string; readonly quantity: number }[];
  readonly drachmas?: number;
}): string {
  const parts = materials.map(({ itemId, quantity }) => `${quantity} ${itemName(itemId)}`);
  if (drachmas > 0) parts.push(`${drachmas} Drachmas`);
  return parts.join(', ') || 'free';
}

/** Where a character has to stand for a choice in an encounter. Null for every other command. */
export function goalOf(campaign: CampaignState, command: CampaignCommand): HexCoordinate | null {
  if (command.system !== 'encounters' || command.command.type !== 'choose-in-encounter')
    return null;
  const { encounterId, characterId } = command.command;
  return (
    describeCampaignEncounters(campaign, { characterId }, GAMEPLAY_RULES).find(
      (encounter) => encounter.encounterId === encounterId,
    )?.coordinate ?? null
  );
}

/**
 * The reason, and whatever else a refusal says about itself.
 *
 * @param goal Where to go for the refused command, for whoever is too far away.
 */
export function refusalText(
  { reason, ...rest }: Pick<CampaignRefusal, 'reason'>,
  goal: HexCoordinate | null = null,
): string {
  const details = Object.entries(rest).flatMap(([key, value]: [string, unknown]) => {
    if (key === 'ok') return [];
    const values: readonly unknown[] = Array.isArray(value) ? value : [value];
    return [
      values
        .map((each) =>
          goal && isTooFar(each) ? `too far, go to ${formatHex(goal)}` : detail(each),
        )
        .join('; '),
    ];
  });
  return details.length > 0 ? `${words(reason)}: ${details.join(', ')}` : words(reason);
}

const isTooFar = (value: unknown): boolean =>
  typeof value === 'object' && value !== null && 'kind' in value && value.kind === 'too-far';

const isCoordinate = (value: object): value is { q: number; r: number } =>
  'q' in value && 'r' in value;

function detail(value: unknown): string {
  if (Array.isArray(value)) return value.map(detail).join('; ');
  if (typeof value !== 'object' || value === null) return String(value).replaceAll('-', ' ');
  if (isCoordinate(value)) return formatHex(value);
  return Object.entries(value)
    .filter(([key]) => key !== 'ok')
    .map(([, each]) => detail(each))
    .join(' ');
}

/** What fits into a line: short values, with names instead of identifiers. */
export function entryText(
  { type, ...rest }: CampaignEvent | IntegrationRequest,
  campaign: CampaignState,
): string {
  const parts = Object.entries(rest).flatMap(([key, value]: [string, unknown]) => {
    if (typeof value === 'object' && value !== null) {
      return isCoordinate(value) ? [`${words(key).toLowerCase()} ${formatHex(value)}`] : [];
    }
    if (typeof value === 'string') {
      // Stories and identifiers alike say what they are.
      return key === 'narrative' || key.endsWith('Id') ? [nameOf(campaign, value)] : [words(value)];
    }
    if (typeof value === 'number') return [`${words(key).toLowerCase()} ${value}`];
    return value === true ? [words(key).toLowerCase()] : [];
  });
  return parts.length > 0 ? `${words(type)}: ${parts.join(', ')}` : words(type);
}
