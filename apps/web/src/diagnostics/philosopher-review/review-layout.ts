/*
 * What the page for GR-02 shows, and from where. Placement is written down: nothing here draws from
 * the game's random numbers.
 */

export const CHARACTERS = ['character-philosopher', 'character-philosopher-young'] as const;
export type CharacterId = (typeof CHARACTERS)[number];

export const ITEMS = ['weapon-philosophical-tome', 'weapon-bronze-xiphos', 'none'] as const;
export type Item = (typeof ITEMS)[number];

export const CLIPS = [
  'idle',
  'idle-ponder',
  'walk',
  'melee-tome',
  'melee-attack',
  'melee-thrust',
] as const;
export type ClipName = (typeof CLIPS)[number];

/** The approved benchmark, always in its guard and with its own equipment. */
export const SOLDIER = 'character-soldier';
export const SOLDIER_EQUIPMENT = {
  socket_hand_r: 'weapon-bronze-xiphos',
  socket_hand_l: 'shield-round-bronze',
  socket_head: 'helmet-corinthian',
} as const;

/** The middle of the board has a path from the west to the east. Turns are sixths, as in the board. */
export const TILES = [
  { coordinate: { q: 0, r: 0 }, assetId: 'terrain-plains-001', turns: 0 },
  { coordinate: { q: -1, r: 0 }, assetId: 'terrain-plains-001', turns: 3 },
  { coordinate: { q: 1, r: 0 }, assetId: 'terrain-plains-001', turns: 0 },
  { coordinate: { q: 0, r: -1 }, assetId: 'terrain-plains-002', turns: 1 },
  { coordinate: { q: 1, r: -1 }, assetId: 'terrain-plains-004', turns: 2 },
  { coordinate: { q: -1, r: 1 }, assetId: 'terrain-plains-004', turns: 4 },
  { coordinate: { q: 0, r: 1 }, assetId: 'terrain-plains-002', turns: 3 },
] as const;

/** Size on the exploration board, as in the art review: a choice of the context, not a correction. */
export const TOKEN_SCALE = 0.62;
/** Where both stand when they are compared, in units of the tile radius. */
export const PAIR_OFFSET = 0.42;

export const FRAMINGS = [
  'board',
  'pair',
  'front',
  'three-quarter',
  'rear',
  'above',
  'face',
] as const;
export type Framing = (typeof FRAMINGS)[number];

/** Degrees, height of the middle of the picture and zoom. The first two use the board's own angle. */
export const VIEWS: Readonly<
  Record<Framing, { azimuth: number; elevation: number; y: number; zoom: number }>
> = {
  board: { azimuth: -20, elevation: 45, y: 0, zoom: 1 },
  pair: { azimuth: 0, elevation: 14, y: 0.56, zoom: 2.3 },
  front: { azimuth: 0, elevation: 8, y: 0.58, zoom: 3 },
  'three-quarter': { azimuth: 32, elevation: 22, y: 0.56, zoom: 3 },
  rear: { azimuth: 180, elevation: 12, y: 0.56, zoom: 3 },
  above: { azimuth: -20, elevation: 45, y: 0.56, zoom: 3 },
  face: { azimuth: 12, elevation: 8, y: 0.985, zoom: 11 },
};

export const tileIds: readonly string[] = [...new Set(TILES.map(({ assetId }) => assetId))];
