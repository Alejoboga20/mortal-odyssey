# 12. One board contract, and a sandbox apart from the rules

Status: proposed (2026-12-27)

## Context

The board engine, the board renderer and the dice were developed separately. The renderer had its own copy of
the board types and of the hexagon mathematics, and the Board Sandbox showed paths and exploration written by hand.
The next step, gameplay, needs them to work together, but no rules exist yet.

## Decision

- `game-core` owns the board's types, identifiers, directions and world positions. The renderer imports them. It
  still receives plain views and calculates no paths, reachability or exploration.
- Unknown tiles reach the renderer as coordinates without data, together with the extent of the whole board.
- The Board Sandbox connects the systems in `apps/web/src/diagnostics/board`: pure modules for the party, movement
  and dice, and one Zustand store that coordinates them. Its rules stay there and do not enter `game-core`.
- Local human players are the slots of the input system. Characters are separate, and ownership is a map from
  character to slot.

A `GameState` in `game-core` was not introduced: turns, actions and characters are undefined, so its shape would be
invented.

## Consequences

- A change of the engine's view types is a compile error in the renderer.
- Drawing fog reveals the outline of the board. If that must be secret, the renderer has to draw nothing there.
- The sandbox's rules will be replaced, not promoted, when real ones exist.
