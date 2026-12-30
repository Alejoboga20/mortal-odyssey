/*
 * The approved miniatures of the Golden Scene, and how each of them shows an action. Presentation of this
 * page: equipment and clips say nothing about what a character may use or do.
 */

export const FIGURES = {
  soldier: { assetId: 'character-soldier', name: 'Soldier', height: 1.16, reach: 0.44, ring: 0.48 },
  philosopher: {
    assetId: 'character-philosopher',
    name: 'Philosopher',
    height: 1.12,
    reach: 0.44,
    ring: 0.48,
  },
  /** Only with the whole party. */
  spearman: {
    assetId: 'character-soldier',
    name: 'Second soldier',
    height: 1.16,
    reach: 0.44,
    ring: 0.48,
  },
  scholar: {
    assetId: 'character-philosopher-young',
    name: 'Young philosopher',
    height: 1.12,
    reach: 0.44,
    ring: 0.48,
  },
  minotaur: { assetId: 'creature-minotaur', name: 'Minotaur', height: 1.8, reach: 0.7, ring: 0.7 },
} as const;
export type FigureId = keyof typeof FIGURES;

export const PARTIES = { pair: 2, four: 4 } as const;
export type PartySize = keyof typeof PARTIES;
const MEMBERS = ['soldier', 'philosopher', 'spearman', 'scholar'] as const;
export type MemberId = (typeof MEMBERS)[number];
export const membersOf = (party: PartySize): readonly MemberId[] =>
  MEMBERS.slice(0, PARTIES[party]);

export const SOLDIER_WEAPONS = ['weapon-bronze-xiphos', 'weapon-hoplite-spear', 'none'] as const;
export const PHILOSOPHER_ITEMS = [
  'weapon-philosophical-tome',
  'weapon-bronze-xiphos',
  'none',
] as const;

export interface Equipment {
  readonly soldierWeapon: (typeof SOLDIER_WEAPONS)[number];
  readonly hasShield: boolean;
  readonly hasHelmet: boolean;
  readonly philosopherItem: (typeof PHILOSOPHER_ITEMS)[number];
  readonly hasAxe: boolean;
}

/** What a figure carries, by socket. The panel changes the first soldier, philosopher and Minotaur. */
export function equipmentOf(id: FigureId, chosen: Equipment): Readonly<Record<string, string>> {
  const worn: Readonly<Record<string, string | null>> = {
    soldier: {
      socket_hand_r: chosen.soldierWeapon,
      socket_hand_l: chosen.hasShield ? 'shield-round-bronze' : null,
      socket_head: chosen.hasHelmet ? 'helmet-corinthian' : null,
    },
    philosopher: { socket_hand_r: chosen.philosopherItem },
    spearman: { socket_hand_r: 'weapon-hoplite-spear', socket_hand_l: 'shield-round-bronze' },
    scholar: { socket_hand_r: 'weapon-philosophical-tome' },
    minotaur: { socket_hand_r: chosen.hasAxe ? 'weapon-minotaur-axe' : null },
  }[id];
  return Object.fromEntries(
    Object.entries(worn).flatMap(([socket, item]) =>
      item && item !== 'none' ? [[socket, item]] : [],
    ),
  );
}

export const ACTIONS = ['idle', 'walk', 'attack', 'gesture', 'hit'] as const;
export type Action = (typeof ACTIONS)[number];

const ATTACKS: Readonly<Record<string, string>> = {
  'weapon-bronze-xiphos': 'melee-attack',
  'weapon-hoplite-spear': 'melee-thrust',
  'weapon-philosophical-tome': 'melee-tome',
};
const isScholar = (id: FigureId) => id === 'philosopher' || id === 'scholar';

/** A clip that the model really has. Without one for the action it stands in `idle`. */
export function clipOf(id: FigureId, action: Action, equipment: Readonly<Record<string, string>>) {
  if (action === 'walk') return 'walk';
  if (action === 'attack') {
    if (id === 'minotaur') return 'melee-attack';
    return ATTACKS[equipment['socket_hand_r'] ?? ''] ?? 'idle';
  }
  if (action === 'gesture') {
    if (id === 'minotaur') return 'charge-ready';
    return isScholar(id) ? 'idle-ponder' : 'idle';
  }
  return action === 'hit' && id === 'minotaur' ? 'receive-hit' : 'idle';
}

export const FIGURE_ASSETS: readonly string[] = [
  ...new Set([
    ...Object.values(FIGURES).map(({ assetId }) => assetId),
    ...SOLDIER_WEAPONS.filter((id) => id !== 'none'),
    ...PHILOSOPHER_ITEMS.filter((id) => id !== 'none'),
    'shield-round-bronze',
    'helmet-corinthian',
    'weapon-minotaur-axe',
  ]),
];
