# Gameplay session and sandbox

How characters, turns, movement, inventories, storage and skill checks work together, and how to try it. The session is
in `packages/game-core/src/session`. The [Board Sandbox](INTERACTIVE_BOARD_SANDBOX.md) plays it at `/board-sandbox`, with
diagnostic content in `apps/web/src/diagnostics/board`.

The sandbox is a development tool. Its places, items, numbers and settings are not content or rules of the game.

![A repaired bridge, and the roll that repaired it](images/gameplay-check.png)

## Try it

1. Run `pnpm dev` and open <http://localhost:5173/board-sandbox>. Neither PostgreSQL nor the backend is needed.
2. Press "Begin round" and "Start turn". The Engineer rolls 1D6 for movement and has two action points.
3. Under "Inventory", equip the Diagnostic toolkit. The chances of the Damaged bridge get better.
4. Click the tile with the crate north-west of the start (`q -1, r -1`) and press "Confirm movement". Press "Collect what
   fits": 14 of 25 wood fit, and 11 stay there.
5. Go to the house (`q -1, r 0`) and deposit 5 wood. If the points are used up, press "End turn" and play the others
   until it is the Engineer's turn again.
6. Go to the post at `q 0, r 1` and press "Try: Damaged bridge". It costs one action point and 3 wood. Repeat until it is
   completed. The roll is explained below the places.
7. Cross the river and look for the crate at `q 3, r 0`. Bring its metal to the house.
8. Under "Session", press "Replay the commands and compare". The result is `identical`.

The same seed, party and commands always give the same game. "Session seed" and "Save as text" are enough to report a
problem: paste the text in another browser and press "Load the text".

## Architecture

```mermaid
flowchart LR
  input[Panels, mouse, controllers] --> store[Sandbox store]
  store -->|command, player, revision| game[diagnostic-game.ts]
  game --> session
  subgraph core[game-core]
    session[session] --> modules[characters, turns, inventory,<br/>skill checks, board, random]
    session --> integration[integration<br/>contracts]
    integration --> modules
  end
  session -->|new session + events, or refusal| store
  store --> panels[Panels]
  store --> scene[Board renderer]
```

| File in `game-core/src/session` | Responsibility                                                       |
| ------------------------------- | -------------------------------------------------------------------- |
| `types.ts`                      | State, rules, events, refusals                                       |
| `create.ts`                     | A new session, and the checks that its parts belong together         |
| `transitions.ts`                | `runCommand`, `runSteps`, `payForAction`: who may act, and atomicity |
| `commands.ts`                   | What players can do while exploring; suspending and resuming         |
| `world.ts`                      | Movement, fog, traversal changes                                     |
| `items.ts`                      | Collecting, giving, storing, equipping, paying, rewards              |
| `statistics.ts`                 | Equipment and other modifiers to the numbers of a character; health  |
| `checks.ts`                     | A character's skill check: its modifiers, and the roll               |
| `requests.ts`                   | Requests of other systems that the session carries out               |
| `serialization.ts`              | Saving and restoring                                                 |

| File in `apps/web/src/diagnostics/board` | Responsibility                                                                |
| ---------------------------------------- | ----------------------------------------------------------------------------- |
| `gameplay-fixtures.ts`                   | Diagnostic items, places, caches, starting equipment and settings             |
| `diagnostic-game.ts`                     | The session plus interactions; commands, replay and saving                    |
| `board-sandbox-store.ts`                 | The current game, the log, and presentation. Only `dispatch` changes the game |
| `turn-step.ts`                           | Which command "the next thing" is                                             |
| `panels/`, `SessionMarkers.tsx`          | The interface                                                                 |

The modules are used as they were. None of them was changed, and nothing of them was written again.

## Session state

| Field                            | Owner of its rules | Notes                                                |
| -------------------------------- | ------------------ | ---------------------------------------------------- |
| `party`                          | Characters         | The only place with health, levels and points        |
| `ownership`                      | Characters         | Human players are identifiers, not devices           |
| `turns`                          | Turns              | Round, order, budgets, world clock. Can be suspended |
| `board`, `exploration`           | Board              | One exploration state for the party                  |
| `inventories`, `storage`         | Inventory          | Items, equipment, Drachmas                           |
| `positions`, `settlement`        | Session            | Coordinates of the overworld                         |
| `caches`                         | Session            | Finite items on a tile. Gone when empty              |
| `traversalChanges`               | Session            | Temporary or permanent changes, apart from the board |
| `random.movement`, `.checks`     | Random             | Serialized generators                                |
| `scenarioId`, `seed`, `revision` | Session            | `revision` counts commands                           |

Statistics, capacity, reachable tiles, probabilities and the current board are never stored. They are calculated.

Content and configuration (`SessionRules`) are supplied with every call and never saved. `rules.modifiersOf` is where
effects and blessings will come in.

The interactions of the sandbox are not in the session. `DiagnosticGame` holds them beside it, as another system would.

## Commands

| Command                           | Needs, besides the turn and an active round                      |
| --------------------------------- | ---------------------------------------------------------------- |
| `begin-round`                     | No round in progress. Any player                                 |
| `assign-characters`               | A complete ownership. Any player, at any time                    |
| `start-turn`, `end-turn`          | The character is next, or active                                 |
| `move-character`                  | A known way that the remaining movement points can pay           |
| `collect-items`                   | The cache on the character's tile. All or a part                 |
| `give-items`, `give-drachmas`     | Both characters on one tile, and space                           |
| `deposit-items`, `withdraw-items` | The character at the settlement                                  |
| `equip-item`, `unequip-item`      | The slot, the requirements, and space                            |
| `interact` (sandbox)              | The place, its points and material, and that it is not completed |
| `debug-*` (sandbox)               | Nothing. Tools of the developer                                  |

Movement takes a destination, never a path or a cost: the session plans again. Difficulty and rewards come from content.

### Validation

Checks happen in this order: the player takes part; the revision is current; the player controls the character; it is
their turn and it has started; then the place, the points and the resources.

A **refusal** is a value with a `reason`. A **malformed command**, such as a negative quantity or an unknown item, throws
`RangeError`. Neither changes anything. The sandbox shows both.

### Atomicity and determinism

- States are immutable. A command is a chain of steps (`runSteps`), and the first refusal discards all of them.
- A roll restores the generator from the state. Its new state is part of the result, so a refused command uses no
  random numbers. Movement and checks have separate generators: one never changes the results of the other.
- There are no clocks, `Math.random` or generated identifiers.
- A command for an older revision is refused as `stale-command`.

### Modifiers

`characterModifiers` is the only place that collects external modifiers: equipped items, and `rules.modifiersOf`. A check
lists the attribute's effective modifier, the character's own skill, and each modifier of that skill by itself. A bonus
to an attribute is inside the attribute's modifier, because it changes in steps.

## Saving

`serializeSession` gives versioned JSON data. `deserializeSession` validates every part with its own module and checks that
they belong together: identifiers, positions on tiles, participants, and that no item exists twice. It rolls and resolves
nothing. Nothing is stored in a database, and reloading the page loses the game.

## Controls

| Effect                       | Keyboard           | Controller (Xbox / PlayStation) | Mouse                       |
| ---------------------------- | ------------------ | ------------------------------- | --------------------------- |
| Join                         | Enter              | A / Cross                       |                             |
| Begin the round, or the turn | Enter              | A / Cross                       | "Begin round", "Start turn" |
| Move the cursor              | Arrow keys, WASD   | Directional pad, left stick     |                             |
| Choose a tile                | Enter              | A / Cross                       | Click                       |
| Go there                     | Enter again        | A / Cross again                 | "Confirm movement"          |
| Use what is on the own tile  | Enter twice on it  | A / Cross twice on it           | "Try", "Collect"            |
| Cancel                       | Escape             | B / Circle                      | Click beside the board      |
| End the turn                 | Escape, then Enter | B / Circle, then A / Cross      | "End turn"                  |
| Look at the next character   | P                  | View / Create                   | Character buttons           |

On the own tile, an open interaction comes before a cache. Items, storage and equipment need the panels. When a turn
passes on, the controls pass to the device of the next character's player.

## Diagnostic settings

The [Game Design Document](game-design/GAME_DESIGN_DOCUMENT.md) leaves these open or provisional. The sandbox uses the
smallest setting that works. None of them is a decision.

| Topic                                  | In the sandbox                                                  | Where                    |
| -------------------------------------- | --------------------------------------------------------------- | ------------------------ |
| Movement and actions                   | 1D6 without a minimum, 2 action points. Unspent points are lost | Provisional, turn module |
| Turn order                             | The order of the party                                          | `createGameSession`      |
| Who begins a round                     | Any player                                                      | `commands.ts`            |
| Handing over characters                | Any player, at any time, for everyone                           | `commands.ts`            |
| Collecting, giving, storing, equipping | No action points, only in the own turn                          | `DIAGNOSTIC_RULES`       |
| Consent to a gift                      | Not needed                                                      | `items.ts`               |
| Sight                                  | 2 tiles, nothing blocks it, one shared state                    | `DEFAULT_SIGHT_RADIUS`   |
| Sharing tiles                          | Characters pass through each other and may share one            | `world.ts`               |
| Items that do not fit                  | A reward stays on the tile without a time limit                 | `deliverReward`          |
| Storage                                | No capacity limit, and everyone may take everything             | Inventory module         |
| Interactions                           | 1 action point. Can be repeated until they are completed        | `gameplay-fixtures.ts`   |
| Damage of interactions                 | Leaves at least 1 health                                        | `diagnostic-game.ts`     |
| Attribute points                       | Spent automatically, affinities first                           | `diagnostic-game.ts`     |
| Starting equipment and injury          | By place in the party                                           | `gameplay-fixtures.ts`   |

## Testing

| What                                                      | Where                                                      |
| --------------------------------------------------------- | ---------------------------------------------------------- |
| Commands, authority, limits, atomicity, saving            | `packages/game-core/tests/session`                         |
| Contracts and their fixtures                              | `packages/game-core/tests/integration`                     |
| The whole loop without an interface, replay, interactions | `apps/web/src/diagnostics/board/diagnostic-game.test.ts`   |
| Panels and simulated controllers                          | `apps/web/src/diagnostics/board/BoardSandboxPage.test.tsx` |
| The whole loop in Chromium                                | `e2e/tests/board/board-integration.spec.ts`                |

## Known limitations

- The panels cannot be operated with a controller, so managing items needs a mouse.
- A provisional bridge can expire while someone is on the other bank or on it. "Open this tile" helps.
- The board of a saved game is saved completely, so the text is long (13 KB for a new game).
- The log of commands is kept in memory without a limit.
- Physical controllers and real graphics hardware are unverified.

Further systems: [contracts for Gameplay Wave 2](planning/GAMEPLAY_WAVE_2_CONTRACTS.md).
