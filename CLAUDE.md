# Mortal Odyssey: agent guide

Cooperative, turn-based, tabletop-inspired RPG set in a mythological Ancient Greece.
**Phase: gameplay systems, not yet a playable game.** The rules exist in `game-core`, and the campaign coordinator joins
them. Only the development page `/gameplay-sandbox` plays them, with diagnostic content: no game screen and no server
does. All numbers are provisional. Do not add gameplay without an explicit product requirement.

TypeScript monorepo (pnpm, Turborepo): React + React Three Fiber client, NestJS + Socket.IO
server, PostgreSQL + Prisma, Zod contracts.

## Design documents: which one governs

Three approved documents are authoritative, each for its own scope:

| Document                                                               | Governs                                                              |
| ---------------------------------------------------------------------- | -------------------------------------------------------------------- |
| [Game Design Document](docs/game-design/GAME_DESIGN_DOCUMENT.md)       | Gameplay rules and mechanics                                         |
| [Art Direction Document](docs/art-direction/ART_DIRECTION_DOCUMENT.md) | Artistic identity and asset-production standards                     |
| [UI/UX Design Document](docs/ui-ux/UI_UX_DESIGN_DOCUMENT.md)           | Interface design, navigation, presentation and interaction standards |

- Read every document whose scope your task touches. A combat screen needs the GDD and the UI/UX document.
- For a question inside one scope, the document of that scope decides. Presentation never changes a rule.
- When two documents disagree, stop and report it. Do not choose silently.
- They describe the intended game, not what exists. Check the code before relying on a feature.

## Game Design — Source of Truth

The official Game Design Document is located at:

`docs/game-design/GAME_DESIGN_DOCUMENT.md`

All agents working on gameplay, game systems, content, UI, assets, or game-related architecture must consult the GDD before planning or implementing changes.

Rules:

- Treat CONFIRMED decisions as product requirements.
- Treat PROVISIONAL values as configurable and subject to playtesting.
- Do not implement FUTURE features unless explicitly requested.
- Do not invent permanent gameplay rules for OPEN decisions.
- Respect all NON-GOALS.
- Do not promote diagnostic sandbox behavior into production gameplay.
- Report any conflicts between existing implementations and the GDD.
- Do not modify confirmed game design decisions without explicit product-owner approval.

The GDD defines the intended game, not the implementation scope of every individual milestone. Follow the relevant MVP scope and implementation plan when selecting which features to develop.

## Art Direction — Source of Truth

The official Art Direction Document is located at:

`docs/art-direction/ART_DIRECTION_DOCUMENT.md`

All agents working on visual assets, Blender generators, character models, terrain, buildings, equipment, creatures, animation, lighting, VFX, or visual rendering must consult this document before planning or implementing changes.

### Rules

- Preserve the approved Premium Low Poly + Tabletop Miniatures visual identity.
- Reuse shared material presets, geometry utilities, rigs, attachment sockets, and export conventions.
- Treat provisional technical budgets as configurable and subject to validation.
- Generate reproducible assets using the existing Blender pipeline.
- Perform automated technical validation before submitting assets for review.
- Use approved Golden Reference Assets as visual quality benchmarks.
- Do not consider technical validation equivalent to artistic approval.
- Do not modify approved art direction without explicit product-owner authorization.
- Do not begin mass asset production before the Golden Reference Collection has been approved.

Visual implementation must never silently modify authoritative gameplay rules.

## UI/UX Design — Source of Truth

The official UI/UX Design Document is located at:

`docs/ui-ux/UI_UX_DESIGN_DOCUMENT.md`

All agents working on screens, menus, HUD, navigation, focus, controller mapping, dice and result presentation, interface audio or accessibility must consult this document before planning or implementing changes.

### Rules

- Interfaces project authoritative state and issue commands. They never calculate rules, costs or probabilities themselves.
- Votes shown in the interface are not enough: the authoritative rules must enforce collective approval.
- Never reveal hidden information through the interface.
- Treat example names, costs and probabilities from mockups as illustrative, not as balance.
- Treat PROVISIONAL values, such as the controller mapping, as subject to verification and playtesting.
- Do not modify approved UI/UX design without explicit product-owner authorization.

## Where things are

| Path                                    | Contents                                                                        |
| --------------------------------------- | ------------------------------------------------------------------------------- |
| `apps/web/src/app/shell`                | Application shell: layers, full-screen button, notices                          |
| `apps/web/src/display`                  | Full screen, display preferences, graphics presets                              |
| `apps/web/src/input`                    | Keyboard, mouse and controllers as actions per local player                     |
| `apps/web/src`                          | `app` root, `components`, `scenes` (3D), `stores`, `services`, `hooks`          |
| `apps/server/src`                       | `modules` (REST), `realtime` (Socket.IO), `database`, `config`                  |
| `apps/web/src/game-ui`                  | Interface of the game: focus navigation, hints, layout, components. No rules    |
| `apps/web/src/features/board-rendering` | Draws board views of `game-core`. No rules                                      |
| `apps/web/src/diagnostics/board`        | Board Sandbox: engine, dice, players and models together. Diagnostic rules only |
| `apps/web/src/diagnostics/gameplay`     | Gameplay Sandbox: a whole campaign with every system. Diagnostic content        |
| `apps/web/src/diagnostics/art-review`   | `/art-review`: approved assets of the first art gate in the real renderer       |
| `packages/game-core`                    | Board engine, randomness, dice, future rules. Pure TypeScript                   |
| `packages/game-content`                 | Future definitions. Data only                                                   |
| `packages/contracts`                    | Every payload that crosses the network                                          |
| `packages/database`                     | Prisma schema, migrations, client                                               |
| `tools/assets`                          | Offline asset pipeline: TypeScript, and Python for Blender                      |
| `assets/source`                         | Asset definitions and editable sources                                          |
| `e2e`                                   | Playwright tests                                                                |

Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) before structural changes and
[docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) for environment, testing and troubleshooting. Read
[docs/INPUT_SYSTEM.md](docs/INPUT_SYSTEM.md) before handling any user input beyond DOM controls, and
[docs/DISPLAY_SYSTEM.md](docs/DISPLAY_SYSTEM.md) before adding screens, scenes or display settings. Read
[docs/ui-ux/UI_FOUNDATION.md](docs/ui-ux/UI_FOUNDATION.md) before building any screen or component of the game. Read
[docs/ASSET_PIPELINE.md](docs/ASSET_PIPELINE.md) and
[docs/art-direction/ART_FOUNDATION.md](docs/art-direction/ART_FOUNDATION.md) before creating or changing any 3D asset. Read
[docs/INTERACTIVE_BOARD_SANDBOX.md](docs/INTERACTIVE_BOARD_SANDBOX.md) before changing the board, its rendering or characters. Read
[docs/SKILL_CHECK_AND_OUTCOME_SYSTEM.md](docs/SKILL_CHECK_AND_OUTCOME_SYSTEM.md) before resolving any check. Read
[docs/planning/GAMEPLAY_WAVE_2_CONTRACTS.md](docs/planning/GAMEPLAY_WAVE_2_CONTRACTS.md) before adding a gameplay system or changing the session. Read
[docs/CAMPAIGN_COORDINATOR.md](docs/CAMPAIGN_COORDINATOR.md) before sending commands to the game or showing its state.

## Commands

```bash
pnpm check              # format, lint, boundaries, types, unit tests, build
pnpm db:up              # required by the next two
pnpm test:integration   # backend and database
pnpm test:e2e           # browser
pnpm test:e2e:graphics  # when changing 3D rendering
pnpm test:e2e:assets    # when changing the Asset Studio or models. No database needed
pnpm --filter @mortal-odyssey/e2e test:e2e:board   # when changing the board or its sandbox. After pnpm build
pnpm --filter @mortal-odyssey/e2e test:e2e:ui      # when changing the game's interface. No database needed
pnpm assets:generate <id>   # also :doctor, :preview, :screenshot, :validate, :check
pnpm test:blender       # when changing tools/assets/blender. Needs Blender
pnpm --filter @mortal-odyssey/web test   # one package
```

## Rules

1. Keep `game-core` independent of frameworks and infrastructure.
2. Keep game content separate from game rules.
3. Keep rendering logic separate from domain logic.
4. Use `contracts` for client/server communication, and validate incoming payloads with it.
5. Never expose the database package or secrets to the frontend. `VITE_*` variables are public.
6. Preserve the strict TypeScript settings.
7. Do not introduce circular dependencies. `scripts/check-boundaries.mjs` holds the allowed graph.
8. Prefer simple, explicit implementations.
9. Do not add infrastructure without a demonstrated requirement.
10. Do not make undocumented architectural changes; record decisions in `docs/adr`. When adding or connecting a
    game system, update the diagram and table in [Game systems](docs/ARCHITECTURE.md#game-systems).
11. Run the relevant tests before declaring a task complete.
12. Do not claim that unexecuted tests passed.
13. Do not invent game mechanics or art direction.
14. Avoid changes unrelated to the assigned task.
15. Never expose development services publicly or modify host configuration without authorization.

## Conventions

- ES modules everywhere. Relative imports end in `.js` in the server, packages and e2e tests,
  and in `.ts`/`.tsx` in `apps/web` and `tools/assets`.
- Import other packages by name through their `exports`. No TypeScript path aliases.
- Unit tests sit next to the source in apps and in `tests/` in packages. Backend tests that
  need PostgreSQL are named `*.integration.test.ts`.
- The server reads configuration through `ConfigService<Env, true>`. A new variable goes in
  the schema (`apps/server/src/config/env.ts` or `apps/web/config/web-env.ts`),
  `.env.example`, `docs/DEVELOPMENT.md` and, unless a prefix there covers it,
  `globalPassThroughEnv` in `turbo.json`.
- The frontend is opened over plain HTTP from other devices, so secure-context APIs such as
  `crypto.randomUUID()` are unavailable there.
- Consume semantic input (`inputSystem.player(slot)`, `.application`, `.onAction`) from
  `src/input/index.ts`. Never read gamepads, `KeyboardEvent`s or button indexes elsewhere. Physical
  controls belong in `src/input/bindings.ts` only. Local player slots are not game entities.
- Every screen lives in `ApplicationShell`, and every scene uses `SceneCanvas`, the only `<Canvas>`.
  Move between pages with `PageLink` or `navigate`: a page load leaves full screen and drops controllers.
- Full screen goes through `displaySystem`, never through the browser API or a scene. Take rendering
  settings from `useGraphicsSettings()`; presets are defined only in `src/display/graphics.ts`.
- Size interfaces in `rem`, so they scale on a TV. Do not add a service worker: see ADR 8.
- A party begins with exactly four characters, whatever the number of human players (1 to 4). Players and
  characters are separate: never derive a character from a slot or a controller.
- Hexagon mathematics, paths, reachability, exploration and dice come from `game-core`. Never write them again
  in the client. The sandbox's rules are diagnostic: do not move them into `game-core` or treat them as decided.
- Browser APIs stay in `apps/web`, never in `game-core`.
- Simulated controllers prove logic only. Never report physical controllers as tested unless they were.
- Do not cause React renders per frame: mutate refs in `useFrame`, read stores with `getState()`.
- `apps/web/src/components/ui` is generated. Add components from `apps/web` with
  `pnpm exec shadcn add <name>`.

## 3D assets

- Every asset goes through the pipeline: a definition, a reproducible generator, `pnpm assets:generate`.
  Never edit a GLB, preview, build record or `manifest.json`, and commit an asset's files together.
- Look at it: open the images from `pnpm assets:preview <id> --views all` and
  `pnpm assets:screenshot --grep <id>`, adjust the generator, repeat. Say so if you could not open them.
- Passing validation is not artistic approval. Style, budgets and content come only from explicit product
  requirements. The diagnostic assets are no precedent.
- Python stays in `tools/assets/blender`. The game, its build and CI must never need Blender, a desktop or a
  GPU. No external generation services or downloaded assets without explicit approval.
- Inspect assets at `/asset-studio`: [docs/ASSET_STUDIO.md](docs/ASSET_STUDIO.md).

## Dependencies

- Add with `pnpm --filter <package> add <dependency>`. Versions are exact; versions used by
  several packages live in the catalog in `pnpm-workspace.yaml`.
- Stable releases only, after checking peer compatibility (`pnpm peers check`). Commit the
  lockfile. Never install globally.
- TypeScript stays on 6.0 and Prisma on 7 for now: see
  [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md#version-constraints).

## Definition of done

- `pnpm check` passes, plus integration or e2e tests when that behaviour changed.
- New behaviour has tests; documentation matches the change.
- The report says what was run, what was not, and why.
