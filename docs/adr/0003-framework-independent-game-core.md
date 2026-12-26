# 3. Framework-independent game core

Status: accepted (2026-12-26)

## Context

The server will decide outcomes and the client may preview them, so both need the same rules. Rules
tied to a framework are hard to test and to reuse.

## Decision

Rules live in `game-core`, which depends on no framework, infrastructure or platform API. Definitions
live separately in `game-content`.

## Consequences

- Rules can be tested without a browser, server or database.
- Time, randomness and I/O must be passed in.
- The build has neither DOM nor Node.js types, so violations fail to compile.
