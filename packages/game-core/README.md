# @mortal-odyssey/game-core

Will contain the authoritative game rules, shared by the frontend and the backend. It has no rules
yet, only the logical board they will use: see
[docs/HEX_BOARD_ENGINE.md](../../docs/HEX_BOARD_ENGINE.md).

Rules:

- No frameworks, infrastructure, browser APIs or Node.js APIs. The build compiles with
  neither DOM nor Node.js types, so using them is a type error.
- Rules live here; the data they operate on lives in `game-content`.
- Logic should be deterministic, serializable and testable without a running application.

Intended (not implemented) concepts are described in
[docs/ARCHITECTURE.md](../../docs/ARCHITECTURE.md#future-deterministic-game-engine).
