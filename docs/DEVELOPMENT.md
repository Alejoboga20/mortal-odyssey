# Development

## Setup

Prerequisites: Node.js 24.15+ (or 26), the pnpm version pinned in `package.json`, and Docker with
Compose v2. `pnpm setup` checks for them but does not install them.

```bash
nvm install          # reads .nvmrc
corepack enable      # provides the pinned pnpm; Node.js 26 no longer bundles Corepack,
                     # so there install pnpm as described at https://pnpm.io/installation
pnpm setup
pnpm db:up
pnpm dev
```

`pnpm setup` can be repeated. It never overwrites `.env` or touches the database.

### Homelab (headless Ubuntu Server)

The steps are the same. No desktop environment or GPU is needed. Docker must be usable by your
user. Run `pnpm dev` inside `tmux` or similar to keep it alive after disconnecting. Then see
[Remote access](#remote-access).

## Environment variables

There is one file: `.env` in the repository root, ignored by Git. The backend, Vite, Prisma,
Docker Compose and the tests all read it. **Variables already set in the shell win**, so any value
can be overridden without editing files: `WEB_PORT=5200 pnpm dev`. The backend and Vite validate
their variables at startup and list every problem.

| Variable            | Default when unset | `.env.example`          | Purpose                                                         |
| ------------------- | ------------------ | ----------------------- | --------------------------------------------------------------- |
| `DATABASE_URL`      | required           | matches `POSTGRES_*`    | Backend and Prisma connection                                   |
| `SERVER_HOST`       | `127.0.0.1`        | `127.0.0.1`             | Interface the backend listens on                                |
| `SERVER_PORT`       | `3000`             | `3000`                  | Backend port                                                    |
| `CORS_ORIGINS`      | none               | `http://localhost:5173` | Origins that may call the backend directly, comma-separated     |
| `WEB_HOST`          | `127.0.0.1`        | `0.0.0.0`               | Interface Vite listens on                                       |
| `WEB_PORT`          | `5173`             | `5173`                  | Vite port                                                       |
| `WEB_ALLOWED_HOSTS` | none               | empty                   | Extra hostnames Vite accepts, comma-separated                   |
| `POSTGRES_PORT`     | `5433`             | `5433`                  | Host port of the container, on loopback only                    |
| `POSTGRES_DB`       | required           | `mortal_odyssey`        | Database created on first start                                 |
| `POSTGRES_USER`     | required           | `mortal_odyssey`        | Database user created on first start                            |
| `POSTGRES_PASSWORD` | required           | local-only value        | Its password                                                    |
| `TEST_DATABASE_URL` | derived            | not listed              | Test database; by default `DATABASE_URL` with `_test` appended  |
| `VITE_API_URL`      | `/api`             | not listed              | REST base URL, only if not same-origin. **Public**              |
| `VITE_SOCKET_URL`   | page origin        | not listed              | Socket.IO URL, only if not same-origin. **Public**              |
| `BLENDER_BIN`       | `blender` in PATH  | empty                   | Blender 4.5, only [to create assets](ASSET_PIPELINE.md#blender) |
| `NODE_ENV`          | `development`      | not listed              | Set by the process manager, not in `.env`                       |

- If you change `POSTGRES_*`, change `DATABASE_URL` too. The name, user and password only take
  effect when the volume is first created.
- Do not put `NODE_ENV` in `.env`: `vite build` would read it and produce a development bundle.
- Everything prefixed with `VITE_` is embedded in the browser bundle. Never put secrets there.

## Remote access

`.env.example` makes Vite listen on every interface, so devices on the same LAN can reach it as
well. On an untrusted network set `WEB_HOST` to the server's Tailscale IP, or to `127.0.0.1` and
use SSH. Never forward these ports to the internet.

**Tailscale:** by IP it works directly: `http://<tailscale-ip>:5173`. By name, allow the name first
in `.env` and restart `pnpm dev`:

```dotenv
WEB_ALLOWED_HOSTS=homelab,homelab.your-tailnet.ts.net
```

Then open `http://homelab:5173`. Only port 5173 is needed; the backend and PostgreSQL stay on
loopback. The project never changes firewall or Tailscale settings.

**SSH forwarding:** works with `WEB_HOST=127.0.0.1` too.

```bash
ssh -N -L 5173:localhost:5173 <user>@<homelab-hostname>
```

Then open <http://localhost:5173>. If the port is taken locally, use `-L 5200:localhost:5173` and
open port 5200.

Over plain HTTP, only `localhost` is a secure context. APIs such as `crypto.randomUUID()` or the
asynchronous clipboard are missing when using a hostname or IP, controllers are not dependable, and
the application cannot be installed. For those use the SSH tunnel, or HTTPS through Tailscale Serve:
[INPUT_SYSTEM.md](INPUT_SYSTEM.md#remote-access-through-the-homelab).

## Database

| Command                         | Effect                                                  |
| ------------------------------- | ------------------------------------------------------- |
| `pnpm db:up`                    | Start PostgreSQL and wait until it is healthy           |
| `pnpm db:down`                  | Stop it. The `postgres-data` volume is kept             |
| `pnpm db:generate`              | Generate the client. No database needed                 |
| `pnpm db:migrate --name <name>` | **Modifies the database.** Create and apply a migration |
| `pnpm db:migrate:deploy`        | **Modifies the database.** Apply committed migrations   |
| `pnpm db:studio`                | Browse data. **Can edit it**                            |

To change the schema: edit `packages/database/prisma/schema.prisma`, run `pnpm db:migrate`, review
the generated SQL and commit it. There are no models or migrations yet.

`prisma migrate dev` may offer to reset the database when its history diverges. That deletes its
data.

## Tests

```bash
pnpm test                # unit
pnpm test:integration    # needs pnpm db:up
pnpm test:e2e:install    # once: downloads headless Chromium to your user cache
pnpm test:e2e            # needs pnpm db:up
```

On a fresh Ubuntu machine Chromium also needs system libraries. This uses `sudo`:
`pnpm --filter @mortal-odyssey/e2e exec playwright install-deps chromium`.

Tests create and use only the `_test` database. End-to-end tests start their own servers on ports
3100 and 5273, so `pnpm dev` can keep running. Screenshots and traces of failures are stored in
`e2e/test-results`.

### Graphics

Functional tests never assume WebGL. `pnpm test:e2e:graphics` renders the diagnostic scene with
SwiftShader, on the CPU, so it also works without a GPU. It prints the renderer it used, checks that
the scene animates and follows the graphics presets, and stores `scene.png`. If the browser has no WebGL 2 it fails and says so.

SwiftShader proves that the scene renders, not that it looks right or runs fast on real hardware. To
verify that, open the diagnostics page from a MacBook and check that:

1. A lit, rotating cube casts a shadow on a plane.
2. Dragging orbits the camera and scrolling zooms.
3. "Pause rotation" stops it.

Full screen, installation and TVs have [their own checklist](DISPLAY_SYSTEM.md#manual-verification).

`pnpm test:e2e:assets` does the same for the [Asset Studio](ASSET_STUDIO.md), the [art review scene](art-direction/ART_FOUNDATION.md#review-scene) and every 3D model. It starts
only the frontend, on port 5274, and needs no database. `pnpm test:blender` is described in
[ASSET_PIPELINE.md](ASSET_PIPELINE.md#tests).

`pnpm --filter @mortal-odyssey/e2e test:e2e:board` tests the [Board Sandbox](INTERACTIVE_BOARD_SANDBOX.md), on port 5275 and
without a database. Run `pnpm build` first.

`pnpm --filter @mortal-odyssey/e2e test:e2e:ui` tests the [UI foundation](ui-ux/UI_FOUNDATION.md#testing), on port 5276, without
a database or WebGL.

CI does not run graphical tests, because software rendering is slow and its timing varies there.

## Debugging

- **Backend:** in `apps/server`, `pnpm exec nest start --debug --watch --path tsconfig.dev.json`,
  then attach to port 9229. Through SSH, forward that port.
- **Frontend:** browser developer tools; source maps are served by Vite.
- **Contracts:** `curl -i localhost:5173/api/health/ready` goes through the proxy, port 3000 does
  not. Comparing both tells proxy problems from backend problems.

## Troubleshooting

| Symptom                                     | Cause and fix                                                                        |
| ------------------------------------------- | ------------------------------------------------------------------------------------ |
| `Invalid environment variables`             | The message lists them. Compare `.env` with `.env.example`                           |
| "Blocked request. This host is not allowed" | Add the hostname to `WEB_ALLOWED_HOSTS` and restart                                  |
| `ECONNREFUSED` once when `pnpm dev` starts  | Vite is ready before the backend. It recovers by itself                              |
| Backend down, frontend up                   | Look for a backend error in the `pnpm dev` output                                    |
| Database down                               | `pnpm db:up`, and check that `DATABASE_URL` matches `POSTGRES_*`                     |
| Port already in use                         | Change `WEB_PORT`, `SERVER_PORT`, or `POSTGRES_PORT` together with `DATABASE_URL`    |
| Changed credentials are rejected            | They only apply to a new volume. Restore the old values or alter the user            |
| "3D rendering is unavailable"               | Enable hardware acceleration in the browser and check `chrome://gpu`                 |
| Controller not found                        | Click the page and press a button on it. Then see `/controllers`                     |
| Full screen refused or unavailable          | The notice says why. See [DISPLAY_SYSTEM.md](DISPLAY_SYSTEM.md#browser-restrictions) |
| Old version or another application appears  | [Clear stale state](DISPLAY_SYSTEM.md#clearing-stale-state) of that origin           |
| "Install application" is disabled           | Needs HTTPS or `localhost`, a click and 30 seconds. Or use the browser's menu        |
| Problems with 3D assets or Blender          | See [ASSET_PIPELINE.md](ASSET_PIPELINE.md#troubleshooting)                           |
| `THREE.Clock` deprecation warning           | Comes from React Three Fiber. Harmless                                               |

## Version constraints

| Dependency      | Held at | Reason                                                                         |
| --------------- | ------- | ------------------------------------------------------------------------------ |
| TypeScript      | 6.0     | typescript-eslint supports `<6.1.0`                                            |
| Prisma          | 7       | Version 8 was days old when chosen and has a different client API and workflow |
| React           | 19.3    | React Three Fiber 9 supports `<19.4`                                           |
| `chokidar` peer | 5       | Override in `pnpm-workspace.yaml` for an outdated range inside `@nestjs/cli`   |
