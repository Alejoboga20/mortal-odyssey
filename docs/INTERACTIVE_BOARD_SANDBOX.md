# Interactive Board Sandbox

A development-only page, `/board-sandbox`, where the board engine, the renderer, the input system, the display system,
the asset pipeline and the gameplay systems work together: one to four people play four characters in turns, move them,
gather and store items, make skill checks and see Blender models on the board.

This page describes the board, the players and the display. Turns, items, checks, commands and saving are in
[GAMEPLAY_SANDBOX_INTEGRATION.md](GAMEPLAY_SANDBOX_INTEGRATION.md).

It is a tool for integration, not the game. Production builds do not contain it, and nothing here is a
precedent for rules, balance, interface or art.

![Choosing a destination](images/board-integration-path.png)

## Quick start

1. Run `pnpm dev` and open <http://localhost:5173/board-sandbox>, or follow the link on the diagnostics page.
   Neither PostgreSQL nor the backend is needed.
2. Press "Begin round" and "Start turn". The first character rolls for movement.
3. Click a light tile. The path and its cost appear. Press "Confirm movement".
4. Continue with the [gameplay loop](GAMEPLAY_SANDBOX_INTEGRATION.md#try-it).

## Confirmed decisions and diagnostic assumptions

The confirmed product decisions are in the [Game Design Document](game-design/GAME_DESIGN_DOCUMENT.md). The sandbox follows these:
exactly four characters, one to four human players, one controller per character, and players apart from
characters.

### Diagnostic rules

Everything else is an assumption that only lets the systems be tried. None of it is decided for the game:

| Topic          | In the sandbox                                                                                         |
| -------------- | ------------------------------------------------------------------------------------------------------ |
| Terrain        | Costs, heights and traversal of the drawings in `fixtures.ts`                                          |
| Traversal      | The engine's default policy: `traversable` and `movementCost`. Height does not matter                  |
| Occupied tiles | Characters pass through each other and may share a tile                                                |
| Sight          | All tiles within a radius, 2 at the start. Nothing blocks it. Moving also reveals what lies on the way |
| Knowledge      | One exploration state, shared by the party                                                             |
| Active player  | Whoever owns the character that is shown. It follows the turn, and others can be looked at at any time |

Points, items and interactions have [their own list](GAMEPLAY_SANDBOX_INTEGRATION.md#diagnostic-settings).

## Architecture

The [diagram of the session](GAMEPLAY_SANDBOX_INTEGRATION.md#architecture) shows how the parts work together.

| In `apps/web/src/diagnostics/board` | Responsibility                                                                |
| ----------------------------------- | ----------------------------------------------------------------------------- |
| `fixtures.ts`                       | Boards of the engine, starting tiles, model placements                        |
| `gameplay-fixtures.ts`              | Diagnostic items, places, caches and settings                                 |
| `party.ts`                          | Relates human players to input slots. Pure                                    |
| `diagnostic-game.ts`                | The session of `game-core` with the interactions. Pure                        |
| `sandbox-dice.ts`                   | The dice tester: a generator and its history. Pure                            |
| `board-sandbox-store.ts`            | Coordinates them                                                              |
| `sandbox-board.ts`                  | What the renderer and the panels get from the store; the camera; mouse clicks |
| `board-controls.ts`                 | Semantic actions to cursor, camera, confirming and cancelling                 |
| `CharacterTokens.tsx`               | Tokens and their animation                                                    |
| `SessionMarkers.tsx`                | Placeholder shapes for the settlement, items and interactions                 |
| `SandboxModels.tsx`                 | GLB models as a decoration of the board renderer                              |
| `panels/`                           | The interface                                                                 |

### State

| Logical                                              | Presentational                                             |
| ---------------------------------------------------- | ---------------------------------------------------------- |
| The game: session, completed interactions, sight     | Character that is shown, destination, hovered tile, cursor |
| The commands that led to it                          | Events, the last refusal, the last path for the animation  |
| Seed, generator state and history of the dice tester | Visible overlays, dice chosen, model status, measurements  |

Paths, reachable tiles and costs are not stored. They are calculated from the logical state, so they cannot
be out of date.

Everything is in memory, in a store outside React. Full screen, graphics settings and other pages of the
application leave it alone. **Reloading the page resets it**, unless you saved the game as text. There is no server.

## Board and renderer

The renderer uses the types, identifiers, directions and world positions of `game-core`. It no longer has
its own. Two assumptions had to be reconciled:

- **Unknown tiles.** The engine leaves them out of `toExploredHexBoardView`, and the renderer draws them as fog.
  `projectBoard` adds them again as coordinates without any data, so terrain, height and cost do not reach
  the scene. The outline of the board is not secret here.
- **Extent.** The renderer measured the board from its tiles. Discovering a mountain would have changed that and
  reset the camera. `createBoardModel` now accepts the `bounds` of the whole board.

"Whole board, without fog (debug)" shows everything. It changes the view only: movement is still planned with
what the party knows.

### Boards

"Integration, two banks" is the default: 86 tiles with an irregular outline, a hole, five kinds of terrain and
three heights. A forest is cheaper to walk around than to cross, and a river separates the banks until its
crossing is opened. The other fixtures test rendering, as described in
[BOARD_RENDERING.md](BOARD_RENDERING.md#board-sandbox). All of them are boards of the engine.

## Players, devices and characters

```text
device  --input system-->  player slot 1-4  --ownership-->  characters  <--  active character
```

- **Device:** belongs to the [input system](INPUT_SYSTEM.md#local-players), which assigns it to a slot.
- **Human player:** a slot of the input system. Slots 1 to the number of players take part.
- **Character:** knows neither its player nor a device.
- **Ownership:** `ownership` of the session has one player per character. Two owners cannot be expressed.

| Players | Automatic distribution |
| ------- | ---------------------- |
| 1       | 4                      |
| 2       | 2 + 2                  |
| 3       | 2 + 1 + 1              |
| 4       | 1 + 1 + 1 + 1          |

- The session refuses anything but four characters, an owner who does not take part, and a player without a
  character. The state stays as it was.
- Giving away a player's only character exchanges it for the first one of the new owner, like devices that swap
  slots. So four players can reorder their characters too.
- Changing the number of players deals the characters again and clears the destination. Turns, positions, items,
  exploration, dice and devices stay. The same goes for changing an owner by hand, which moves only ownership.
- A controller that disconnects changes nothing here. Its slot stays reserved.

### Whose input counts

Only the device of the active character's owner moves the cursor and the camera, chooses, confirms and cancels.

The mouse is part of the keyboard's device. Once that has joined as a player, clicks on the board are ignored
while someone else owns the active character; the panel says so. Before that, clicks belong to the developer
and always work. So do the panels, camera drags and the wheel, whoever has the mouse.

## Movement

1. The destination is planned with `planMovement` of the session, which uses `findPath` on discovered tiles only.
2. The path, its length and cost are shown exactly as returned. Reachable tiles come from
   `findReachableTiles` with the movement points that are left. Without a turn there are none.
3. "Confirm movement", or confirming the chosen tile, sends the command `move-character`. The session plans again, and
   changes position, points and exploration in one step, or nothing.
4. The destination is cleared, so a second confirmation has nothing to do.

| "Movement" says            | Meaning                                               |
| -------------------------- | ----------------------------------------------------- |
| within the points          | Can be confirmed                                      |
| not enough movement points | There is a path, which is shown                       |
| no known way there         | Blocked, or only reachable through undiscovered tiles |
| not discovered yet         | An unknown tile. Nothing else is said about it        |
| already there              | The character's own tile                              |
| no such tile               | Not on the board. Cannot be clicked                   |

The token's animation starts after the character has arrived logically. It takes no part in the state, and input
keeps working during it.

### Changing the board

For a known tile, "Open this tile", "Block this tile" and "Cost to enter" call `updateHexTiles`. The renderer
and the overlays follow because they read the new board. These are debug tools. The diagnostic bridge uses a
traversal change of the session instead, which lies on top of the board.

![The crossing is open](images/board-integration-crossing.png)

## Exploration

Tiles within the sight radius of any character are visible. Those that were seen before are discovered and
drawn darker. "Reset exploration" forgets everything except what is visible now. The engine supports one state per
character as well (`mergeExplorations`); sharing one is a shortcut of the sandbox.

![Visible, discovered and unknown tiles](images/board-integration-exploration.png)

## Dice tester

Apart from the session, which has its own generators: rolling here changes nothing there.

"Roll" uses `rollDice` with a generator made by `createRandom(seed)`. "Restart from the seed" gives the same
results for the same sequence of rolls.
The panel shows the generator's state, which reveals every future result: a player's interface must never do that.
See [RANDOMNESS_AND_DICE.md](RANDOMNESS_AND_DICE.md#multiplayer).

![Dice with four players](images/board-integration-dice.png)

## 3D models

The default board shows three instances of `column-test` and one of `geometry-test`. They are read from the
[asset registry](ASSET_PIPELINE.md) when the page opens, loaded once each and drawn with instances. Position, rotation
and scale are in the fixture. They stand on known tiles only, follow the exploration tint, the lights and the
graphics settings, and clicking one selects its tile. "3D models" under "Rendering" says whether they loaded.

Blender is not needed to run, build or test this. Animations of models are not played on the board.

![The whole board in the debug view](images/board-integration-debug-view.png)

## Controls

Provisional, and only for this page. The table is in
[GAMEPLAY_SANDBOX_INTEGRATION.md](GAMEPLAY_SANDBOX_INTEGRATION.md#controls). The mouse, the panels and the camera are described
in [BOARD_RENDERING.md](BOARD_RENDERING.md#controls).

## Testing

| Command                                            | Covers                                                                         |
| -------------------------------------------------- | ------------------------------------------------------------------------------ |
| `pnpm --filter @mortal-odyssey/web test`           | Party, the game, projection, dice, and the page with simulated controllers     |
| `pnpm --filter @mortal-odyssey/e2e test:e2e:board` | The page in Chromium with software rendering, including models and full screen |

Run `pnpm build` once before the second one, which needs the built packages.

### Performance

Measured on 2026-12-27, before the session and its markers were added, in headless Chromium with SwiftShader, on the CPU of the homelab (16 cores, no GPU), with a
canvas of 640 × 720 pixels, quality `medium` and the whole board shown. Draw calls include shadows. This says
nothing about real graphics hardware, and none of it is a budget:

| Board                   | Tiles | Models placed | Draw calls | Triangles | Frames per second |
| ----------------------- | ----- | ------------- | ---------- | --------- | ----------------- |
| Integration, two banks  | 86    | 4             | 65         | 10,686    | 57                |
| Radius 4, mixed terrain | 61    | 0             | 43         | 8,466     | 54                |
| Large, irregular        | 213   | 0             | 43         | 19,962    | 59                |
| Elevation steps         | 41    | 0             | 29         | 5,114     | 58                |
| Stress test, radius 18  | 1027  | 0             | 43         | 84,866    | 21                |

The engine's benchmark on the same machine, in Node.js, mean times:

| Operation                  | 331 tiles | 2791 tiles |
| -------------------------- | --------- | ---------- |
| Reachable tiles, budget 10 | 0.10 ms   | 0.10 ms    |
| Path from side to side, A* | 0.29 ms   | 3.09 ms    |
| Changing one tile          | 0.01 ms   | 0.14 ms    |

To measure on a MacBook or a gaming PC, open the page there and read "Rendering" in the right panel, at each graphics
quality.

## Manual verification

Not done yet with physical controllers, on a TV or on Windows. Use Chrome or Edge on `localhost` or HTTPS
([why](INPUT_SYSTEM.md#secure-contexts)).

**One player**

1. Leave "Human players" at 1. Click the board, then press Enter, or A / Cross on a controller. "Player 1 input"
   names the device.
2. Check that there are four characters, and look at each with P or View / Create.
3. Play a round. Move each of them to a different place. The others stay where they are, and fog lifts around the one that
   moves.
4. Roll three times in the dice tester, press "Restart from the seed" and roll again. The results are the same.

**Two players**

1. Connect two controllers and press A / Cross on each. Set "Human players" to 2.
2. Player 1 has the Engineer and the Philosopher, player 2 the Physician and the Soldier. In the Engineer's turn, only the
   first controller does anything.
3. End it with B / Circle and A / Cross. Now only the second controller does. View / Create shows the Soldier, never the
   others.

**Three players**

1. Set "Human players" to 3. Player 1 has the Engineer and the Soldier.
2. Play a round. The owner of each character can move it, and nobody else can.

**Four players**

1. Connect four controllers and join with each. Set "Human players" to 4.
2. Play a round, and let all four people press buttons at once. Only the owner has an effect.
3. Unplug one controller. There are still four characters. Plug it in again and press A / Cross.

**Display**

1. Move a character, roll, and enter full screen with the button, V, or the right stick button.
2. Positions, owners, points, items, fog and dice history are unchanged. Leave full screen and check again.
3. Follow "Diagnostics and display settings", change the graphics quality, and come back with the link there. Nothing
   was lost, and the controllers still have their slots.

**From another device**

1. Run `pnpm dev` on the homelab, and open the page through Tailscale Serve or the SSH tunnel:
   [INPUT_SYSTEM.md](INPUT_SYSTEM.md#remote-access-through-the-homelab).
2. Connect the controllers to the device with the browser, not to the homelab.
3. "3D models" says that they loaded, "Frames per second" shows that this device renders, and the controllers move
   the cursor.

## Known limitations

- Physical controllers, real graphics hardware, TVs, Windows and an installed window are unverified. Controllers are
  simulated in the tests.
- Tokens cannot be clicked. A click goes to the tile behind them.
- The panels cannot be operated with a controller, so items and changes of owners need a mouse.
- Four tokens on one tile are crowded.
- A discovered tile shows its current values, not those last seen: a
  [limitation of the engine's view](HEX_BOARD_ENGINE.md#known-limitations).
