/** Which stat of the wearer an equipped item changes. This module never resolves the stat. */
export type EquipmentModifier =
  | {
      readonly kind: 'attribute' | 'skill';
      /** The attribute or skill, as the character system names it. */
      readonly id: string;
      readonly amount: number;
    }
  | { readonly kind: 'defense' | 'armor' | 'movement' | 'action'; readonly amount: number };

export type ItemProperties = Readonly<Record<string, string | number | boolean>>;

/** Interchangeable units of a stackable item. Units with different properties do not mix. */
export interface ItemStack {
  readonly kind: 'stack';
  readonly itemId: string;
  /** A positive integer. Only stacks inside an inventory slot are bound by the stack limit. */
  readonly quantity: number;
  readonly properties?: ItemProperties;
}

/** One individual item. Its definition stays in the catalog; only its own state is here. */
export interface ItemInstance {
  readonly kind: 'instance';
  readonly itemId: string;
  /** Supplied by the caller, unique in the whole campaign and never generated here. */
  readonly instanceId: string;
  readonly properties?: ItemProperties;
  /** Added to the modifiers of the definition while equipped. */
  readonly modifiers?: readonly EquipmentModifier[];
}

export type ItemEntry = ItemStack | ItemInstance;

/** Names items that a holder should already have. Any `ItemEntry` is also a selection. */
export type ItemSelection = ItemStack | Pick<ItemInstance, 'kind' | 'instanceId'>;

/** Slot contents by position. `null` is an empty slot. */
export type InventorySlots = readonly (ItemEntry | null)[];

/** Everything one character owns. Immutable, JSON-compatible data. */
export interface CharacterInventory {
  readonly characterId: string;
  /**
   * Without trailing empty slots, so the length is not the number of slots available: that comes
   * from the capacity, which is not part of this state.
   */
  readonly slots: InventorySlots;
  /** Equipped items by equipment slot. They are not in `slots` and use no space there. */
  readonly equipment: Readonly<Record<string, ItemInstance>>;
  /** A non-negative safe integer. */
  readonly drachmas: number;
}

/** The communal warehouse of the base. Immutable, JSON-compatible data. */
export interface SettlementStorage {
  /** One entry per kind of stack and one per instance, in canonical order. */
  readonly items: readonly ItemEntry[];
}

export type ItemHolder = CharacterInventory | SettlementStorage;

export type InventoryFailureReason =
  | 'slots-full'
  | 'carry-limit'
  | 'insufficient-items'
  | 'insufficient-funds'
  | 'slot-empty'
  | 'stack-full'
  | 'incompatible-stacks'
  | 'wrong-equipment-slot'
  | 'requirement-not-met'
  | 'not-storable'
  | 'unauthorized';

export interface InventoryFailure {
  readonly reason: InventoryFailureReason;
  readonly itemId?: string;
  readonly instanceId?: string;
  /** How many units, slots or Drachmas are missing or do not fit. */
  readonly quantity?: number;
}

/**
 * The result of an operation that the rules can refuse. A refusal changes nothing. Malformed input,
 * such as a negative quantity or an unknown item, throws a RangeError instead.
 */
export type InventoryResult<T> =
  | ({ readonly ok: true } & T)
  | { readonly ok: false; readonly failures: readonly InventoryFailure[] };

/** Whether an operation may handle part of what was requested. The caller always decides. */
export type QuantityPolicy = 'all-or-nothing' | 'partial';
