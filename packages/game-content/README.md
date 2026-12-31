# @mortal-odyssey/game-content

Contains declarative game definitions. So far:

- [professions, skills and character rules](../../docs/CHARACTER_AND_PROFESSION_SYSTEM.md). All
  numbers are provisional.
- [reference recipes and buildings](../../docs/CONSTRUCTION_SYSTEM.md). All numbers are provisional.
- [combat abilities, equipment, rules and diagnostic enemies](../../docs/COMBAT_SYSTEM.md#content).
- [gods and their effects](../../docs/DIVINE_SYSTEM.md#content). All numbers are
  provisional.
- [reference encounters and quests](../../docs/ENCOUNTER_AND_QUEST_SYSTEM.md), which show what the
  engine can do. Not a campaign, and all numbers are provisional.
- [provisional policies and the diagnostic campaign](../../docs/CAMPAIGN_COORDINATOR.md#policies) of the Gameplay
  Sandbox. Not a campaign for players.

Rules:

- Data only. Behaviour belongs in `game-core`.
- May depend on `game-core`, and only when it needs its types. Never the reverse.
- Do not add definitions without an explicit product requirement.
