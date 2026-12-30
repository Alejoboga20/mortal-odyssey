import type { CharacterId, CharacterModifier } from '../characters/index.js';
import type { ApplyEffectRequest, Cause, StartCombatRequest } from '../integration/index.js';
import { worldClock, type GameSession, type ModifierProvider } from '../session/index.js';
import { remainingRounds } from '../turns/index.js';
import { getDeity, type DivineCatalog } from './catalog.js';
import { interventionRefusal } from './commands.js';
import type {
  DeityId,
  DivineBenefit,
  DivineCostCategory,
  DivineCostChange,
  FavorThreshold,
  WrathPart,
} from './definitions.js';
import { patronOf } from './state.js';
import type { DivinePlace, DivineState, SimpleDivineRefusal, TempleAllegiance } from './types.js';
import { readId } from './validation.js';
import { activeWraths, remainingParts, wrathCause, wrathDefinition } from './wrath.js';

/**
 * The permanent modifiers of favor and of the temple, for `SessionRules.modifiersOf`. Never a wrath or
 * an intervention: those have a duration, so the effects system supplies them.
 *
 * A projection of one state: create a new one when it changes.
 */
export const divineModifiers =
  (state: DivineState, catalog: DivineCatalog): ModifierProvider =>
  (characterId) =>
    benefitsOf(state, catalog, characterId).flatMap(({ id, source, benefit }) =>
      (benefit.modifiers ?? []).map(({ target, value }, index): CharacterModifier => ({
        id: `${id}:${index}`,
        source,
        target,
        value,
      })),
    );

export interface DivineCostMultiplier {
  /** For the owner of the cost, who also rounds the result. 1 when no god cares. */
  readonly multiplier: number;
  /** For explanations. The multiplier is their product. */
  readonly sources: readonly {
    readonly id: string;
    readonly source: 'divine-favor' | 'temple-blessing' | 'divine-wrath';
    readonly deityId: DeityId;
    readonly percent: number;
  }[];
}

/** How the gods change what a character pays for something. Not a modifier of the character. */
export function divineCostMultiplier(
  state: DivineState,
  session: GameSession,
  catalog: DivineCatalog,
  {
    category,
    characterId,
  }: { readonly category: DivineCostCategory; readonly characterId: CharacterId },
): DivineCostMultiplier {
  const inCategory = (changes: readonly DivineCostChange[] = []) =>
    changes.filter((change) => change.category === category);
  const sources: DivineCostMultiplier['sources'] = [
    ...benefitsOf(state, catalog, characterId).flatMap(({ id, source, deityId, benefit }) =>
      inCategory(benefit.costChanges).map(({ percent }) => ({ id, source, deityId, percent })),
    ),
    ...activeWraths(state, session)
      .filter((wrath) => remainingParts(catalog, wrath).includes('costs'))
      .flatMap((wrath) =>
        inCategory(wrathDefinition(catalog, wrath).costChanges).map(({ percent }) => ({
          id: `divine:${wrath.id}`,
          source: 'divine-wrath' as const,
          deityId: wrath.deityId,
          percent,
        })),
      ),
  ];
  // Whole numbers first, so that the order of the sources does not matter.
  const product = sources.reduce((total, { percent }) => total * percent, 1);
  return { multiplier: product / 100 ** sources.length, sources };
}

/**
 * What angry gods do for the enemies of a combat that begins. Whoever coordinates calls it once with
 * the request for that combat, when its enemies exist, and passes the result to the effects system.
 * The effects have the cause of the wrath and never last longer than it.
 *
 * Changes no state, and gives the same identifiers for the same combat.
 */
export function enemyWrathRequests(
  state: DivineState,
  session: GameSession,
  catalog: DivineCatalog,
  { combatId, enemies }: Pick<StartCombatRequest, 'combatId' | 'enemies'>,
): readonly ApplyEffectRequest[] {
  const clock = worldClock(session);
  return activeWraths(state, session)
    .filter((wrath) => remainingParts(catalog, wrath).includes('effects'))
    .flatMap((wrath) =>
      (wrathDefinition(catalog, wrath).enemyEffectIds ?? []).flatMap((definitionId, index) =>
        enemies.map(({ participantId }): ApplyEffectRequest => ({
          type: 'apply-effect',
          effectId: readId(
            `divine:${wrath.id}:enemy:${index}:${combatId}:${participantId}`,
            'identifier of an effect on an enemy',
          ),
          definitionId,
          subject: { kind: 'enemy', combatId, participantId },
          cause: wrathCause(wrath),
          duration: { clock: 'world', rounds: remainingRounds(wrath.duration, clock) },
        })),
      ),
    );
}

export interface DivineCharacterView {
  readonly characterId: CharacterId;
  readonly patronId: DeityId | null;
  /** Null without a patron. */
  readonly favor: number | null;
  readonly thresholds: readonly { readonly favor: number; readonly isActive: boolean }[];
  /** Those of the patron. */
  readonly interventions: readonly {
    readonly interventionId: string;
    readonly favorCost: number;
    /** Null when it is available. The target, the turn and other costs are checked by the command. */
    readonly unavailable: SimpleDivineRefusal['reason'] | null;
  }[];
}

export interface DivineWrathView {
  readonly wrathId: string;
  /** Finds the effects and the traversal changes that belong to it. */
  readonly cause: Cause;
  readonly deityId: DeityId;
  readonly remainingRounds: number;
  readonly remainingParts: readonly WrathPart[];
  /** On characters, and on enemies of combats that begin now. */
  readonly effectDefinitionIds: readonly string[];
}

export interface DivineView {
  readonly characters: readonly DivineCharacterView[];
  readonly temple: TempleAllegiance | null;
  readonly wraths: readonly DivineWrathView[];
}

/** Everything that an interface may show. Calculated, never stored. */
export function describeDivine(
  state: DivineState,
  session: GameSession,
  catalog: DivineCatalog,
  /** Where each character can worship now. */
  placesOf: (characterId: CharacterId) => readonly DivinePlace[] = () => [],
): DivineView {
  const clock = worldClock(session);
  return {
    characters: session.party.characters.map(({ id: characterId }): DivineCharacterView => {
      const patronage = patronOf(state, characterId);
      if (!patronage) {
        return { characterId, patronId: null, favor: null, thresholds: [], interventions: [] };
      }
      const deity = getDeity(catalog, patronage.deityId);
      return {
        characterId,
        patronId: deity.id,
        favor: patronage.favor,
        thresholds: deity.favorThresholds.map((threshold) => ({
          favor: threshold.favor,
          isActive: isReached(threshold, patronage.favor),
        })),
        interventions: deity.interventions.map(({ id: interventionId, favorCost }) => ({
          interventionId,
          favorCost,
          unavailable:
            interventionRefusal(state, session, catalog, {
              characterId,
              interventionId,
              places: placesOf(characterId),
            })?.reason ?? null,
        })),
      };
    }),
    temple: state.temple,
    wraths: activeWraths(state, session).map((wrath): DivineWrathView => {
      const { consequences, enemyEffectIds = [] } = wrathDefinition(catalog, wrath);
      const parts = remainingParts(catalog, wrath);
      return {
        wrathId: wrath.id,
        cause: wrathCause(wrath),
        deityId: wrath.deityId,
        remainingRounds: remainingRounds(wrath.duration, clock),
        remainingParts: parts,
        effectDefinitionIds: parts.includes('effects')
          ? [
              ...consequences.flatMap((consequence) =>
                consequence.kind === 'effect' ? [consequence.definitionId] : [],
              ),
              ...enemyEffectIds,
            ]
          : [],
      };
    }),
  };
}

const isReached = (threshold: FavorThreshold, favor: number): boolean => favor >= threshold.favor;

/** The permanent benefits of a character: their own favor, and the temple of everyone. */
function benefitsOf(
  state: DivineState,
  catalog: DivineCatalog,
  characterId: CharacterId,
): readonly {
  readonly id: string;
  readonly source: 'divine-favor' | 'temple-blessing';
  readonly deityId: DeityId;
  readonly benefit: DivineBenefit;
}[] {
  const patronage = patronOf(state, characterId);
  const { temple } = state;
  return [
    ...(patronage
      ? getDeity(catalog, patronage.deityId)
          .favorThresholds.filter((threshold) => isReached(threshold, patronage.favor))
          .map((benefit) => ({
            id: `divine:favor:${patronage.deityId}:${benefit.favor}`,
            source: 'divine-favor' as const,
            deityId: patronage.deityId,
            benefit,
          }))
      : []),
    ...(temple
      ? [
          {
            id: `divine:temple:${temple.deityId}`,
            source: 'temple-blessing' as const,
            deityId: temple.deityId,
            benefit: getDeity(catalog, temple.deityId).temple.blessing,
          },
        ]
      : []),
  ];
}
