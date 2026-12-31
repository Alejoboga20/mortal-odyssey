# Crafting and construction

Turns finite resources into items, buildings of the settlement and structures in the field. Pure functions in
`packages/game-core/src/construction`, following sections 03, 10 and 11 of the
[Game Design Document](game-design/GAME_DESIGN_DOCUMENT.md). Reference content is in
`packages/game-content/src/construction`.

It is not a city builder: there are no workers, no production, no free placement and no upkeep. Nothing advances unless
a character works on it in their own turn. Blessings, wrath, effects and quests belong to
[other systems](planning/GAMEPLAY_WAVE_2_CONTRACTS.md).

```ts
import {
  createConstructionCatalog,
  createConstructionState,
  executeConstructionCommand,
  type ConstructionContext,
  type ConstructionRules,
} from '@mortal-odyssey/game-core';
import { CONSTRUCTION_DEFINITIONS } from '@mortal-odyssey/game-content';

const rules: ConstructionRules = {
  session: sessionRules, // Its item catalog contains ITEMS.
  catalog: createConstructionCatalog(
    { ...CONSTRUCTION_DEFINITIONS, sites: [{ id: 'hill', categories: ['temple'] }] },
    sessionRules,
  ),
  fieldReach: 1,
  costRounding: 'up',
  cancelReturnPercent: 50,
};
const context: ConstructionContext = {
  facilities: [],
  costMultipliers: [{ id: 'divine:hephaestus', target: 'materials', percent: 80 }],
  storageSpendingApproved: true,
  approvedDemolitionId: null,
};

const result = executeConstructionCommand(
  createConstructionState(session.seed),
  session,
  {
    type: 'start-building',
    characterId: 'a',
    definitionId: 'temple-of-zeus',
    place: { kind: 'settlement', siteId: 'hill' },
    source: 'storage',
  },
  { playerId: 'ana', expectedRevision: session.revision },
  rules,
  context,
);
// Refused: { ok: false, reason }. Otherwise: { ok: true, session, state, events, requests }.
```

## Public API

| Function                                                            | Result                                                            |
| ------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `createConstructionCatalog(definitions, sessionRules)`              | Checked definitions. Throws for mistakes in the content           |
| `createConstructionState(seed)`                                     | Nothing built yet                                                 |
| `executeConstructionCommand(state, session, command, authority, …)` | `ConstructionTransition`. The only function that changes anything |
| `previewConstruction(session, characterId, plan, rules, context)`   | What a recipe or level costs this character, and its chances      |
| `inspectBuilding(state, buildingId, catalog)`                       | Level, functions, asset, next level and upgrade of a building     |
| `constructionFacilities(state, session, characterId, …)`            | What a character can use where they are                           |
| `allowConstructionReattempt(state, block)`                          | Lets something that was ruled out be tried again                  |
| `serializeConstructionState`, `deserializeConstructionState`        | Saving and restoring                                              |

Commands: `start-crafting`, `start-building`, `start-upgrade`, `work-on-project`, `cancel-project`, `demolish-building`.

## One lifecycle for everything

Recipes and levels of buildings are both a `ConstructionPlan`: cost, work, check, outcomes and facilities. Each start creates
a project.

```mermaid
flowchart LR
  start[start: pay, first session] --> work{more sessions<br/>needed?}
  work -->|yes: work-on-project| work
  work -->|no| check[check]
  check -->|complete| done[items, or building-completed]
  check -->|continue: n sessions| work
  check -->|end| over[place is free again]
  work -->|cancel-project| over
```

With `sessions: 1` a single command does everything, which is ordinary crafting.

**Order within a command:** player, revision, control and turn; then the place, facilities and the limit per round; then
action points and cost; then the session of work; then, in the last session, the check and its consequences.

**Time** is `work: { sessions, actionPoints, sessionsPerRound }`. Three sessions with one per round last at least three
rounds of the world clock. Rounds without work do not count.

**Nothing is refused after a roll.** Before the check, the consequences of every outcome that the die can still give are
tried. If one cannot be carried out, for example because its additional cost cannot be paid, the command is refused and
no generator advances.

## Outcomes

A plan has exactly one `ConstructionOutcome` for each outcome that its policy supports:

| Field              | Meaning                                                                                  |
| ------------------ | ---------------------------------------------------------------------------------------- |
| `result`           | `complete`; `continue` with more sessions and another check; or `end`                    |
| `result.reattempt` | Of `end`: whether the same recipe, or the same level at this place, can be started again |
| `additionalCost`   | Paid because of this outcome, after multipliers                                          |
| `returnedPercent`  | Of the materials that were paid, rounded down. Drachmas do not return                    |
| `effects`          | `apply-effect` requests for the character who made the check, such as an injury          |
| `recoveryIds`      | Ways out, reported in the event. This system attaches no meaning to them                 |
| `outputs`          | Of recipes, exactly when the result is `complete`                                        |

The catalog enforces what the GDD confirms: successes achieve the goal, failures do not, and a partial success can be
either.

### Quality

An output can name a `qualityId`. It is kept in the item as `properties.quality`, and equipment can get `modifiers` of its
own. Without one the item is ordinary. Stacks of different quality do not merge, and a recipe only takes stacks without
properties, so items with a quality cannot be materials.

### Recovery from failures

`construction-resolved` tells encounters and campaigns what they need: `task`, `outcome`, `result`, `essential` and
`recoveryIds`. Plans marked `essential` are rejected by the catalog when an outcome ends the attempt without naming a
way to recover. The system cannot know whether that way exists. Whoever offers it can hand out materials with `deliverReward`,
or call `allowConstructionReattempt`. There is no general refund.

A project can also get stuck without a roll, when nobody has the `additionalCost` of a possible outcome. Avoid
additional costs in essential plans, or offer the material elsewhere.

## Paying

- Everything is paid with `payItemCost`, at the start. The command says whether materials come from the `inventory` or the
  `storage`. Drachmas are always the character's.
- The storage needs the character at the settlement, and `context.storageSpendingApproved`. See [collective approval](#collective-approval).
- Structures in the field never take from the storage: their materials have to be carried.
- Returned materials and products go to the character with `deliverReward`. What does not fit waits in the cache
  `reward:construction:<projectId>`.

### Multipliers

`context.costMultipliers` is a list of `{ id, target, percent }` for `materials` or `drachmas`. They are multiplied with
each other and with the `materialPercent` of the character's profession, and each amount is rounded once, by
`rules.costRounding`. A coordinator that wants a multiplier for crafting only leaves it out for other commands.

Professions improve the cost through `affinities`, and the check through their skills, which `resolveCheck` already counts.
No recipe can require a profession.

## Buildings

A `BuildingDefinition` has a category, a placement, levels, and `demolition`, which is null when it is not possible. A level has
`capabilities`: everything that it provides, as identifiers that others may read. `assetId` is only a picture, and may be
missing.

- **Sites** come from the scenario, as part of the definitions of the catalog. A site can accept some categories only.
- A place is taken from the start of a project until it ends or the building is demolished.
- **Facilities** are capabilities of buildings in reach, plus `context.facilities`. Settlement buildings are in reach at the
  settlement; structures in the field within `rules.fieldReach`. They are needed in every session.
- **Upgrades** go one level at a time. Until one is completed, the building keeps its level and functions. A failed
  upgrade does not damage it.
- **Demolition** needs `context.approvedDemolitionId` to name this building, for every building, and no upgrade in
  progress. It returns no materials.
- **One temple:** the category `temple` belongs to the settlement, and a second one is refused with `temple-exists`, also
  while the first is being built. An approved demolition comes first. The god follows from `definitionId`.

Identifiers come from a counter in the state (`project-3`, `building-3`) and are never used again.

### Collective approval

Section 04 of the Game Design Document decides who approves. This system knows no people. **The
[campaign coordinator](CAMPAIGN_COORDINATOR.md#collective-approval) enforces it,** and only then sets the fields of this system:

| Decision of the GDD                                             | This system                                    | The coordinator                              |
| --------------------------------------------------------------- | ---------------------------------------------- | -------------------------------------------- |
| A new settlement building needs a strict majority of the humans | Asks for a flag only when the storage pays     | Asks for an approved proposal, whatever pays |
| Demolishing the temple needs all humans                         | `approvedDemolitionId` names the building      | Fills it only after everyone has approved    |
| Crafting from the storage needs no vote                         | `storageSpendingApproved` is one flag for both | Tells crafting and construction apart        |
| An approval belongs to one proposal, and is validated again     | Knows no proposals                             | Compares the exact command, cost and players |

Open in the GDD: upgrades, field structures, demolition of other buildings, and votes of players who disconnect or abstain.

## Structures in the field

They need a known tile in reach, an accepted terrain, and not the tile of the settlement. A level can have a `traversal`
effect: `open`, `block` or `cost`.

| When                               | Request                                                                |
| ---------------------------------- | ---------------------------------------------------------------------- |
| Completed                          | `change-traversal`, `changeId: construction:<buildingId>:<level>`      |
| Upgraded from a level that had one | `end-traversal-changes` first, then the change of the new level if any |
| Demolished                         | `end-traversal-changes`                                                |

The cause is always `{ system: 'construction', id: buildingId }`, and the change is permanent. The board is never written
here. The session combines changes, so a storm can block a bridge and end without this system knowing.

## Events

`building-completed` (also for upgrades, with the higher level) and `building-demolished` are the contracts for others. Each is
published by the command that causes it, and never when restoring. The system's own events are `construction-started`,
`construction-advanced`, `construction-resolved` and `construction-canceled`. Events of the session are included, in order.

## Saving

The state holds buildings, projects with their progress and what was paid, attempts that were ruled out, the counter and
the generator. It has a version. `deserializeConstructionState(data, session, rules)` checks it against the content and the
session that was saved with it: places, levels, one temple, crafters, identifiers. It pays, rolls and publishes nothing.

Checks use the generator of the session. The system's own (`['construction']`) is saved, but nothing uses it yet.

## Reference content

`CONSTRUCTION_DEFINITIONS` has two recipes and eight buildings: forge, clinic, harbor, defensive wall with three levels,
temples of Zeus and Ares, bridge and camp. `ITEMS` has the two items that the recipes make. They show the system. They are
not a catalog, and **every number is provisional**. The costs of the bronze sword are the example of the GDD: 5 wood and 3
metal, 4 and 3 for a soldier, 3 and 2 for an engineer.

## Open decisions

| Decision                                                 | Here                                                         |
| -------------------------------------------------------- | ------------------------------------------------------------ |
| Costs, difficulties, losses, quality, levels, work       | Content. Provisional                                         |
| Who approves upgrades and field structures               | Nobody is asked, except for spending from the storage        |
| Who approves the demolition of buildings but the temple  | `approvedDemolitionId`, no default. Needed for all buildings |
| How multipliers combine                                  | They multiply. Provisional                                   |
| Rounding of costs                                        | `costRounding`, no default                                   |
| What a cancellation returns                              | `cancelReturnPercent`, no default                            |
| From how far a structure can be built or used            | `fieldReach`, no default                                     |
| Whether an additional cost must be affordable in advance | Yes, so that a roll is never refused                         |
| Who may cancel a project                                 | Any character at the place. Crafting: only who began it      |
| Whether a building works during its upgrade              | Yes                                                          |
| Materials from a demolition                              | None                                                         |

## For the coordinator

The [campaign coordinator](CAMPAIGN_COORDINATOR.md) does all of this.

1. Keep `ConstructionState` beside the session, and save both together.
2. Fill the context for each command: other facilities, multipliers of the divine system, and both approvals, as
   [collective approval](#collective-approval) describes.
3. Carry out the requests in order, or discard the whole command.
4. Pass `building-completed` and `building-demolished` on to the divine system and to quests, and `construction-resolved` to
   whoever offers recovery.
5. Refuse commands of characters who cannot act: this system does not know conditions.

## Known limitations

- Materials must be stackable. A recipe cannot consume one particular item, such as a relic.
- Returned materials that came from the storage go to the character, because the session has no step for other systems to
  put items into the storage.
- Demolishing a bridge does not consider who stands on it or on the other bank.
- A scenario cannot begin with buildings yet.
- Commands work only while exploring, because `payForAction` does.
- There is no interface. The [Gameplay Sandbox](GAMEPLAY_SANDBOX_II.md) shows it for diagnosis.
