# Mortal Odyssey

Provisional name of a cooperative, turn-based, tabletop-inspired RPG set in a mythological
Ancient Greece.

> **Status: technical foundation.** No gameplay is implemented. Running the project shows a
> development-only diagnostics page that proves the stack works end to end.

## Stack

| Area        | Technology                                                                   |
| ----------- | ---------------------------------------------------------------------------- |
| Monorepo    | TypeScript, pnpm workspaces, Turborepo                                       |
| Frontend    | React, Vite, Three.js, React Three Fiber, Drei, Zustand, Tailwind, shadcn/ui |
| Backend     | NestJS, REST, Socket.IO                                                      |
| Contracts   | Zod                                                                          |
| Persistence | PostgreSQL, Prisma                                                           |
| 3D assets   | Blender 4.5 LTS (offline, optional), Python, glTF                            |
| Testing     | Vitest, React Testing Library, Supertest, Playwright                         |

## Prerequisites

- Node.js 24 (`.nvmrc`); 26 is also accepted
- pnpm, at the version pinned in `package.json`. Corepack ships with Node.js 24: `corepack enable`
- Docker with Compose v2

## Quick start

```bash
pnpm setup      # creates .env, installs dependencies, generates the Prisma client
pnpm db:up      # starts PostgreSQL
pnpm dev        # starts the frontend and the backend
```

Open <http://localhost:5173>. Controllers, keyboard and mouse can be tried at
<http://localhost:5173/controllers>. The button in the corner enters full screen, and Chrome, Edge and
Safari can [install the application](docs/DISPLAY_SYSTEM.md#installation-pwa). 3D models can be inspected at
<http://localhost:5173/asset-studio>, and the board, dice and local players can be tried together at
<http://localhost:5173/board-sandbox>. The approved reference art is at
<http://localhost:5173/art-review>.

PostgreSQL is published on port **5433** to avoid clashing with an existing one on 5432.

## Commands

| Command                    | Purpose                                                            |
| -------------------------- | ------------------------------------------------------------------ |
| `pnpm dev`                 | Frontend, backend and shared packages in watch mode                |
| `pnpm build`               | Build everything                                                   |
| `pnpm check`               | Formatting, lint, package boundaries, types, unit tests, build     |
| `pnpm check:full`          | `check` plus integration and end-to-end tests (needs PostgreSQL)   |
| `pnpm lint` / `lint:fix`   | ESLint                                                             |
| `pnpm format`              | Prettier (`format:check` only verifies)                            |
| `pnpm typecheck`           | TypeScript                                                         |
| `pnpm test` / `test:watch` | Unit tests, no services needed                                     |
| `pnpm test:integration`    | Backend against an isolated test database                          |
| `pnpm test:e2e`            | Browser tests; run `pnpm test:e2e:install` once first              |
| `pnpm test:e2e:graphics`   | 3D rendering test, on the CPU                                      |
| `pnpm test:e2e:assets`     | Asset Studio tests, on the CPU, without PostgreSQL                 |
| `pnpm assets:check`        | Validate the 3D assets                                             |
| `pnpm assets:generate`     | Create 3D assets with Blender: see the asset pipeline              |
| `pnpm db:up` / `db:down`   | Start / stop PostgreSQL; data is kept                              |
| `pnpm db:logs`             | Follow PostgreSQL logs                                             |
| `pnpm db:generate`         | Generate the Prisma client                                         |
| `pnpm db:migrate`          | **Modifies the database**: create and apply development migrations |
| `pnpm db:migrate:deploy`   | **Modifies the database**: apply existing migrations               |
| `pnpm db:studio`           | Prisma Studio. **Can edit data**                                   |

## Remote development

The project runs on a headless server and renders in the browser of another device. With
Tailscale, open `http://<homelab-hostname>:5173` after adding the hostname to
`WEB_ALLOWED_HOSTS`. Details and the SSH alternative:
[docs/DEVELOPMENT.md](docs/DEVELOPMENT.md#remote-access).

## Structure

```text
apps/web                    React client; all rendering happens here
apps/server                 NestJS API and Socket.IO gateway
packages/game-core          Board, dice and future rules, framework-independent
packages/game-content       Declarative game definitions (empty)
packages/contracts          Zod schemas shared by client and server
packages/database           Prisma schema, migrations and client; server only
packages/eslint-config      Shared ESLint configuration
packages/typescript-config  Shared TypeScript configuration
e2e                         Playwright tests
assets/source               Asset definitions and editable sources
tools/assets                Offline 3D asset pipeline (Blender)
scripts                     Repository tooling
docs                        Documentation
```

## Documentation

- [Architecture](docs/ARCHITECTURE.md) and [decision records](docs/adr)
- [Input system and controllers](docs/INPUT_SYSTEM.md)
- [Application shell, full screen, graphics and installation](docs/DISPLAY_SYSTEM.md)
- [Development guide](docs/DEVELOPMENT.md)
- [Asset pipeline](docs/ASSET_PIPELINE.md) and [Asset Studio](docs/ASSET_STUDIO.md)
- [Board engine](docs/HEX_BOARD_ENGINE.md), [board rendering](docs/BOARD_RENDERING.md) and
  [randomness and dice](docs/RANDOMNESS_AND_DICE.md)
- [Characters and professions](docs/CHARACTER_AND_PROFESSION_SYSTEM.md)
- [Turns, action budgets and logical time](docs/TURN_AND_ACTION_SYSTEM.md)
- [Inventory and resources](docs/INVENTORY_AND_RESOURCE_SYSTEM.md)
- [Skill checks and outcomes](docs/SKILL_CHECK_AND_OUTCOME_SYSTEM.md)
- [Interactive Board Sandbox](docs/INTERACTIVE_BOARD_SANDBOX.md), where they work together, and the
  [gameplay session](docs/GAMEPLAY_SANDBOX_INTEGRATION.md) that joins them
- [Contracts for the next gameplay systems](docs/planning/GAMEPLAY_WAVE_2_CONTRACTS.md)
- [Game design document](docs/game-design/GAME_DESIGN_DOCUMENT.md), the source of truth for the game
- [Art direction document](docs/art-direction/ART_DIRECTION_DOCUMENT.md), the source of truth for visuals and assets
- [UI/UX design document](docs/ui-ux/UI_UX_DESIGN_DOCUMENT.md), the source of truth for interfaces and interaction
- [Art foundation](docs/art-direction/ART_FOUNDATION.md): shared shapes, materials, rig, sockets and the first approved assets
- [Forest tiles](docs/art-direction/FOREST_TILES.md): woodland, olives and cypresses
- [Philosopher](docs/art-direction/PHILOSOPHER.md): GR-02, its tome, clips and review page
- [Temple](docs/art-direction/TEMPLE.md): GR-05, variants for Zeus and Ares, and architectural parts
- [Minotaur](docs/art-direction/GR-06-MINOTAUR.md): GR-06, the first creature, with its own rig and axe
- [Instructions for AI agents](CLAUDE.md)
