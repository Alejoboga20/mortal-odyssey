# 13. One session for exploration, and contracts between systems

Status: proposed (2026-12-28)

## Context

Characters, turns, inventories, skill checks and the board were developed separately. Playing needs one state that
joins them, and commands that touch several of them at once. Five more systems will be developed in parallel: combat,
crafting and construction, encounters and quests, status effects, and mythology. [ADR 12](0012-integration-sandbox.md) did not introduce a
game state because its parts were undefined. They exist now.

## Decision

- `game-core/session` holds `GameSession`: the states of the modules that own them, plus positions, item caches, traversal
  changes and generator states, which lie between modules. It is not a state of the whole game.
- A command is plain data. `executeSessionCommand` returns a new session and events, or a refusal and nothing else. It
  is made of steps that never mutate, so a refusal at any step leaves the given session as it was.
- Generators are stored as data. A step restores one and keeps its new state only in its own result.
- Commands name the revision of the session that they were made for, so a repeated one is refused.
- `game-core/integration` holds what systems tell each other: requests, which can be refused, and events, which are
  facts. It has types and one validator, and no behaviour.
- Dependencies go one way: modules, then `integration`, then `session`, then further systems. These do not import each
  other. Their state lies beside the session, and a coordinator joins them.
- Diagnostic content, costs and interactions stay in the sandbox.

Rejected: an event bus and event sourcing, because functions that return events are enough; a global `GameState` with
empty places for future systems, because their shapes would be invented; and an effect language, because the design has
not decided how effects behave.

## Consequences

- The session can run on the server unchanged. Sending it, authenticating players and storing it are still to be designed.
- Every system that changes a character, an item or the overworld uses the steps of the session.
- Nobody owns the composition of several systems yet. It is a task after they exist, described in
  [the contracts](../planning/GAMEPLAY_WAVE_2_CONTRACTS.md#recommended-branch-boundaries).
- The rules of movement and the budgets of the old sandbox were removed.
