import {
  campaignBoard,
  describeCampaign,
  describeCampaignCombat,
  describeCampaignEncounters,
  describeCampaignParty,
  describeExploration,
  hexKey,
  toHexBoardView,
  type CampaignState,
  type HexCoordinate,
} from '@mortal-odyssey/game-core';

import type { VisualContext } from '../../features/board-rendering/context-scale.ts';
import {
  createBoardModel,
  createExploredBoardModel,
  type BoardModel,
  type BoardTheme,
} from '../../features/board-rendering/index.ts';
import { spreadOnTile } from '../board/token-motion.ts';
import { GOLDEN_THEME } from '../golden-scene/board-views.ts';
import { openTile, type PropPlacement, type TilePlacement } from '../golden-scene/placement.ts';
import { nameOf, words } from './describe.ts';
import { GAMEPLAY_RULES } from './diagnostic-campaign.ts';

/*
 * What the scene shows of a campaign, from its projections. Everything here is presentation: nothing
 * in a rule depends on a model, a place beside a tile or a direction.
 */

const THEME: BoardTheme = {
  ...GOLDEN_THEME,
  // Terrain without an approved tile. The rock of the arena is a placeholder.
  terrain: { ...GOLDEN_THEME.terrain, rock: { color: '#8c8a86', roughness: 0.9 } },
};

/** The construction system knows no coordinates for its sites. The temple is only drawn here. */
const TEMPLE_TILE: HexCoordinate = { q: -1, r: 1 };
const TEMPLES: Readonly<Record<string, string>> = {
  'temple-of-zeus': 'building-temple-zeus',
  'temple-of-ares': 'building-temple-ares',
};
const UNFINISHED = 'building-temple-unfinished';

/**
 * STAND-INS. The approved miniatures are a soldier and two philosophers, so an engineer, a physician and
 * a priest look like one of those, and bandits like soldiers. Names above the figures tell them apart.
 */
const LOOKS: Readonly<Record<string, string>> = {
  engineer: 'character-philosopher-young',
  physician: 'character-philosopher-young',
  priest: 'character-philosopher',
  philosopher: 'character-philosopher',
};
const SOLDIER = 'character-soldier';
const ITEM_LOOKS: Readonly<Record<string, readonly [socket: string, assetId: string]>> = {
  'bronze-sword': ['socket_hand_r', 'weapon-bronze-xiphos'],
  spear: ['socket_hand_r', 'weapon-hoplite-spear'],
  'philosophical-tome': ['socket_hand_r', 'weapon-philosophical-tome'],
  'round-shield': ['socket_hand_l', 'shield-round-bronze'],
};
const BANDIT_ITEMS = { socket_hand_r: 'weapon-hoplite-spear' };

export const GAMEPLAY_ASSETS: readonly string[] = [
  ...new Set([
    SOLDIER,
    ...Object.values(LOOKS),
    ...Object.values(ITEM_LOOKS).map(([, assetId]) => assetId),
    ...Object.values(TEMPLES),
    UNFINISHED,
    'item-amphora',
    'terrain-plains-002',
    'terrain-plains-004',
    'terrain-forest-002',
    'terrain-forest-004',
  ]),
];

export interface FigureView {
  readonly id: string;
  readonly assetId: string;
  readonly items: Readonly<Record<string, string>>;
  readonly coordinate: HexCoordinate;
  /** From the middle of the tile, in units of its radius. */
  readonly offset: { readonly x: number; readonly z: number };
  readonly kind: 'selected' | 'companion' | 'threat';
  readonly isDown: boolean;
  /** How many stand on the same tile. */
  readonly sharing: number;
}

export interface SceneView {
  readonly context: VisualContext;
  readonly board: BoardModel;
  readonly tiles: readonly TilePlacement[];
  readonly props: readonly PropPlacement[];
  readonly figures: readonly FigureView[];
  readonly reachable: readonly HexCoordinate[];
  readonly markers: readonly HexCoordinate[];
  readonly labels: readonly { readonly coordinate: HexCoordinate; readonly text: string }[];
}

const isForest = (terrainId: string) => terrainId === 'forest';
/** Drawn as prisms, because no approved tile shows them. */
export const PLAIN_TERRAINS: readonly string[] = ['water', 'rock'];

export function viewScene(campaign: CampaignState, characterId: string): SceneView {
  const isCombat = campaign.combat !== null;
  const known = campaignBoard(campaign);
  const board = isCombat
    ? createBoardModel(toHexBoardView(known), { theme: THEME })
    : createExploredBoardModel(campaign.session.board, campaign.session.exploration, {
        theme: THEME,
      });
  const tiles = [...known.tiles.values()].flatMap(({ coordinate, terrainId }) =>
    PLAIN_TERRAINS.includes(terrainId) ? [] : [openTile(coordinate, isForest(terrainId))],
  );
  return {
    context: isCombat ? 'combat' : 'exploration',
    board,
    tiles,
    ...(isCombat ? viewCombat(campaign) : viewWorld(campaign, characterId)),
  };
}

type Contents = Pick<SceneView, 'props' | 'figures' | 'reachable' | 'markers' | 'labels'>;

function itemsOf(campaign: CampaignState, characterId: string): Record<string, string> {
  const equipment = campaign.session.inventories[characterId]?.equipment ?? {};
  return Object.fromEntries(
    Object.values(equipment).flatMap(({ itemId }) => {
      const look = ITEM_LOOKS[itemId];
      return look ? [look] : [];
    }),
  );
}

function viewWorld(campaign: CampaignState, characterId: string): Contents {
  const { construction, session } = campaign;
  const party = describeCampaignParty(campaign, GAMEPLAY_RULES);
  const figures = party.map((hero): FigureView => {
    const here = party.filter(({ position }) => hexKey(position) === hexKey(hero.position));
    return {
      id: hero.characterId,
      assetId: LOOKS[hero.professionId] ?? SOLDIER,
      items: itemsOf(campaign, hero.characterId),
      coordinate: hero.position,
      offset: spreadOnTile(here.indexOf(hero), here.length),
      kind: hero.characterId === characterId ? 'selected' : 'companion',
      isDown: hero.condition !== 'able',
      sharing: here.length,
    };
  });

  const templeOf = (definitionId: string) =>
    Object.hasOwn(TEMPLES, definitionId) ? TEMPLES[definitionId] : undefined;
  const standing = construction.buildings.flatMap(
    ({ definitionId }) => templeOf(definitionId) ?? [],
  );
  const isStarted = construction.projects.some(
    ({ task }) => 'definitionId' in task && templeOf(task.definitionId),
  );
  const [temple = isStarted ? UNFINISHED : undefined] = standing;

  const encounters = describeCampaignEncounters(campaign, { characterId }, GAMEPLAY_RULES).filter(
    ({ status }) => status === 'available' || status === 'in-progress',
  );
  const labels = new Map<string, { coordinate: HexCoordinate; texts: string[] }>();
  const label = (coordinate: HexCoordinate, text: string) => {
    const known = labels.get(hexKey(coordinate));
    if (known) known.texts.push(text);
    else labels.set(hexKey(coordinate), { coordinate, texts: [text] });
  };
  for (const { coordinate, title } of encounters) if (coordinate) label(coordinate, title);
  for (const { definitionId, place } of construction.buildings) {
    if (place.kind === 'field') label(place.coordinate, words(definitionId));
  }
  label(session.settlement, 'Settlement');

  const { participantId } = describeCampaign(campaign);
  const position = participantId === null ? undefined : session.positions[participantId];
  return {
    props: [
      ...(temple
        ? [{ assetId: temple, coordinate: TEMPLE_TILE, turn: 90, scaleOf: 'building' } as const]
        : []),
      // Something lies there.
      ...session.caches
        .filter((cache) => campaignBoard(campaign).tiles.has(hexKey(cache.position)))
        .map((cache): PropPlacement => ({
          assetId: 'item-amphora',
          coordinate: cache.position,
          offset: [0.1, -0.62],
          scaleOf: 'prop',
        })),
    ],
    figures,
    reachable: (describeExploration(campaign, GAMEPLAY_RULES)?.reachable ?? [])
      .map(({ coordinate }) => coordinate)
      .filter((coordinate) => !position || hexKey(coordinate) !== hexKey(position)),
    markers: encounters.flatMap(({ coordinate }) => coordinate ?? []),
    labels: [...labels.values()].map(({ coordinate, texts }) => ({
      coordinate,
      text: texts.join(', '),
    })),
  };
}

function viewCombat(campaign: CampaignState): Contents {
  const view = describeCampaignCombat(campaign, GAMEPLAY_RULES);
  const { participantId: current } = describeCampaign(campaign);
  const standing = view?.combatants.filter(({ condition }) => condition !== 'gone') ?? [];
  return {
    props: [],
    figures: standing.map(({ participantId, side, position, condition }): FigureView => {
      const hero = campaign.session.party.characters.find(({ id }) => id === participantId);
      return {
        id: participantId,
        assetId: hero ? (LOOKS[hero.professionId] ?? SOLDIER) : SOLDIER,
        items: hero ? itemsOf(campaign, participantId) : BANDIT_ITEMS,
        coordinate: position,
        offset: { x: 0, z: 0 },
        kind: side === 'enemies' ? 'threat' : participantId === current ? 'selected' : 'companion',
        isDown: condition !== 'able',
        sharing: 1,
      };
    }),
    reachable: (view?.reachable ?? [])
      .map(({ coordinate }) => coordinate)
      .filter(
        (coordinate) => !standing.some((each) => hexKey(each.position) === hexKey(coordinate)),
      ),
    markers: [],
    labels: standing.map(({ participantId, position, health, maximumHealth }) => ({
      coordinate: position,
      text: `${nameOf(campaign, participantId)} ${health}/${maximumHealth}`,
    })),
  };
}
