# Turn and action system

Whose turn it is, which points they have, when a round is complete and how logical time passes. It lives in
`packages/game-core/src/turns`, is plain TypeScript without dependencies, and gives the same results in the
browser and on the server.

It does not know what an action does, where anyone stands, who controls a character or who takes part in a
combat. Those are inputs or belong to other systems. Nothing in the application uses it yet: the
[Board Sandbox](INTERACTIVE_BOARD_SANDBOX.md) keeps its own diagnostic budgets, which are not game rules.

Import everything from `@mortal-odyssey/game-core`. The files inside `turns/` are internal. The rules come from
sections 04, 06 and 12 of the [game design document](game-design/GAME_DESIGN_DOCUMENT.md) (GDD).

## Model

```text
state + command + explicit inputs  →  { ok: true, state, events }  or  { ok: false, reason }
```

| State                  | Contents                                                                     |
| ---------------------- | ---------------------------------------------------------------------------- |
| `ExplorationTurns`     | Four characters in turn order, round, phase, world clock                     |
| `CombatTurns`          | Any participants in initiative order, round, phase, combat clock, initiative |
| `SuspendedExploration` | An `ExplorationTurns` on hold and the reason. No turn operation accepts it   |

States are immutable, plain and JSON-compatible. Both kinds of turns share the same phases:

```text
between-rounds ──beginRound──▶ awaiting-turn ──start…Turn──▶ turn-active ──endTurn──┐
      ▲                             ▲                                               │
      │                             └────────── next eligible participant ──────────┤
      └──────────────── nobody left: the round is complete, the clock advances ─────┘
```

- **between-rounds:** before the first round and after each one. Coordinators can apply what depends on time
  here, before calling `beginRound`.
- **awaiting-turn:** `currentParticipant(state)` is known, but has no budgets yet.
- **turn-active:** the only phase with budgets: `activeTurn(state)?.budgets`.

**Failures and exceptions.** A command that does not fit the state is a normal result with a `reason`. Invalid
data, such as a cost of -1 or `NaN`, throws `RangeError`. In both cases the state is unchanged and no random
number has been drawn.

| `reason`                                    | Meaning                                                  |
| ------------------------------------------- | -------------------------------------------------------- |
| `round-in-progress`, `no-round-in-progress` | The command belongs to another phase                     |
| `turn-not-started`, `turn-already-started`  | The same, for the turn                                   |
| `not-current-participant`                   | It is someone else's turn                                |
| `participant-not-eligible`                  | The active participant can no longer spend               |
| `no-eligible-participants`                  | A round cannot begin                                     |
| `unknown-participant`                       | An eligibility change for someone who does not take part |
| `insufficient-points`                       | With `missing`, the points of each kind that are lacking |

## Exploration turns

```ts
import {
  activeTurn,
  beginRound,
  createExplorationTurns,
  createRandomStream,
  endTurn,
  PROVISIONAL_EXPLORATION_TURN_CONFIG,
  spendPoints,
  startExplorationTurn,
} from '@mortal-odyssey/game-core';

const random = createRandomStream(campaignSeed, ['exploration', 'movement']);
let turns = createExplorationTurns([
  { participantId: 'character-1', eligible: true },
  { participantId: 'character-2', eligible: true },
  { participantId: 'character-3', eligible: true },
  { participantId: 'character-4', eligible: true },
]);

const round = beginRound(turns); // awaiting character-1
if (round.ok) turns = round.state;

const started = startExplorationTurn(
  turns,
  {
    participantId: 'character-1',
    config: PROVISIONAL_EXPLORATION_TURN_CONFIG,
    movement: { modifiers: [{ source: 'sandals', amount: 1 }] },
  },
  random,
);
if (started.ok) turns = started.state;
activeTurn(turns)?.budgets; // { movement: { capacity, remaining }, action: { capacity: 2, remaining: 2 } }

const spent = spendPoints(turns, 'character-1', { movement: 2, action: 1 });
if (spent.ok) turns = spent.state;

const ended = endTurn(turns, 'character-1'); // awaiting character-2
if (ended.ok) turns = ended.state;
```

- There are always exactly four characters. The number of people who play is not an input, so it cannot change
  the turns. Check that a person controls the character before issuing a command.
- **Order:** the given order, which is the provisional policy "initial party order". The GDD leaves it open. Another
  policy calculates an order and applies it with `reorderExploration` between rounds.
- `endTurn` is explicit. Running out of points does not end a turn.

### Eligibility

`setEligibility(state, changes)` records who can take turns. Why is decided elsewhere. Pass changes that happen
together in one call.

- Nobody loses their place in the order. Whoever is not eligible is skipped.
- Someone who becomes eligible acts in this round only if their place has not been passed.
- If the awaited participant becomes ineligible, the turn passes on, which can complete the round.
- If the active participant does, the turn stays open and cannot spend. The coordinator calls `endTurn`.

A round cannot begin without anyone eligible, so its clock stops too. For something temporary that must run out by
itself, such as being stunned, keep the participant eligible and start the turn with restrictions of 0.

## Points

Movement points and action points are separate and never pay for each other. All amounts are integers from 0 to
`MAX_TURN_POINTS`, a technical limit. **Fractions are not supported** and throw.

### Allocation

Starting a turn allocates both budgets, each from its own policy, which is plain data:

| Policy              | Used for                            | Base                                                         |
| ------------------- | ----------------------------------- | ------------------------------------------------------------ |
| `RolledPointPolicy` | Exploration movement                | `rollDice` of the [dice engine](RANDOMNESS_AND_DICE.md#dice) |
| `FixedPointPolicy`  | Exploration actions, both in combat | `points`                                                     |

```text
base + modifiers  →  limits of the policy  →  restrictions  →  at least 0
```

- **Modifiers** and **restrictions** are already resolved: `{ source, amount }` and `{ source, maximum }`. The
  engine attaches no meaning to `source`. Restrictions win over every minimum.
- **Limits** are optional. There is no guaranteed minimum movement by default. Zero is the floor only because a
  budget cannot be negative.
- The `PointAllocation` keeps the individual dice, the modifiers, the limits and the policy's `id`, in the state and
  in `turn-started`.
- The movement of a turn is rolled once. Starting it again gives `turn-already-started` and draws nothing.

### Spending

`spendPoints(state, participantId, { movement?, action? })` pays the whole cost or nothing. Each kind of point that
was spent gives an event.

`changeBudgets(state, participantId, { reason, cost?, restore?, grant? })` is the only way to add points or
exchange them. It pays `cost`, gives back up to the capacity with `restore`, and adds points and capacity until
the turn ends with `grant`. The engine cannot judge whether a rule allows the change: the caller authorizes it,
and `reason` records why. An example of the mechanism, with the GDD's provisional costs:

```ts
changeBudgets(turns, id, { reason: 'sprint', cost: { action: 1 }, grant: { movement: 2 } });
```

`createTurnBudgets`, `canAffordPoints`, `payPoints`, `restorePoints` and `grantPoints` do the same arithmetic on
budgets outside a turn, for previews.

### Actions that change more than points

The module is atomic only about its own state. A future command that also changes a position or an inventory has
to combine the results itself:

1. Calculate every new state, `spendPoints` included, without storing any.
2. If one of them fails, discard all of them.
3. Otherwise store them together, with the state of the random generator.

Generators are mutable. Resolve the points before drawing for the action, or work on `random.clone()`, so that a
rejected command does not consume randomness.

## Movement on the board

The [board engine](HEX_BOARD_ENGINE.md) finds routes. This module only knows their cost.

```ts
const remaining = activeTurn(turns)?.budgets.movement.remaining ?? 0;
const reachable = findReachableTiles(knownBoard, position, remaining);

const route = findPath(knownBoard, position, target);
const paid = route.found && spendPoints(turns, id, { movement: route.cost });
if (paid && paid.ok) {
  // Store paid.state and the new position together.
}
```

Positions, occupancy and discoveries on the way belong to the future movement coordinator. Traversal policies used
with this module must return integer costs.

## Combat turns

```ts
const { state: combat, events } = createCombatTurns(
  [
    {
      participantId: 'character-1',
      eligible: true,
      initiativeModifiers: [{ source: 'dexterity', amount: 2 }],
    },
    { participantId: 'minotaur', eligible: true },
  ],
  PROVISIONAL_INITIATIVE_POLICY,
  random,
);
combat.initiative.entries; // [{ participantId, roll, modifiers, total }, ...] in turn order
```

Then `beginRound`, `startCombatTurn(combat, { participantId, config })`, `spendPoints` and `endTurn`, as in
exploration. `startCombatTurn` takes no random source: both budgets are fixed.

- **Participants** are any explicit collection of at least one: characters, enemies, allies. The engine does not
  decide who may join, and does not tell them apart.
- **Initiative** is rolled once per participant, in the given order, including those who are not eligible. The
  total is the roll plus the modifiers, and the highest acts first. The order never changes during the combat.
- **Ties** keep the order in which the participants were given. This is provisional and deterministic: the GDD
  leaves ties open. The caller's order must therefore be deterministic too.
- **Defeated participants** become ineligible. The module has no end of combat: drop the state when it is over.

## Time

| Clock    | In                       | Advances                                                                 |
| -------- | ------------------------ | ------------------------------------------------------------------------ |
| `world`  | `ExplorationTurns.clock` | By 1 with every completed exploration round, or with `advanceWorldClock` |
| `combat` | `CombatTurns.clock`      | By 1 with every completed combat round. Starts at 0 in each combat       |

Clocks count completed rounds. Real time does not exist here, so nothing passes while the game is closed or idle.
A combat never advances the world clock. A coordinator that wants it to cost time says how much:

```ts
advanceWorldClock(exploration, rounds, 'combat');
```

`startDuration(clock, rounds)` and `remainingRounds(duration, clock)` measure deadlines and effects. A duration
belongs to one kind of clock, and using the other is a type error and throws. It ends when that many more rounds
have been completed. A combat duration is meaningless in another combat. Nothing is scheduled or triggered.

## Suspending exploration

```ts
const { state: suspended } = suspendExploration(turns, 'combat'); // in any phase
// ... another context runs ...
const { state: resumed } = resumeExploration(suspended);
```

The active character, budgets, rolls, round, order and clock stay exactly as they were. States are immutable, so
an old reference still works: whoever keeps the state must replace it with the suspended one.

## Events

Successful transitions return events in the order in which things happened. They are plain data without identifiers
or timestamps. There is no event bus: the caller passes them on.

| Type                                           | Contents besides `context`, `round` and `participantId` |
| ---------------------------------------------- | ------------------------------------------------------- |
| `round-started`, `round-completed`             | No participant                                          |
| `turn-started`                                 | The allocations `movement` and `action`                 |
| `turn-ended`                                   | The final `budgets`                                     |
| `movement-points-spent`, `action-points-spent` | `amount`, `remaining`                                   |
| `budgets-changed`                              | `reason`, `before`, `after`                             |
| `eligibility-changed`                          | `eligible`                                              |
| `turn-order-changed`                           | `order`. Exploration only, without round                |
| `initiative-resolved`                          | `initiative`. Combat only, without round                |
| `clock-advanced`                               | `clock`, `from`, `to`, `reason`, and none of the others |
| `context-suspended`, `context-resumed`         | `reason`. Exploration only, without round               |

`context` tells `exploration` and `combat` apart.

## Saving

`JSON.stringify(state)` saves any of the three states. `deserializeTurns(data)` accepts unknown data, checks that
it is consistent and throws `RangeError` otherwise. Restoring rolls nothing.

The state has a `version`, and does not contain the random generator. Save `random.serialize()` with it, in the same
snapshot. The policies are not saved either, only the results of applying them.

## Integration

| System               | Supplies                                                    | Uses                                |
| -------------------- | ----------------------------------------------------------- | ----------------------------------- |
| Characters           | Stable identifiers, resolved modifiers                      | —                                   |
| Inventory, effects   | Modifiers and restrictions, through a coordinator           | Clocks, durations, events           |
| Skill checks         | Nothing. They resolve outcomes independently                | —                                   |
| Movement coordinator | Costs from the board engine                                 | Remaining movement points           |
| Combat coordinator   | Participants, eligibility, end of combat, time that it cost | Order, budgets, rounds              |
| Quests               | —                                                           | `clock-advanced` of the world clock |

## Provisional configuration

From the GDD, for playtesting. The engine never reads these constants: callers pass a configuration.

| Constant                              | Values                                       |
| ------------------------------------- | -------------------------------------------- |
| `PROVISIONAL_EXPLORATION_TURN_CONFIG` | Movement 1D6, 2 action points                |
| `PROVISIONAL_COMBAT_TURN_CONFIG`      | 3 movement points, 2 action points           |
| `PROVISIONAL_INITIATIVE_POLICY`       | 1D20, plus the modifiers of each participant |

The GDD says "D6-based" without a number of dice, and gives two action points only as a diagnostic example. Both
are placeholders. The other provisional policies are the initial party order, ties in the given order, and the loss
of unused points.

## Open policies

Not decided here, because the GDD leaves them open:

- The exploration movement formula, any minimum, rerolls, the number of action points and the turn order.
- Whether unused points carry over. They are lost now; `turn-ended` reports them, so a coordinator could turn them
  into a modifier.
- Whether a combat ends the exploration turn, costs its points or takes world time, and what the characters who are
  not in it do meanwhile.
- How many world rounds are a day.
- Ties and changes of initiative, and participants who join late. The order is fixed now, so joining needs a new
  operation.
- When within a round or turn effects and cooldowns tick.

## Known limitations

- One exploration sequence for the whole party. Characters cannot take exploration turns while it is suspended.
- Limiting an active turn, for example by an effect that slows, has no operation besides paying a cost or removing
  eligibility.
- An eligibility change can complete a round in which nobody acted, which advances the clock.
