# 7. Client-side input system with semantic actions

Status: accepted (2026-12-26)

## Context

Three or four people must be able to play at one screen, each with a controller, in a browser. Browsers
describe controllers by button and axis indexes, reuse device indexes and give equal controllers
equal names.

## Decision

A module inside `apps/web`, built on the native Gamepad API, turns devices into semantic actions per
local player. It polls in its own animation-frame loop and is independent of React and of the
rendering loop. Controllers join explicitly by pressing a button, also after reconnecting. Assignments
live in memory.

No library was added: the native API covers the requirements. No package was created, because only
the web application can use browser input.

## Consequences

- Gameplay and interface code never depends on a physical device, and new bindings do not affect it.
- Per-frame input never enters React state. Consumers poll or subscribe.
- Someone whose controller disconnects must press a button to return, but nobody takes another
  player's place because of a reused index.
- Controllers without a standard mapping only offer raw input until a mapping is written for them.
- Remote players need HTTPS or an SSH tunnel for dependable controller access.
