# @mortal-odyssey/game-core

Will contain the authoritative game rules, shared by the frontend and the backend.
So far it holds foundations:

- [hexagonal board](../../docs/HEX_BOARD_ENGINE.md)
- [deterministic randomness and dice](../../docs/RANDOMNESS_AND_DICE.md)
- [turns, action budgets and logical time](../../docs/TURN_AND_ACTION_SYSTEM.md)

Rules:

- No frameworks, infrastructure, browser APIs or Node.js APIs. The build compiles with
  neither DOM nor Node.js types, so using them is a type error.
- Rules live here; the data they operate on lives in `game-content`.
- Logic should be deterministic, serializable and testable without a running application.

Intended (not implemented) concepts are described in
[docs/ARCHITECTURE.md](../../docs/ARCHITECTURE.md#future-deterministic-game-engine).
