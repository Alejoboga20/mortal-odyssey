# 5. Server-authoritative multiplayer

Status: accepted as a direction, not implemented (2026-12-26)

## Context

Online cooperative play is planned. Clients can be modified, disconnected or out of date.

## Decision

The server will own the game state. Clients will send commands and render the results. Socket.IO is the
transport. Only a technical ping exists today.

## Consequences

- One source of truth, simpler reconnection, and no trust in clients.
- Actions wait for a round trip, which is acceptable in a turn-based game.
- Online play needs a running server. How single-player and local play use it is undecided.
