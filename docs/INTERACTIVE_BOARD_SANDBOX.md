# Interactive Board Sandbox

A development-only page, `/board-sandbox`, where the board engine, the renderer, the dice, the input system,
the display system and the asset pipeline work together: one to four people control four placeholder
characters, move them, discover tiles, roll dice and see Blender models on the board.

It is a tool for integration, not the game. Production builds do not contain it, and nothing here is a
precedent for rules, balance, interface or art.

![Choosing a destination](images/board-integration-path.png)

## Quick start

1. Run `pnpm dev` and open <http://localhost:5173/board-sandbox>, or follow the link on the diagnostics page.
   Neither PostgreSQL nor the backend is needed.
2. Click a light tile. The path and its cost appear. Press "Confirm movement".
3. Click the water east of the start (`q 1, r 0`) and press "Open this tile". The other bank can be reached.
4. Press "Roll 1d6 as movement budget" under "Dice".

## Confirmed decisions and diagnostic assumptions

The confirmed product decisions are in the [Game Design Document](game-design/GAME_DESIGN_DOCUMENT.md). The sandbox follows these:
exactly four characters, one to four human players, one controller per character, and players apart from
characters.

### Diagnostic rules

Everything else is an assumption that only lets the systems be tried. None of it is decided for the game:

| Topic          | In the sandbox                                                                                                 |
| -------------- | -------------------------------------------------------------------------------------------------------------- |
| Terrain        | Costs, heights and traversal of the drawings in `fixtures.ts`                                                  |
| Traversal      | The engine's default policy: `traversable` and `movementCost`. Height does not matter                          |
| Budget         | 5 at the start, set by hand or by a roll, for each character. Moving spends it. Only "Reset budget" refills it |
| Movement roll  | The total is the budget. A negative total counts as 0                                                          |
| Occupied tiles | Characters pass through each other and may share a tile                                                        |
| Sight          | All tiles within a radius, 2 at the start. Nothing blocks it. Moving also reveals what lies on the way         |
| Knowledge      | One exploration state, shared by the party                                                                     |
| Active player  | Whoever owns the active character, which is chosen by hand. There are no turns                                 |

Action points, professions, encounters and turns do not exist here.

## Architecture

```mermaid
flowchart LR
  subgraph core[game-core]
    board[Board, paths, exploration]
    dice[Random numbers, dice]
  end
  subgraph sandbox[diagnostics/board]
    simulation[simulation.ts] --> store
    party[party.ts] --> store
    rolls[sandbox-dice.ts] --> store
    store[board-sandbox-store.ts<br/>coordinator]
  end
  board --> simulation
  dice --> rolls
  input[Input system] -->|actions of the owner| store
  store --> projection[sandbox-board.ts<br/>projectBoard] --> renderer[Board renderer]
  store --> panels[Panels]
  registry[Asset registry] --> models[SandboxModels] --> renderer
```

| In `apps/web/src/diagnostics/board` | Responsibility                                                                |
| ----------------------------------- | ----------------------------------------------------------------------------- |
| `fixtures.ts`                       | Boards of the engine, starting tiles, model placements                        |
| `party.ts`                          | Players, characters, ownership and its validation. Pure                       |
| `simulation.ts`                     | Planning, moving, sight, changes of the board. Pure, over `game-core`         |
| `sandbox-dice.ts`                   | A generator, its history, and the link from a roll to a budget. Pure          |
| `board-sandbox-store.ts`            | Coordinates the three                                                         |
| `sandbox-board.ts`                  | What the renderer and the panels get from the store; the camera; mouse clicks |
| `board-controls.ts`                 | Semantic actions to cursor, camera, selection and confirmation                |
| `CharacterTokens.tsx`               | Tokens and their animation                                                    |
| `SandboxModels.tsx`                 | GLB models as a decoration of the board renderer                              |
| `panels/`                           | The interface                                                                 |

These are not production models. A character is an identifier, a name, a position and a budget.

### State

| Logical                                                               | Presentational                                               |
| --------------------------------------------------------------------- | ------------------------------------------------------------ |
| Board, exploration, sight radius, characters with position and budget | Hovered tile, cursor, what directions move, visible overlays |
| Players and ownership, active character, destination                  | The last path, for the animation                             |
| Seed, generator state and dice history                                | Dice chosen in the panel, model status, measurements         |

Paths, reachable tiles and costs are not stored. They are calculated from the logical state, so they cannot
be out of date.

Everything is in memory, in a store outside React. Full screen, graphics settings and other pages of the
application leave it alone. **Reloading the page resets it.** There is no persistence and no server.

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
device  --input system-->  player slot 1-4  --party.owners-->  characters  <--  active character
```

- **Device:** belongs to the [input system](INPUT_SYSTEM.md#local-players), which assigns it to a slot.
- **Human player:** a slot of the input system. Slots 1 to the number of players take part.
- **Character:** knows neither its player nor a device.
- **Ownership:** `party.owners` has one player per character. Two owners cannot be expressed.

| Players | Automatic distribution |
| ------- | ---------------------- |
| 1       | 4                      |
| 2       | 2 + 2                  |
| 3       | 2 + 1 + 1              |
| 4       | 1 + 1 + 1 + 1          |

- `checkedParty` rejects anything but four characters, an owner who does not take part, and a player without a
  character. The state stays as it was.
- Giving away a player's only character exchanges it for the first one of the new owner, like devices that swap
  slots. So four players can reorder their characters too.
- Changing the number of players deals the characters again and clears the destination. Positions, budgets,
  exploration, dice and devices stay. The same goes for changing an owner by hand, which moves only ownership.
- A controller that disconnects changes nothing here. Its slot stays reserved.

### Whose input counts

Only the device of the active character's owner moves the cursor and the camera, chooses, confirms and cancels.

The mouse is part of the keyboard's device. Once that has joined as a player, clicks on the board are ignored
while someone else owns the active character; the panel says so. Before that, clicks belong to the developer
and always work. So do the panels, camera drags and the wheel, whoever has the mouse.

## Movement

1. The destination is planned with `findPath` on `knownBoard`, which contains only discovered tiles.
2. The path, its length and cost are shown exactly as returned. Reachable tiles come from
   `findReachableTiles` with the remaining budget.
3. "Confirm movement", or the confirm action on the chosen tile, calls `moveCharacter`. It plans again, and
   changes position, budget and exploration in one step, or nothing.
4. The destination is cleared, so a second confirmation has nothing to do.

| "Movement" says    | Meaning                                               |
| ------------------ | ----------------------------------------------------- |
| within the budget  | Can be confirmed                                      |
| exceeds the budget | There is a path, which is shown                       |
| no known way there | Blocked, or only reachable through undiscovered tiles |
| not discovered yet | An unknown tile. Nothing else is said about it        |
| already there      | The character's own tile                              |
| no such tile       | Not on the board. Cannot be clicked                   |

The token's animation starts after the character has arrived logically. It takes no part in the state, and input
keeps working during it.

### Changing the board

For a known tile, "Open this tile", "Block this tile" and "Cost to enter" call `updateHexTiles`. The renderer
and the overlays follow because they read the new board. A future bridge could do the same, or supply a
traversal policy.

![The crossing is open](images/board-integration-crossing.png)

## Exploration

Tiles within the sight radius of any character are visible. Those that were seen before are discovered and
drawn darker. "Reset exploration" forgets everything except what is visible now. The engine supports one state per
character as well (`mergeExplorations`); sharing one is a shortcut of the sandbox.

![Visible, discovered and unknown tiles](images/board-integration-exploration.png)

## Dice

"Roll" uses `rollDice` with a generator made by `createRandom(seed)`. "Restart from the seed" gives the same
results for the same sequence of rolls. Both kinds of roll use the same generator, so a movement roll advances it too.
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

Provisional, and only for this page. The mouse, the panels and the camera are described in
[BOARD_RENDERING.md](BOARD_RENDERING.md#controls).

| Effect                            | Keyboard               | Controller (Xbox / PlayStation) | Mouse                  |
| --------------------------------- | ---------------------- | ------------------------------- | ---------------------- |
| Join                              | Enter                  | A / Cross                       |                        |
| Move the cursor                   | Arrow keys, WASD       | Directional pad, left stick     |                        |
| Choose the destination            | Enter                  | A / Cross                       | Click                  |
| Confirm the movement              | Enter on the same tile | A / Cross on the same tile      | "Confirm movement"     |
| Cancel                            | Escape                 | B / Circle                      | Click beside the board |
| Next character of the same player | P                      | View / Create                   | Character buttons      |

A character of another player is activated in the panel.

## Testing

| Command                                            | Covers                                                                         |
| -------------------------------------------------- | ------------------------------------------------------------------------------ |
| `pnpm --filter @mortal-odyssey/web test`           | Party, simulation, projection, dice, and the page with simulated controllers   |
| `pnpm --filter @mortal-odyssey/e2e test:e2e:board` | The page in Chromium with software rendering, including models and full screen |

Run `pnpm build` once before the second one, which needs the built packages.

### Performance

Measured on 2026-12-27 in headless Chromium with SwiftShader, on the CPU of the homelab (16 cores, no GPU), with a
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
2. Check that there are four characters, and change between them with P or View / Create.
3. Move each of them to a different place. The others stay where they are, and fog lifts around the one that moves.
4. Roll three times, press "Restart from the seed" and roll again. The results are the same.

**Two players**

1. Connect two controllers and press A / Cross on each. Set "Human players" to 2.
2. Player 1 has characters 1 and 3, player 2 has 2 and 4. With character 1 active, only the first controller does
   anything.
3. Press "Character 2". Now only the second one does. View / Create changes to character 4, never to 1 or 3.

**Three players**

1. Set "Human players" to 3. Player 1 has characters 1 and 4.
2. Activate each character in turn. Its owner can move it, and nobody else can.

**Four players**

1. Connect four controllers and join with each. Set "Human players" to 4.
2. Activate each character in turn, and let all four people press buttons at once. Only the owner has an effect.
3. Unplug one controller. There are still four characters. Plug it in again and press A / Cross.

**Display**

1. Move a character, roll, and enter full screen with the button, V, or the right stick button.
2. Positions, owners, budget, fog and dice history are unchanged. Leave full screen and check again.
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
- The panels cannot be operated with a controller, so handing over to another player needs a mouse.
- Four tokens on one tile are crowded.
- A discovered tile shows its current values, not those last seen: a
  [limitation of the engine's view](HEX_BOARD_ENGINE.md#known-limitations).

## Future gameplay

Nothing here is implemented. What the real systems could take from the sandbox:

- **Characters and professions:** state keyed by a character identifier; a traversal policy per character for
  `findPath`.
- **Turns and action points:** a rule decides the active character instead of a button, and refills budgets. Action
  points would be a second, separate number.
- **Encounters, quests and combat:** positions on the board say who is near. Moving returns the whole path, so a rule
  can look at every tile on the way.
- **Campaigns and multiplayer:** the logical state is plain data except for the board, which has its own serialized
  form. A server would hold it, and receive the intention to move, never the result.

Rules belong in `game-core`. Write them there from product requirements instead of moving this code.
