import type { CharacterId } from '../characters/index.js';
import { createRandomStream } from '../random/index.js';
import { worldClock, type GameSession } from '../session/index.js';
import type { DivineCatalog } from './catalog.js';
import { getDeity } from './catalog.js';
import type { DeityId, DivineLimit } from './definitions.js';
import type {
  DivineEvent,
  DivineState,
  DivineSuccess,
  DivineUse,
  Patronage,
  SimpleDivineRefusal,
} from './types.js';
import { invalid, readId } from './validation.js';

/** What a campaign begins with. */
export interface DivineSetup {
  /** Whoever is left out has no patron. */
  readonly patrons?: Readonly<Record<CharacterId, DeityId>>;
  /** A temple that stands from the beginning. Without one, nobody is angry. */
  readonly temple?: { readonly buildingId: string; readonly definitionId: string };
}

/**
 * The gods at the beginning of a campaign.
 *
 * @throws RangeError when the setup names an unknown character, god or temple.
 */
export function createDivineState(
  session: GameSession,
  catalog: DivineCatalog,
  { patrons = {}, temple }: DivineSetup = {},
): DivineState {
  const ids = session.party.characters.map(({ id }) => id);
  const unknown = Object.keys(patrons).find((id) => !ids.includes(id));
  if (unknown !== undefined) invalid('patrons', `"${unknown}" is not in the party`);
  return {
    patrons: Object.fromEntries(
      ids.map((id): [CharacterId, Patronage | null] => {
        const deityId = Object.hasOwn(patrons, id) ? patrons[id] : undefined;
        if (deityId === undefined) return [id, null];
        getDeity(catalog, deityId);
        return [id, { deityId, favor: catalog.rules.patronage.initialFavor }];
      }),
    ),
    temple: temple
      ? {
          buildingId: readId(temple.buildingId, 'temple'),
          deityId:
            catalog.temples.get(temple.definitionId)?.id ??
            invalid('temple', `"${temple.definitionId}" is not a temple`),
        }
      : null,
    wraths: [],
    opportunities: Object.fromEntries(ids.map((id) => [id, []])),
    uses: [],
    processed: { demolishedBuildingIds: [], milestones: [], combatIds: [], favorChangeIds: [] },
    nextCause: 1,
    random: createRandomStream(session.seed, ['divine']).serialize(),
  };
}

/** Internal. */
export const refuseDivine = (reason: SimpleDivineRefusal['reason']): SimpleDivineRefusal => ({
  ok: false,
  reason,
});

/** Internal. */
export const unchanged = (session: GameSession, state: DivineState): DivineSuccess => ({
  ok: true,
  session,
  state,
  events: [],
  requests: [],
});

/** Internal. The next identifier of a cause, and the state in which it is taken. */
export const takeCause = (
  state: DivineState,
  kind: 'offering' | 'intervention' | 'appeasement' | 'wrath',
): { readonly id: string; readonly state: DivineState } => ({
  id: `${kind}:${state.nextCause}`,
  state: { ...state, nextCause: state.nextCause + 1 },
});

/** Internal. @throws RangeError when the character is not in the party. */
export function patronOf(state: DivineState, characterId: CharacterId): Patronage | null {
  const patronage = Object.hasOwn(state.patrons, characterId)
    ? state.patrons[characterId]
    : undefined;
  return patronage === undefined
    ? invalid('character', `"${characterId}" is not in the party`)
    : patronage;
}

/** Internal. Adds favor within its limits. Does nothing without a patron. */
export function addFavor(
  state: DivineState,
  { rules: { favor: limits } }: DivineCatalog,
  characterId: CharacterId,
  amount: number,
  reason: string,
): { readonly state: DivineState; readonly events: readonly DivineEvent[] } {
  const patronage = patronOf(state, characterId);
  if (!patronage) return { state, events: [] };
  const { deityId, favor: from } = patronage;
  const to = Math.min(limits.maximum, Math.max(limits.minimum, from + amount));
  if (to === from) return { state, events: [] };
  return {
    state: { ...state, patrons: { ...state.patrons, [characterId]: { deityId, favor: to } } },
    events: [{ type: 'favor-changed', characterId, deityId, from, to, reason }],
  };
}

/** Internal. */
export const hasOpportunity = (
  state: DivineState,
  characterId: CharacterId,
  opportunityId: string | undefined,
): boolean =>
  opportunityId === undefined ||
  (state.opportunities[characterId]?.includes(opportunityId) ?? false);

type UseKey = Omit<DivineUse, 'rounds'>;

const isSameUse = (a: UseKey, b: UseKey): boolean =>
  a.characterId === b.characterId && a.kind === b.kind && a.definitionId === b.definitionId;

function countedRounds(
  state: DivineState,
  session: GameSession,
  key: UseKey,
  { everyRounds }: DivineLimit,
): readonly number[] {
  const now = worldClock(session).elapsedRounds;
  const rounds = state.uses.find((use) => isSameUse(use, key))?.rounds ?? [];
  return everyRounds === null ? rounds : rounds.filter((round) => now - round < everyRounds);
}

/** Internal. How many more times the character may do it now. */
export const remainingUses = (
  state: DivineState,
  session: GameSession,
  key: UseKey,
  limit: DivineLimit,
): number => Math.max(0, limit.uses - countedRounds(state, session, key, limit).length);

/** Internal. Remembers a use, and forgets those that no longer count. */
export function recordUse(
  state: DivineState,
  session: GameSession,
  key: UseKey,
  limit: DivineLimit | null,
): DivineState {
  if (!limit) return state;
  const rounds = [...countedRounds(state, session, key, limit), worldClock(session).elapsedRounds];
  return {
    ...state,
    uses: [...state.uses.filter((use) => !isSameUse(use, key)), { ...key, rounds }],
  };
}
