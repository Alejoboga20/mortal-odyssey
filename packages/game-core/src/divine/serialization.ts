import type { CharacterId } from '../characters/index.js';
import { restoreRandom } from '../random/index.js';
import { worldClock, type GameSession } from '../session/index.js';
import { getDeity, wrathParts, type DivineCatalog } from './catalog.js';
import type { DivineState, DivineUse, DivineWrath, Patronage } from './types.js';
import {
  assertDistinct,
  invalid,
  readId,
  readInteger,
  readList,
  readOneOf,
  readRecord,
} from './validation.js';
import { wrathDefinition } from './wrath.js';

export const DIVINE_DATA_VERSION = 1;

/** The JSON-compatible form of the divine state. */
export interface DivineStateData extends DivineState {
  readonly version: typeof DIVINE_DATA_VERSION;
}

export const serializeDivineState = (state: DivineState): DivineStateData => ({
  version: DIVINE_DATA_VERSION,
  ...state,
});

/**
 * Restores the state from parsed JSON, which is not trusted. Returns no requests or events: what the
 * gods asked for is part of the other systems' saved states, and must not be asked for again.
 *
 * @param session The restored session that was saved together with it.
 * @throws RangeError or TypeError when the data is not a state of a supported version, or does not fit
 * the session or the definitions.
 */
export function deserializeDivineState(
  data: unknown,
  session: GameSession,
  catalog: DivineCatalog,
): DivineState {
  const saved = readRecord(data, 'divine data');
  if (saved.version !== DIVINE_DATA_VERSION) {
    invalid('divine data', `version ${JSON.stringify(saved.version)} is not supported`);
  }
  const now = worldClock(session).elapsedRounds;
  const nextCause = readInteger(saved.nextCause, 'next cause', 1, Number.MAX_SAFE_INTEGER);
  const processed = readRecord(saved.processed, 'processed events');
  const demolishedBuildingIds = readIds(processed.demolishedBuildingIds, 'demolished temples');
  const temple = saved.temple === null ? null : readTemple(saved.temple, catalog);
  if (temple && demolishedBuildingIds.includes(temple.buildingId)) {
    invalid('temple', 'it was demolished');
  }

  const wraths = readList(saved.wraths, 'wraths').map((wrath) =>
    readWrath(wrath, { catalog, now, nextCause }),
  );
  assertDistinct(
    wraths.map(({ id }) => id),
    'wraths',
  );
  if (wraths.some(({ buildingId }) => !demolishedBuildingIds.includes(buildingId))) {
    invalid('wraths', 'one is about a temple that was not demolished');
  }

  const characterIds = session.party.characters.map(({ id }) => id);
  const uses = readList(saved.uses, 'uses').map((use) =>
    readUse(use, { catalog, characterIds, now }),
  );
  assertDistinct(
    uses.map(({ characterId, kind, definitionId }) => [characterId, kind, definitionId].join(' ')),
    'uses',
  );
  const milestones = readList(processed.milestones, 'milestones').map((milestone) => {
    const { questId, milestoneId } = readRecord(milestone, 'milestone');
    return { questId: readId(questId, 'quest'), milestoneId: readId(milestoneId, 'milestone') };
  });
  assertDistinct(
    milestones.map(({ questId, milestoneId }) => `${questId} ${milestoneId}`),
    'milestones',
  );

  return {
    patrons: ofParty(saved.patrons, characterIds, 'patrons', (patronage) =>
      patronage === null ? null : readPatronage(patronage, catalog),
    ),
    temple,
    wraths,
    opportunities: ofParty(saved.opportunities, characterIds, 'opportunities', (ids) =>
      readIds(ids, 'opportunities'),
    ),
    uses,
    processed: {
      demolishedBuildingIds,
      milestones,
      combatIds: readIds(processed.combatIds, 'combats'),
      favorChangeIds: readIds(processed.favorChangeIds, 'favor changes'),
    },
    nextCause,
    random: restoreRandom(saved.random).serialize(),
  };
}

function readPatronage(data: unknown, catalog: DivineCatalog): Patronage {
  const { deityId, favor } = readRecord(data, 'patron');
  const { minimum, maximum } = catalog.rules.favor;
  return {
    deityId: getDeity(catalog, readId(deityId, 'patron')).id,
    favor: readInteger(favor, 'favor', minimum, maximum),
  };
}

function readTemple(data: unknown, catalog: DivineCatalog) {
  const { buildingId, deityId } = readRecord(data, 'temple');
  return {
    buildingId: readId(buildingId, 'temple'),
    deityId: getDeity(catalog, readId(deityId, 'god of the temple')).id,
  };
}

function readWrath(
  data: unknown,
  {
    catalog,
    now,
    nextCause,
  }: { readonly catalog: DivineCatalog; readonly now: number; readonly nextCause: number },
): DivineWrath {
  const saved = readRecord(data, 'wrath');
  const id = readId(saved.id, 'wrath');
  const number = /^wrath:([1-9]\d*)$/.exec(id)?.[1];
  // Otherwise a new cause could get the same identifier.
  if (number === undefined || Number(number) >= nextCause) invalid('wrath', 'unknown cause');
  const deityId = getDeity(catalog, readId(saved.deityId, 'god of a wrath')).id;
  const parts = wrathParts(wrathDefinition(catalog, { deityId }));
  const endedParts = readList(saved.endedParts, 'ended parts').map((part) =>
    readOneOf(part, 'ended part', parts),
  );
  assertDistinct(endedParts, 'ended parts');
  const duration = readRecord(saved.duration, 'duration of a wrath');
  return {
    id,
    deityId,
    buildingId: readId(saved.buildingId, 'temple of a wrath'),
    duration: {
      clock: readOneOf(duration.clock, 'clock of a wrath', ['world']),
      startedAt: readInteger(duration.startedAt, 'start of a wrath', 0, now),
      rounds: readInteger(duration.rounds, 'rounds of a wrath', 1),
    },
    endedParts,
  };
}

function readUse(
  data: unknown,
  {
    catalog,
    characterIds,
    now,
  }: {
    readonly catalog: DivineCatalog;
    readonly characterIds: readonly CharacterId[];
    readonly now: number;
  },
): DivineUse {
  const saved = readRecord(data, 'use');
  const kind = readOneOf(saved.kind, 'kind of a use', ['offering', 'intervention']);
  const known = kind === 'offering' ? catalog.offerings : catalog.interventions;
  return {
    characterId: readOneOf(saved.characterId, 'character of a use', characterIds),
    kind,
    definitionId: readOneOf(saved.definitionId, `used ${kind}`, [...known.keys()]),
    rounds: readList(saved.rounds, 'rounds of a use').map((round) =>
      readInteger(round, 'round of a use', 0, now),
    ),
  };
}

function ofParty<T>(
  data: unknown,
  characterIds: readonly CharacterId[],
  what: string,
  read: (value: unknown) => T,
): Readonly<Record<CharacterId, T>> {
  const values = readRecord(data, what);
  if (
    Object.keys(values).length !== characterIds.length ||
    !characterIds.every((id) => Object.hasOwn(values, id))
  ) {
    invalid(what, 'they are not those of the party');
  }
  return Object.fromEntries(characterIds.map((id) => [id, read(values[id])]));
}

function readIds(data: unknown, what: string): readonly string[] {
  const ids = readList(data, what).map((id) => readId(id, what));
  assertDistinct(ids, what);
  return ids;
}
