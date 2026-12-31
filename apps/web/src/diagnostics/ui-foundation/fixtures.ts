import type {
  BarAction,
  BuildingView,
  CharacterView,
  ChoiceView,
  ComparedValue,
  CostView,
  DeityView,
  QuestView,
  RecipeView,
  RollView,
  SlotView,
} from '../../game-ui/index.ts';

/**
 * Invented values to look at the components with. No content, balance or rule of the game: every answer that
 * a rule would give, such as whether a cost is met, is simply written down here.
 */
const ICONS = '/assets/icons';
const PREVIEWS = '/assets/previews';

export const CHARACTERS: readonly CharacterView[] = [
  {
    id: 'character-1',
    name: 'Kallias',
    profession: 'Soldier',
    owner: 1,
    portrait: `${PREVIEWS}/characters/character-soldier.png`,
    health: { current: 18, maximum: 24 },
    movement: { current: 3, maximum: 5 },
    actions: { current: 1, maximum: 2 },
    statuses: [
      { id: 'blessing', label: 'Blessing of Ares', kind: 'divine', remaining: '3 rounds' },
      { id: 'tired', label: 'Tired', kind: 'harmful' },
    ],
  },
  {
    id: 'character-2',
    name: 'Theano',
    profession: 'Philosopher',
    owner: 2,
    portrait: `${PREVIEWS}/characters/character-philosopher.png`,
    health: { current: 14, maximum: 14 },
    movement: { current: 4, maximum: 4 },
    actions: { current: 2, maximum: 2 },
    statuses: [{ id: 'inspired', label: 'Inspired', kind: 'helpful', remaining: '1 round' }],
  },
  {
    id: 'character-3',
    name: 'Nikandros',
    profession: 'Engineer',
    owner: 1,
    health: { current: 4, maximum: 18 },
    movement: { current: 0, maximum: 12 },
    actions: { current: 0, maximum: 2 },
    statuses: [{ id: 'curse', label: 'Curse of Poseidon', kind: 'curse', remaining: '5 rounds' }],
  },
  {
    id: 'character-4',
    name: 'Philippa',
    profession: 'Physician',
    owner: 2,
    health: { current: 0, maximum: 16 },
    movement: { current: 0, maximum: 4 },
    actions: { current: 0, maximum: 2 },
    statuses: [{ id: 'down', label: 'Incapacitated', kind: 'harmful' }],
  },
];

export const ACTIONS: readonly BarAction[] = [
  { id: 'move', label: 'Move', icon: 'movement', isSelected: true },
  { id: 'spear', label: 'Spear', icon: 'action', cost: '1 AP' },
  { id: 'formation', label: 'Formation', cost: '2 AP', unavailable: 'Needs 2 action points' },
  { id: 'end', label: 'End turn' },
];

export interface ItemFixture extends SlotView {
  readonly category?: string;
  readonly description?: string;
  readonly properties?: readonly { label: string; value: string }[];
  readonly requirements?: readonly { label: string; isMet: boolean }[];
  /** Against what is equipped. */
  readonly comparison?: { currentName: string; values: readonly ComparedValue[] };
}

export const SLOTS: readonly ItemFixture[] = [
  {
    id: 'slot-1',
    item: {
      name: 'Hoplite spear',
      icon: `${ICONS}/weapons/weapon-hoplite-spear.png`,
      rarity: 'common',
      isEquipped: true,
    },
    category: 'Weapon',
    description: 'Long enough to keep trouble at a distance.',
    properties: [
      { label: 'Damage', value: '1D8' },
      { label: 'Range', value: '2' },
    ],
  },
  {
    id: 'slot-2',
    item: {
      name: 'Bronze xiphos',
      icon: `${ICONS}/weapons/weapon-bronze-xiphos.png`,
      rarity: 'uncommon',
    },
    category: 'Weapon',
    description: 'A short sword for close quarters.',
    properties: [
      { label: 'Damage', value: '1D6+1' },
      { label: 'Range', value: '1' },
    ],
    requirements: [{ label: 'Strength 5', isMet: true }],
    comparison: {
      currentName: 'Hoplite spear',
      values: [
        { label: 'Damage', current: '1D8', candidate: '1D6+1', change: 'same' },
        { label: 'Range', current: '2', candidate: '1', change: 'worse' },
        { label: 'Accuracy', current: '+0', candidate: '+2', change: 'better' },
      ],
    },
  },
  {
    id: 'slot-3',
    item: {
      name: 'Philosophical tome',
      icon: `${ICONS}/weapons/weapon-philosophical-tome.png`,
      rarity: 'rare',
    },
    category: 'Weapon',
    description: 'Heavy arguments, literally.',
    requirements: [{ label: 'Intellect 6', isMet: false }],
  },
  {
    id: 'slot-4',
    item: {
      name: 'Minotaur axe',
      icon: `${ICONS}/weapons/weapon-minotaur-axe.png`,
      rarity: 'legendary',
    },
    category: 'Weapon',
    description: 'Its last owner no longer needs it.',
    requirements: [{ label: 'Strength 9', isMet: false }],
  },
  {
    id: 'slot-5',
    item: {
      name: 'Round bronze shield',
      icon: `${ICONS}/armor/shield-round-bronze.png`,
      rarity: 'epic',
      isEquipped: true,
    },
    category: 'Secondary equipment',
    description: 'Dented, but not by you.',
  },
  {
    id: 'slot-6',
    item: { name: 'Amphora', icon: `${ICONS}/items/item-amphora.png`, quantity: 3 },
    category: 'Consumable',
    description: 'Best not to ask what is inside.',
  },
  {
    id: 'slot-7',
    item: { name: 'Wood', quantity: 10 },
    category: 'Resource',
    description: 'For buildings, tools and bows.',
  },
  ...Array.from({ length: 7 }, (_, index) => ({ id: `slot-${index + 8}`, item: null })),
];

export const CHOICES: readonly ChoiceView[] = [
  {
    id: 'riddle',
    title: 'Answer the riddle',
    description: 'She has heard every answer but one.',
    check: {
      skill: 'Philosophy (Wisdom)',
      difficulty: 14,
      probability: { meaning: 'Success or better', value: '65%' },
    },
    risks: ['A wrong answer may offend her'],
  },
  {
    id: 'offering',
    title: 'Leave an offering',
    description: 'Something shiny might do.',
    costs: ['2 metal'],
    unavailable: 'Kallias carries no metal',
  },
  { id: 'leave', title: 'Walk away', description: 'The road goes on without her.' },
];

export const ROLL: RollView = {
  die: 'D20',
  natural: 12,
  modifiers: [
    { label: 'Wisdom', value: 2 },
    { label: 'Philosophy', value: 3 },
    { label: 'Tired', value: -1 },
  ],
  total: 16,
  target: { label: 'Difficulty', value: 14 },
};

export const QUESTS: readonly QuestView[] = [
  {
    title: 'The silent harbor',
    kind: 'main',
    status: 'active',
    summary: 'No ship has left the island for a month. Find out why.',
    objectives: [
      { label: 'Speak with the harbor master', isDone: true },
      { label: 'Gather timber for the port', isDone: false, progress: '6/20' },
    ],
  },
  {
    title: 'A goat of principle',
    kind: 'side',
    status: 'expired',
    summary: 'It refuses to leave the temple steps.',
    objectives: [{ label: 'Change its mind', isDone: false }],
    deadline: 'The limit of 3 rounds has passed',
  },
];

const cost = (name: string, available: number, required: number, isMet: boolean): CostView => ({
  id: name,
  name,
  available,
  required,
  isMet,
});

export const BUILDINGS: readonly BuildingView[] = [
  {
    id: 'port',
    name: 'Port',
    status: 'Not built',
    description: 'Opens expeditions by sea.',
    costs: [cost('Wood', 24, 20, true), cost('Stone', 12, 8, true)],
    check: 'Engineering, difficulty 14',
  },
  {
    id: 'forge',
    name: 'Forge',
    status: 'Not built',
    description: 'Makes and improves equipment.',
    costs: [cost('Stone', 12, 16, false), cost('Metal', 2, 10, false)],
    unavailable: 'Not enough stone and metal in storage',
  },
];

export const RECIPES: readonly RecipeView[] = [
  {
    id: 'bandage',
    name: 'Bandage',
    description: 'Stops the worst of it.',
    costs: [cost('Textiles', 5, 2, true), cost('Herbs', 3, 1, true)],
    check: 'Medicine, difficulty 10',
  },
];

export const DEITIES: readonly DeityView[] = [
  {
    name: 'Ares',
    domain: 'War, strength',
    relation: 'Patron of Kallias',
    favor: {
      current: 55,
      maximum: 100,
      thresholds: [
        { value: 25, benefit: 'First benefit', isReached: true },
        { value: 50, benefit: 'Second benefit', isReached: true },
        { value: 75, benefit: 'Third benefit', isReached: false },
        { value: 100, benefit: 'Fourth benefit', isReached: false },
      ],
    },
  },
  {
    name: 'Hephaestus',
    domain: 'Forge, creation',
    relation: 'Temple of the settlement',
    blessing: 'Building and crafting cost less',
  },
];

export const PROFESSIONS = [
  'Engineer',
  'Physician',
  'Philosopher',
  'Soldier',
  'Hunter',
  'Priest',
  'Merchant',
  'Navigator',
] as const;

/** Section 04 of the Game Design Document, written down: the rules will supply these numbers. */
export const APPROVALS_REQUIRED = {
  construction: { 1: 1, 2: 2, 3: 2, 4: 3 },
  demolition: { 1: 1, 2: 2, 3: 3, 4: 4 },
} as const;
