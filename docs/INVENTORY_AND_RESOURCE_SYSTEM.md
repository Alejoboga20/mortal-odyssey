# Inventory and resources

What characters carry, wear and own, and what the party stores at its base. Pure functions over immutable,
JSON-compatible data in `packages/game-core/src/inventory`, following section 10 of the
[Game Design Document](game-design/GAME_DESIGN_DOCUMENT.md#10--resources-economy-and-inventory).

It does not decide where items come from, what they do when used, or when they are spent. There are no
loot tables, recipes, prices, attacks, consumable effects, weight, durability, hunger or saves here.

```ts
import {
  acquireItems,
  createCharacterInventory,
  createDiagnosticCatalog,
  PROVISIONAL_INVENTORY_CAPACITY,
} from '@mortal-odyssey/game-core';

const rules = { catalog: createDiagnosticCatalog(), capacity: PROVISIONAL_INVENTORY_CAPACITY };
const hero = createCharacterInventory('hero');
const loot = [{ kind: 'stack', itemId: 'wood', quantity: 25 }] as const;

const { inventory, accepted, remaining, reasons } = acquireItems(hero, loot, rules, 'partial');
// inventory.slots: 10 wood, 10 wood. accepted: 20 wood. remaining: 5 wood.
// reasons: [{ reason: 'carry-limit', itemId: 'wood', quantity: 5 }]
```

## Conventions

- **State never changes in place.** Operations return a new state. A refused operation returns none.
- **Refusals are values.** What a player can cause returns `{ ok: false, failures }`, with a `reason` and,
  where it applies, the item and how many units are missing or do not fit.
- **Malformed input throws `RangeError`:** quantities that are not positive integers, unknown items,
  repeated instance identifiers, incomplete configuration.
- **Partial results are opt-in.** The caller passes `'all-or-nothing'` or `'partial'` every time.
- **Nothing is random or generated.** Callers supply the identifiers of characters and instances.

## Items

`createItemCatalog(definitions, equipmentSlots)` checks the definitions and returns the catalog that
operations need. States only hold identifiers. Definitions are discriminated by `category`:

| Category                                        | Stacks                      | Own fields                                                       |
| ----------------------------------------------- | --------------------------- | ---------------------------------------------------------------- |
| `basic-resource`                                | Yes                         | Exactly `wood`, `stone`, `metal`, `herbs` and `textiles`         |
| `special-material`                              | Yes                         | Needs a carrying limit in the capacity                           |
| `consumable`                                    | Yes                         |                                                                  |
| `quest`                                         | Unless `stackLimit` is null |                                                                  |
| `weapon`, `armor`, `accessory`, `relic`, `tool` | Never                       | `equipmentSlots`, `requirements`, `modifiers`, `capacityChanges` |

An entry in a slot or in the storage is one of:

- **A stack:** `{ kind: 'stack', itemId, quantity, properties? }`. Units with different `properties` do not
  merge. Materials cannot have properties, so a recipe never has to choose between kinds of wood.
- **An instance:** `{ kind: 'instance', itemId, instanceId, properties?, modifiers? }`. The identifier must
  be unique in the campaign. Operations check it within the holders they receive;
  `assertUniqueOwnership(holders)` checks a whole party and its storage.

## Character inventory

`{ characterId, slots, equipment, drachmas }`. The capacity is not part of it, so `slots` only reaches the
last occupied slot. `inspectInventory(inventory, rules)` returns the used, free and excess slots, and the
carried, free and excess units of every limited resource.

| Function                                        | Effect                                                                 |
| ----------------------------------------------- | ---------------------------------------------------------------------- |
| `acquireItems(inventory, items, rules, policy)` | Adds items. The only way to increase what a character carries          |
| `removeItems(inventory, items)`                 | Removes all or none: consume, use or discard. Returns what was removed |
| `splitStack`, `mergeStacks`, `moveSlot`         | Rearrange slots. `moveSlot` exchanges occupied slots; it never merges  |
| `countItem`, `missingItems`                     | Check quantities, in an inventory or a storage                         |

**Placement** is predictable. Items are handled in the given order; a stack fills compatible stacks in slot
order and then uses the first empty slots. Removal takes from the last stacks first, so earlier ones stay
full. Other slots never shift.

## Carrying capacity

Three independent limits apply: slots, units per stack, and units per resource across all stacks.

`InventoryCapacity` is `{ maximumSlots, resourceLimits }`. Limits are by item identifier. Every basic
resource must have one, and so must a special material before anyone can acquire it: a missing limit throws
instead of meaning "unlimited". Other items only have a limit if one is listed.

`modifyCapacity(capacity, modifiers)` applies bonuses and penalties, each with a `sourceId`.
**Provisional policy:** amounts add up in any order and limits do not go below 0. A source that changes the
same limit twice throws, which catches bonuses applied twice.

**Equipment:** `capacityChanges` of equipped items are added by every operation. The capacity in `rules`
must **not** include them. Carrying a backpack without equipping it changes nothing. Because the two steps
are separate, external modifiers stop at 0 before equipment is added.

### When the capacity shrinks

- **Changing equipment** is refused if the character would go over a limit, or further over it. The player
  must first make room.
- **Anything else**, such as an expired effect, cannot be refused here. The inventory stays intact and valid
  with an excess, reported by `inspectInventory`. Additions that need the exceeded limit are refused; removing,
  giving, depositing and rearranging still work.

What the game should do about an excess is undecided. Nothing is destroyed and movement is not affected.

## Equipment

`equipItem(inventory, { instanceId, equipmentSlot, wearer }, rules)` and
`unequipItem(inventory, equipmentSlot, rules)`. Equipped items leave the slots and use no space. A replaced
item takes the slot of the new one, so replacing works with a full inventory.

`wearer` holds the resolved attributes and skills that `requirements` are compared with. They are checked
when equipping only. There is no requirement for a profession, because professions do not restrict ordinary
weapons. Equipped items must be unequipped before giving or storing them.

`equipmentModifiers(inventory, catalog)` lists the stat modifiers of the definition and of the instance,
each with its source. They are not added up or applied, and capacity changes are left out because they are
already applied here.

## Drachmas

A balance per character, in whole Drachmas, never negative and without a maximum other than exact integers.
They are not items and use no slots. `canAfford`, `addDrachmas`, `spendDrachmas`, `transferDrachmas`. There
is no party wallet.

## Settlement storage

One entry per kind of item, without slot, stack or carrying limits: the design sets no capacity. There are
two layers:

- `addToStorage` and `removeFromStorage` are the container. They know nothing about access.
- `depositItems`, `depositAll`, `withdrawItems` and `consumeFromStorage` are for gameplay and require a
  `StorageAccess`.

Deposits accept materials only, because that is what the design confirms; `categories` widens it.
`depositAll` moves every basic resource, and nothing else unless told to with `categories` or `except`.

## Transfers and authorization

`transferItems` and `transferDrachmas` need an `ExchangeAuthorization`. This module has no positions: the
caller decides `granted`, and the identifiers prevent using it for someone else.

| Authorization           | Contents                    | `granted` means                             |
| ----------------------- | --------------------------- | ------------------------------------------- |
| `StorageAccess`         | `{ characterId, granted }`  | The character is at the base and may use it |
| `ExchangeAuthorization` | `{ characterIds, granted }` | Both characters are on the same hexagon     |

What a target does not accept never leaves the source. Results list `moved`, `remaining` and `reasons`. A
partial transfer that could move nothing is a refusal.

## Reward overflow

`accepted` and `remaining` always add up to the items offered. **The caller must keep `remaining`**: this
module does not store it, destroy it or send it to the base. Whether it waits at the discovery, in a pending
reward or elsewhere belongs to the encounter and quest systems. To collect it later, offer it again.

## Transactions over several resources

```ts
const cost = [
  { kind: 'stack', itemId: 'wood', quantity: 6 },
  { kind: 'stack', itemId: 'metal', quantity: 2 },
] as const;

missingItems(inventory, cost); // [] when everything is there. Also accepts a storage
removeItems(inventory, cost); // all or none, from a character: field construction
consumeFromStorage({ characterId, storage, items: cost, access }); // all or none, at the base
```

Repeated requirements add up. When to consume, and how much after a failed roll, is up to the caller.

## Data and validation

`serializeCharacterInventory` and `serializeSettlementStorage` add a version. Their `deserialize`
counterparts take parsed JSON and a catalog, check everything and throw `RangeError` on invalid data. An
inventory over its carrying capacity is accepted; a stack over its stack limit is not.

## Integration

| System               | Provides                                                        | Receives                       |
| -------------------- | --------------------------------------------------------------- | ------------------------------ |
| Characters           | `InventoryCapacity` without equipment, `EquipmentWearer`        | `equipmentModifiers`           |
| Board or coordinator | `StorageAccess`, `ExchangeAuthorization`                        | New states                     |
| Turns                | Whether an inventory action is allowed. Not checked here        |                                |
| Encounters, quests   | Items with instance identifiers                                 | `remaining` items to keep      |
| Crafting, building   | Costs, and when to consume them                                 | `missingItems`, consumed items |
| Network              | Validated payloads. No contracts exist yet for these operations | Failures as data               |

## Provisional values

In `provisional.ts`, from the design document, and only used if a caller passes them: 16 slots; the equipment
slots `weapon`, `secondary`, `armor` and `accessory`; and these limits.

| Resource | Stack | Character |
| -------- | ----: | --------: |
| Wood     |    10 |        20 |
| Stone    |     8 |        16 |
| Metal    |     5 |        10 |
| Herbs    |    10 |        20 |
| Textiles |    10 |        20 |

`createDiagnosticCatalog()` adds one arbitrary item of several categories for tests. It is not game content.
These definitions live in `game-core` for now; real content belongs in `game-content`, which does not depend
on `game-core` yet.

## Limitations and open decisions

- Lowering a stack limit in a new version makes saved stacks above it invalid. There are no migrations.
- One item uses one equipment slot. There are no two-handed weapons.
- Requirements are not checked again if the wearer changes later.
- Open in the design: final numbers, storage capacity and whether it takes equipment and consumables, limits on
  withdrawals, how long overflow is kept, exceptions for quest items (which can be given and
  removed like any other here), and what happens with an excess. Ordinary crafting may spend shared
  resources without a vote, and new settlement buildings need one: section 04 of the design document.
