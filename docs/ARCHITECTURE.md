# Architecture

Sections marked **Future** describe intentions. Nothing in them is implemented.

## Overview

```mermaid
flowchart LR
  subgraph device[Player's device]
    web[apps/web<br/>React + React Three Fiber]
  end
  subgraph host[Server]
    vite[Vite dev server<br/>development only]
    server[apps/server<br/>NestJS]
    db[(PostgreSQL)]
  end
  web -->|page, /api, /socket.io| vite
  vite -->|proxy| server
  server -->|Prisma| db
```

In development the browser only talks to Vite, which proxies REST and WebSocket traffic to the
backend. Requests are therefore same-origin from any device and no backend address reaches the
browser. How production serves these is undecided.

## Packages and boundaries

```mermaid
flowchart TD
  web[web] --> core[game-core]
  web --> content[game-content]
  web --> contracts[contracts]
  server[server] --> core
  server --> content
  server --> contracts
  server --> database[database]
  content -.->|only when necessary| core
  tools[asset-tools] --> contracts
```

| Package        | Responsibility                                         | Must not contain                         |
| -------------- | ------------------------------------------------------ | ---------------------------------------- |
| `web`          | Rendering, input, presentation state                   | Game rules, secrets, database access     |
| `server`       | REST, WebSockets, persistence orchestration            | Game rules, rendering                    |
| `game-core`    | Authoritative rules, listed in its README              | Frameworks, I/O, browser or Node.js APIs |
| `game-content` | Declarative definitions                                | Behaviour                                |
| `contracts`    | Network payload schemas and types                      | Database entities, application code      |
| `database`     | Prisma schema, migrations, client, test database tools | API contracts                            |
| `asset-tools`  | Offline asset pipeline. Nothing depends on it          | Anything the game needs at runtime       |

How the boundaries are enforced:

- **Between packages:** `scripts/check-boundaries.mjs` (part of `pnpm lint`) compares workspace
  dependencies with the allowed, acyclic graph. pnpm does not link undeclared packages.
- **Pure packages:** `game-core`, `game-content` and `contracts` compile without DOM or Node.js
  types, so platform APIs are type errors. ESLint rejects framework imports.
- **Public API:** packages are compiled to `dist` and expose only what `exports` lists.

`server` depends on `game-core` and `game-content` but uses neither yet: only a test imports them. Each still
exports one constant that proves both applications resolve it. Delete it once the server uses a real export.

## Game systems

What is inside `game-core`, and what plays it today. **Solid arrows are imports that exist. Dotted arrows are
connections that are not built.**

```mermaid
flowchart TD
  pages["Board Sandbox<br/>development page in web"]
  slice["Gameplay Sandbox<br/>development page in web"]
  screens["Game screens<br/>NOT BUILT"]:::missing
  server["server: rooms, saved campaigns<br/>NOT BUILT"]:::missing
  coordinator["campaign<br/>coordinator of all systems"]

  subgraph engines["Engines: connected only through the coordinator"]
    combat[combat]
    construction[construction]
    encounters["encounters<br/>and quests"]
    effects["effects<br/>and recovery"]
    divine[divine]
  end

  session["session<br/>exploration"]
  integration["integration<br/>contracts between systems"]

  subgraph foundations["Foundations"]
    characters[characters]
    inventory[inventory]
    turns[turns]
    checks[skill-checks]
    board[board]
    dice[dice]
    random[random]
  end

  screens -.-> coordinator
  server -.-> coordinator
  slice --> coordinator
  coordinator --> combat & construction & encounters & effects & divine
  coordinator --> session
  pages --> session
  engines --> session
  engines --> integration
  session --> integration
  session --> foundations
  integration --> foundations
  inventory --> board
  turns --> board & dice & random
  checks --> dice & random
  dice --> random

  classDef missing stroke-dasharray: 6 4
```

An arrow from or to a group stands for several of its members. Engines also import the foundations directly, which
the diagram leaves out.

| System         | Connected to the session | Playable in a page              | Used by the server |
| -------------- | ------------------------ | ------------------------------- | ------------------ |
| `campaign`     | Holds it                 | Gameplay Sandbox                | No                 |
| `session`      | It is the session        | Board Sandbox, Gameplay Sandbox | No                 |
| `combat`       | Through `campaign`       | Gameplay Sandbox                | No                 |
| `construction` | Through `campaign`       | Gameplay Sandbox                | No                 |
| `encounters`   | Through `campaign`       | Gameplay Sandbox                | No                 |
| `effects`      | Through `campaign`       | Gameplay Sandbox                | No                 |
| `divine`       | Through `campaign`       | Gameplay Sandbox                | No                 |

- Engines import types and helpers of the session, but the session does not know them. They never import each other:
  the [coordinator](CAMPAIGN_COORDINATOR.md) passes requests and events between them, as
  [the contracts](planning/GAMEPLAY_WAVE_2_CONTRACTS.md) describe.
- The [Golden Scene](art-direction/GOLDEN_REFERENCE_SCENE.md) is staged: its combat and storm show the art, not the engines.
- Definitions of professions, items, enemies, buildings, quests and gods live in `game-content`.
- **Keep this section current.** A pull request that adds a system or connects one updates the diagram and the table.

## Frontend

- `ApplicationShell` hosts every page: a rendering surface, the interface over it, and an overlay with
  the full-screen control and notices. See [DISPLAY_SYSTEM.md](DISPLAY_SYSTEM.md).
- `App` lazily loads `/controllers`, which checks controllers, in every build, and the diagnostics
  page (`/`), the [Asset Studio](ASSET_STUDIO.md) (`/asset-studio`), the
  [Interactive Board Sandbox](INTERACTIVE_BOARD_SANDBOX.md) (`/board-sandbox`), the
  [art review scene](art-direction/ART_FOUNDATION.md#review-scene) (`/art-review`), the
  [forest review scene](art-direction/FOREST_TILES.md#review-scene) (`/forest-review`), the
  [philosopher review](art-direction/PHILOSOPHER.md#review-page) (`/philosopher-review`), the
  [temple review](art-direction/TEMPLE.md) (`/temple-review`), the
  [creature review](art-direction/GR-06-MINOTAUR.md) (`/creature-review`), the
  [Golden Scene](art-direction/GOLDEN_REFERENCE_SCENE.md) (`/golden-scene`), the
  [Gameplay Sandbox](GAMEPLAY_SANDBOX_II.md) (`/gameplay-sandbox`) and the
  [UI Foundation](ui-ux/UI_FOUNDATION.md) (`/ui-foundation`) in development only. Any static host must answer `/controllers` with `index.html`, and
  serve that file with `Cache-Control: no-cache`. Production builds contain a placeholder message and
  no diagnostics code.
- All rendering happens on the client with WebGL 2 through React Three Fiber. The server needs
  no GPU.
- `scenes/` holds React Three Fiber scenes, loaded lazily because Three.js is large.
  `SceneCanvas` creates the renderer for all of them. `scenes/diagnostics` is isolated and not a base
  for game scenes.
- `features/board-rendering` draws board views of `game-core`. `diagnostics/board` connects it with the engine, the
  dice, local players and 3D models, and plays the [gameplay session](GAMEPLAY_SANDBOX_INTEGRATION.md) of `game-core` with
  diagnostic content that stays there. See
  [BOARD_RENDERING.md](BOARD_RENDERING.md) and [ADR 12](adr/0012-integration-sandbox.md).
- Without WebGL 2, after losing the context, or if the scene throws, a message replaces the
  canvas and the rest of the page keeps working.
- `input/` turns keyboard, mouse and up to four controllers into semantic actions per local
  player. It is the only code that reads devices, and is independent of React and of the rendering
  loop. See [INPUT_SYSTEM.md](INPUT_SYSTEM.md).
- `game-ui/` is the interface of the game: focus for controllers, hints, layout and components. It holds no rules, and
  no game screen uses it yet. See [UI_FOUNDATION.md](ui-ux/UI_FOUNDATION.md) and
  [ADR 16](adr/0016-interface-foundation.md).
- `display/` owns full screen, display preferences (saved in the browser only) and graphics presets.
  `pwa/` handles installation and new versions. There is no service worker.
- `stores/` holds Zustand stores, `services/` network access without React, `hooks/` the glue.
  `models/` loads and measures GLB files, `animations/` is reserved, `audio/` is for Howler.js.

**Future:** evaluate WebGPU once React Three Fiber, Drei and the target browsers support it
well. Nothing depends on it today.

## Assets

Models are made offline by `tools/assets` with Blender and committed as static files. The browser reads
`assets/manifest.json`, whose schema is in `contracts`, and loads GLB files on demand. Game rules never
depend on them. See [ASSET_PIPELINE.md](ASSET_PIPELINE.md).

## Backend

- One NestJS application. `configure-app.ts` holds the setup shared by `main.ts` and tests.
- `GET /api/health` reports that the process runs. `GET /api/health/ready` runs a trivial query
  and answers 503 when PostgreSQL is unavailable. The server starts without the database.
- Failed requests return the `ApiError` contract. Unexpected errors are logged and reach the
  client only as "Internal server error".
- Logs use Nest's `ConsoleLogger`: readable in development, JSON when `NODE_ENV=production`.
- `SIGTERM` and `SIGINT` close connections and the Prisma client before exiting.

## Contracts

Zod schemas in `contracts` are the single definition of every payload; types are inferred from
them. Receivers validate, in both directions. Socket.IO events are named `<area>:<event>`; only
`system:ping` and `system:pong` exist.

CORS restricts which pages can read REST responses. It does not restrict WebSocket handshakes,
so the origin must be checked when authentication is introduced.

## Database

PostgreSQL is the only database. The Prisma schema has no models, because no persistence
requirement is defined.

**Future:**

- Relational tables for users, sessions, memberships and structured metadata.
- JSONB for complex serialized game state, as versioned snapshots.
- Append-only event history where appropriate.
- Optimistic concurrency control.

## Future: server-authoritative multiplayer

Clients will send intentions; the server will validate them with `game-core`, apply them, persist
the result and broadcast it. Clients never decide outcomes. Rooms, sessions, identities and state
synchronization are undesigned.

```mermaid
sequenceDiagram
  participant C as Client
  participant S as Server
  participant G as game-core
  participant D as PostgreSQL
  C->>S: command
  S->>G: validate and apply
  G-->>S: new state + events
  S->>D: persist
  S-->>C: broadcast result
```

## Deterministic game engine

Properties of `game-core`:

- **Commands:** every game action is a serializable description of an intention.
- **Deterministic transitions:** the same state and command always give the same result.
- **Seeded randomness:** random numbers come from a generator whose seed is part of the state.
- **Serializable, versioned state:** plain data with a version, so old saves can be migrated.
- **Domain events:** transitions report what happened, for rendering and history.

Time, randomness and I/O are passed in, never read from the environment.

The [gameplay session](GAMEPLAY_SANDBOX_INTEGRATION.md) does this for exploration, in the browser only. Each engine does
it for its own state. **Future:** one campaign state that holds the session and every engine, and migration of old
saves: today, data of another version is rejected.

## Testing

| Level       | Tool                          | Needs               | Covers                                                                                      |
| ----------- | ----------------------------- | ------------------- | ------------------------------------------------------------------------------------------- |
| Unit        | Vitest, React Testing Library | Nothing             | Packages, configuration, UI states                                                          |
| Integration | Vitest, Supertest             | PostgreSQL          | Real Nest application, database, Socket.IO                                                  |
| Functional  | Playwright                    | PostgreSQL, browser | Frontend to database; simulated controllers; full screen and preferences; WebGL not assumed |
| No WebGL    | Playwright                    | PostgreSQL, browser | The fallback message                                                                        |
| Assets      | Playwright, SwiftShader       | Browser             | Asset Studio; every registered asset loads in Three.js                                      |
| Board       | Playwright, SwiftShader       | Browser             | Board Sandbox: turns, items, checks, fog, 3D models, full screen                            |
| Blender     | Vitest                        | Blender             | Generation, export and previews                                                             |
| Graphics    | Playwright, SwiftShader       | PostgreSQL, browser | The scene renders, animates and follows the presets, on the CPU                             |

Integration and browser tests use a separate database whose name must end in `_test`.
