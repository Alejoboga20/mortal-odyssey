# @mortal-odyssey/game-content

Will contain declarative game definitions: professions, creatures, items, campaigns,
abilities and encounters. Currently empty by design.

Rules:

- Data only. Behaviour belongs in `game-core`.
- May depend on `game-core`, and only when it needs its types. Never the reverse.
- Do not add definitions without an explicit product requirement.
