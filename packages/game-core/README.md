# @mortal-odyssey/game-core

Contains the authoritative game rules, shared by the frontend and the backend.
So far:

- [hexagonal board](../../docs/HEX_BOARD_ENGINE.md)
- [deterministic randomness and dice](../../docs/RANDOMNESS_AND_DICE.md)
- [characters and professions](../../docs/CHARACTER_AND_PROFESSION_SYSTEM.md)
- [turns, action budgets and logical time](../../docs/TURN_AND_ACTION_SYSTEM.md)
- [inventory and resources](../../docs/INVENTORY_AND_RESOURCE_SYSTEM.md)
- [skill checks and outcomes](../../docs/SKILL_CHECK_AND_OUTCOME_SYSTEM.md)
- [status effects and recovery](../../docs/STATUS_EFFECT_SYSTEM.md)
- [crafting and construction](../../docs/CONSTRUCTION_SYSTEM.md)
- [combat](../../docs/COMBAT_SYSTEM.md)
- [gods, favor, the collective temple and divine wrath](../../docs/DIVINE_SYSTEM.md)
- [the session that joins them](../../docs/GAMEPLAY_SANDBOX_INTEGRATION.md), and
  [contracts between systems](../../docs/planning/GAMEPLAY_WAVE_2_CONTRACTS.md)
- [encounters and quests](../../docs/ENCOUNTER_AND_QUEST_SYSTEM.md)
- [the campaign that coordinates all of them](../../docs/CAMPAIGN_COORDINATOR.md)

Rules:

- No frameworks, infrastructure, browser APIs or Node.js APIs. The build compiles with
  neither DOM nor Node.js types, so using them is a type error.
- Rules live here; the data they operate on lives in `game-content`.
- Logic should be deterministic, serializable and testable without a running application.

[docs/ARCHITECTURE.md](../../docs/ARCHITECTURE.md#game-systems) shows how the systems relate and which are connected.
