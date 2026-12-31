# Gameplay Wave 2: contracts between systems

Five systems will be implemented in parallel, each by its own agent on its own branch:

|     | System                    | Directory in `packages/game-core/src` | `GameSystem`   |
| --- | ------------------------- | ------------------------------------- | -------------- |
| A   | Combat                    | `combat/`                             | `combat`       |
| B   | Crafting & Construction   | `construction/`                       | `construction` |
| C   | Encounters & Quests       | `encounters/`                         | `encounters`   |
| D   | Status Effects & Recovery | `effects/`                            | `effects`      |
| E   | Mythology & Divine        | `divine/`                             | `divine`       |

This document says who owns what and how they talk. It adds no rules to the
[Game Design Document](../game-design/GAME_DESIGN_DOCUMENT.md) (GDD). All five exist now, and the
[campaign coordinator](../CAMPAIGN_COORDINATOR.md) joins them. Where this plan and that document differ, that document is right.

**Implemented and tested:** everything under "Public contracts" and "Existing APIs", the five systems and the coordinator.
The sections about branches describe how the wave was built.

## Rules for every system

1. Import the modules, `integration` and `session`. **Never import another Wave 2 system**, not even its types.
2. Keep your state apart. Do not add fields to `GameSession`, and do not copy what it owns.
3. A command or reaction is a pure function that returns a `SystemTransition`: next session, next state, events, requests.
4. Change characters, items and the overworld only with the steps of the session.
5. Ask others with a request. Tell others with an event. If neither exists for your case, stop and report it.
6. Definitions go to `game-content` as data. Invented numbers are marked provisional.
7. Provide `serialize…` and `deserialize…` with a version for your state, and validate what you restore.

## Dependency graph

```mermaid
flowchart BT
  integration --> modules[board, characters, dice, inventory,<br/>random, skill-checks, turns]
  session --> integration
  session --> modules
  combat[A combat] --> session
  construction[B construction] --> session
  encounters[C encounters] --> session
  effects[D effects] --> session
  divine[E divine] --> session
  campaign[Campaign coordinator] --> combat & construction & encounters & effects & divine
```

Arrows are imports. At run time, messages travel through whoever coordinates:

```mermaid
flowchart LR
  C[C encounters] -->|start-combat| A[A combat]
  A -->|combat-ended| C
  A -->|apply-effect, remove-effects| D[D effects]
  C -->|apply-effect, remove-effects| D
  E[E divine] -->|apply-effect, remove-effects| D
  D -->|change-health of enemies| A
  D -->|change-health of characters| S[session]
  B[B construction] -->|building-completed, building-demolished| E
  B -->|building-completed, building-demolished| C
  B -->|change-traversal| S
  E -->|change-traversal, end-traversal-changes| S
  C -->|quest-milestone-reached| E
```

## Module ownership

| Concept                                                                                                 | Owner     | Others                               |
| ------------------------------------------------------------------------------------------------------- | --------- | ------------------------------------ |
| Party, health, level, ownership, positions, caches, overworld                                           | Session   | Change them with its steps           |
| Turn order, budgets, clocks                                                                             | Turns     | A has its own `CombatTurns`          |
| Items, equipment, Drachmas, storage                                                                     | Inventory | Through the session                  |
| Arena, placement, enemies and their health, attacks, damage, cooldowns, enemy behaviour, combat outcome | A         |                                      |
| Recipes, projects, costs, quality, buildings and their levels                                           | B         | Follow its events                    |
| Encounter and quest definitions, choices, requirements, progress, rewards that are due                  | C         |                                      |
| Effect instances, durations, stacking, conditions, injuries, fatigue, rest, stabilization               | D         | Send requests, read `SubjectEffects` |
| Patrons, favor, offerings, interventions, temple allegiance, blessings, wrath                           | E         |                                      |

Where two could claim something:

- **Health.** Numbers of characters belong to the session, those of enemies to A. What 0 health means for a character
  belongs to D. An enemy at 0 is defeated, which A decides.
- **Damage.** A calculates attack damage, armor and resistance. D calculates periodic damage, and its amount is final.
- **Stabilizing in combat.** D owns the rule and its operation. In combat, A only charges the action points and checks
  range; the coordinator calls D.
- **Temple.** B builds and demolishes it, and enforces one temple. E knows which god it belongs to, from `definitionId`,
  and decides blessing and wrath. Collective approval comes before B's command, and belongs to the coordinator.
- **Field structures.** B asks to open the way. It does not write to the board.
- **Checks.** Everyone uses `resolveCheck`. Nobody adds up modifiers.
- **Rewards.** Whoever completes something decides that a reward is due, once. `deliverReward` hands it over. Loot of a
  combat is C's when C asked for the combat.

## Public contracts

All are exported by `@mortal-odyssey/game-core`, from `integration/types.ts` unless noted. They are plain JSON-compatible
data. `parseIntegrationMessage(data)` validates any request or event, returns a copy without unknown fields and throws
`RangeError`. Use it for content, saved data and tests, not for every call.

### Identifiers

Strings that match `[A-Za-z0-9][A-Za-z0-9._:-]{0,99}`, chosen by the caller, stable and never random. Derive them:
`encounter.id + ':' + n`. Reuse `CharacterId`, `HumanPlayerId`, `TurnParticipantId` and item `instanceId`.

`Cause` is `{ system, id }`: what made something happen. It is how a system later finds or undoes what it asked for.
`isSameCause` compares two.

### Requests

Something that somebody wants. It can be refused, and then the whole command is.

| Request                 | Sent by    | Carried out by                   | Fields                                                     |
| ----------------------- | ---------- | -------------------------------- | ---------------------------------------------------------- |
| `apply-effect`          | A, B, C, E | D                                | `effectId`, `definitionId`, `subject`, `cause`, `duration` |
| `remove-effects`        | A, C, E    | D                                | `select` by effect, cause or definition; `cause`           |
| `change-health`         | D, C, E    | Session (character) or A (enemy) | `subject`, `amount`, `cause`                               |
| `start-combat`          | C          | A                                | `combatId`, `cause`, `characterIds`, `enemies`, `arenaId`  |
| `change-traversal`      | B, E, C    | Session                          | `changeId`, `cause`, `coordinates`, `effect`, `rounds`     |
| `end-traversal-changes` | B, E, C    | Session                          | `cause`                                                    |

- `effectId` becomes the identifier of the instance. Asking twice with the same one must not count twice.
- `subject` is a character, or an enemy with its `combatId`.
- `duration` is `{ clock, rounds }` from now, or `null` until removed. `rounds` of `change-traversal` are of the world clock.
- `remove-effects` that finds nothing succeeds.
- Traversal effects are `open`, `block` and `cost`. A tile can be entered if it or any change opens it and none blocks it.
  Costs add up and stop at 0. The order never matters, so a storm can block a bridge without either knowing the other.
- `applySessionRequest(session, request, rules)` carries out those of the session.

There is no request for items: pay with `payItemCost` and hand over with `deliverReward`.

### Events

Facts. Nobody can refuse them, and only the owner publishes them.

| Event                     | Owner | For            | Fields                                                                                      |
| ------------------------- | ----- | -------------- | ------------------------------------------------------------------------------------------- |
| `combat-ended`            | A     | C, D, E        | `combatId`, `cause` of the request, `outcome`, `rounds`, `characterIds`, `defeatedEnemyIds` |
| `building-completed`      | B     | E, C           | `buildingId`, `definitionId`, `place`, `level`                                              |
| `building-demolished`     | B     | E, C           | `buildingId`, `definitionId`, `place`                                                       |
| `quest-milestone-reached` | C     | E, coordinator | `questId`, `milestoneId`, `line`, `characterIds`                                            |

- The session publishes `party-level-raised` and `character-relocated` for steps that only the coordinator takes.
- An upgrade is `building-completed` with a higher `level`. `place` is a site of the settlement or a tile.
- `combat-ended` has no conditions of characters: D already knows them.
- A milestone with `line: 'main'` makes the coordinator call `raisePartyLevel` with `milestoneId`. Side quests never do.
- The session's own events are `SessionEvent`, which includes every `TurnEvent`. `health-changed`, `clock-advanced`,
  `round-completed` and `character-moved` matter most to others.

An event that only concerns your own system is your own type. Do not add it to `integration`.

### Projections

What a system answers when asked. Always calculated, never stored by the reader.

| Type                         | From    | For      | Contents                                                                                      |
| ---------------------------- | ------- | -------- | --------------------------------------------------------------------------------------------- |
| `EffectProvider`             | D       | A, C     | `(subject) => SubjectEffects`: `condition`, `canAct`, `canMove`, `modifiers`, `definitionIds` |
| `ModifierProvider` (session) | D, E    | Session  | `(characterId) => CharacterModifier[]`                                                        |
| `characterStatistics`        | Session | Everyone | All numbers of a character, with every modifier                                               |
| `currentBoard`, `worldClock` | Session | Everyone | The overworld and its time                                                                    |

`CharacterCondition` is `able`, `downed` or `incapacitated`.

What a system needs from another beyond this is a plain parameter of its own function, supplied by the coordinator. For
example, B takes `facilities: readonly string[]` if a recipe needs a forge, and C takes the identifiers of finished
buildings if a quest needs one. The parameter's owner is the system that reads it.

### Results

`SystemTransition<State, Event, Refusal>` (from `session/types.ts`):

```ts
type SystemTransition<State, Event, Refusal = SessionRefusal> =
  | {
      ok: true;
      session: GameSession;
      state: State;
      events: readonly Event[]; // in order
      requests: readonly IntegrationRequest[];
    }
  | Refusal; // { ok: false, reason: … }
```

A refusal is a value with a kebab-case `reason`. Malformed input throws `RangeError`. Add your own reasons to a union with
`SessionRefusal`, as `DiagnosticRefusal` in the sandbox does.

`RewardDelivery` says what was accepted, what remains, and in which cache it waits.

## Existing APIs

| To …                                      | Use                                                                                                 |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Run a player's command once               | `runCommand(session, { playerId, expectedRevision }, step)`                                         |
| Check control and turn, and charge points | `payForAction`. Only while exploring                                                                |
| Join several steps                        | `runSteps(session, …steps)`                                                                         |
| Make a character's check                  | `resolveCheck`; chances: `calculateOutcomeProbabilities(checkSpecification(…))`                     |
| Make any other check                      | `resolveSkillCheck` with your own generator                                                         |
| Pay items or Drachmas                     | `payItemCost`, from the inventory or, at the settlement, the storage                                |
| Hand over a reward                        | `deliverReward`. What does not fit waits on the tile                                                |
| Damage or heal a character                | `changeHealth`                                                                                      |
| Reveal tiles                              | `revealTiles`                                                                                       |
| Put exploration on hold                   | `suspendSession`, `resumeSession`                                                                   |
| Take turns in combat                      | `createCombatTurns`, `startCombatTurn`, `spendPoints`, `changeBudgets`, `endTurn`, `setEligibility` |
| Measure time                              | `startDuration(clock, rounds)`, `remainingRounds(duration, clock)`                                  |
| Arenas, ranges, areas, ways               | `createHexBoard`, `hexDistance`, `hexesInRadius`, `findPath`, `findReachableTiles`                  |
| Raise the level                           | `raisePartyLevel`. Only the coordinator                                                             |
| Change who has turns while exploring      | `setSessionEligibility`. Only the coordinator                                                       |
| Move somebody without a way               | `relocateCharacter`. Only the coordinator                                                           |
| Let the world clock run without a round   | `passWorldRounds`. Only the coordinator                                                             |
| Roll                                      | `createRandomStream(seed, path)`, `restoreRandom`, `rollDice`                                       |

`runCommand` raises the revision. Call it once per player command, never inside a step.

## Modifiers

Everything that changes a number of a character is a `CharacterModifier { id, source, target, value }`.

| Source                                            | Supplied by                             |
| ------------------------------------------------- | --------------------------------------- |
| `equipment`                                       | The session, from the inventory         |
| `status-effect`, `injury`, `fatigue`              | D                                       |
| `divine-favor`, `temple-blessing`, `divine-wrath` | See below                               |
| `technique`                                       | A                                       |
| `environment`                                     | Whoever makes the check, as `situation` |

**Permanent consequences of a state** that E owns (favor thresholds, the current temple) are E's own modifiers through a
`ModifierProvider`. **Anything with a duration** (a wrath, an intervention) is an effect: E sends `apply-effect`, and D
supplies its modifiers with the source that the effect's definition names. So nothing is counted twice.

- The coordinator joins the lists of D and E into `rules.modifiersOf`. Identifiers must be unique across both: start them
  with the system, such as `divine:favor:…`. `characterStatistics` throws when one repeats.
- Never add equipment, and never add a modifier to a result of `characterStatistics` or `checkSpecification`.
- Multipliers, such as cheaper crafting, are not `CharacterModifier`s. The system that owns the cost takes them as a
  parameter.

## Time

| Clock    | Advances                                 | Owner   | For                                      |
| -------- | ---------------------------------------- | ------- | ---------------------------------------- |
| `world`  | When a round of exploration is completed | Session | Wrath, traversal changes, missions, rest |
| `combat` | When a round of one combat is completed  | A       | Cooldowns, effects in combat             |

- Store a `RoundDuration` and ask `remainingRounds`. Do not count down.
- The world clock stands still while exploration is suspended. How a combat moves it is open. `advanceWorldClock` exists
  for whoever decides it.
- Effects with the `combat` clock end with the combat: D removes them on `combat-ended`.
- An effect with the `world` clock on a character stays during a combat, and does not get shorter in it.
- Turn-based timing inside a round (at the start or end of a turn) is open, and belongs to D. D follows `turn-started`
  and `turn-ended` with the context `combat`, so A must return the `TurnEvent`s of its combat unchanged.

## Randomness

One generator per system, created with `createRandomStream(session.seed, [system, …])` and kept serialized in that
system's state: `['combat', combatId]`, `['construction']`. Character checks use the one of the session. Restore, roll, and
keep the new state only in the result. Do not use another system's generator.

## Atomicity

- The coordinator runs a command, then its requests in order, then the reactions to its events, and their requests. It
  keeps everything or nothing.
- Validate completely before you roll. After a roll, nothing of your own command should be refused.
- Requests can still fail, for example for an unknown definition. That is a mistake of content: throw, do not refuse.
- Return a request once. Do not also apply it.
- A reaction to an event must not publish the event it reacts to. Chains end because of this.

```ts
// What a coordinator does. Example, not part of the package.
const result = demolish(construction, session, command, rules);
if (!result.ok) return result;
const [demolished] = result.events; // building-demolished
const wrath = reactToBuilding(divine, result.session, demolished); // apply-effect, change-traversal
```

## Integration examples

**An ambush (C, A, D).** C's choice returns `start-combat` with `cause: { system: 'encounters', id }`. The coordinator calls
`suspendSession(session, combatId)`, and A creates the arena, `CombatTurns` and enemies. An attack returns `apply-effect` for
an enemy. At the end A returns `combat-ended`, the coordinator calls `resumeSession`, D removes effects of that combat, and C
recognizes its cause and calls `deliverReward`.

**A bridge (B, session).** B's command charges with `payForAction` and `payItemCost`, rolls with `resolveCheck`, and returns
`building-completed` with a field place and `change-traversal` with `open` and `rounds: null`.

**Another temple (B, E, D, session).** B returns `building-demolished`. E drops the blessing, and returns `apply-effect` for four
characters and perhaps `change-traversal`, all with one cause. An appeasement later ends them with that cause. A new temple is a
new `building-completed`, and leaves the wrath alone, as the GDD's working policy says.

**Poison while exploring (D, session).** On `clock-advanced`, D returns `change-health` with a negative amount. The session
reports `health-changed`. At 0, D changes the condition to `downed`, and the coordinator calls `setEligibility`.

## Fixtures

`packages/game-core/tests/integration/fixtures.ts`. **Test data, never exported by the package.** Import it only in tests.

| For | Use                                                                                         |
| --- | ------------------------------------------------------------------------------------------- |
| A   | `startCombatRequest`, `createTestArena()`, `createTestEffects(table)` in place of D         |
| B   | `materials`, `checkWithRoll(naturalRoll)`, `partialReward`                                  |
| C   | `combatEnded`, `checkWithRoll`, `partialReward`, `templeCompleted`                          |
| D   | `applyEffect`, `removeEffects`, `combatEnded`, `burning` as an example of what it returns   |
| E   | `templeCompleted`, `templeDemolished`, `sideMilestone`, `storm`, `createTestEffects(table)` |

`createTestEffects` remembers requests and answers with modifiers from a table. It has no time, stacking or conditions, and
throws for unknown definitions. `tests/session/helpers.ts` has a small session. `contracts.test.ts` shows each system using
them. Add fixtures of your own system in your own directory.

## Recommended branch boundaries

| Branch              | Creates                                                                    | Does not touch                         |
| ------------------- | -------------------------------------------------------------------------- | -------------------------------------- |
| `feat/combat`       | `src/combat`, `tests/combat`, `docs/COMBAT_SYSTEM.md`                      | Exploration commands, enemies' effects |
| `feat/construction` | `src/construction`, `tests/construction`, `docs/CONSTRUCTION_SYSTEM.md`    | Divine consequences, board             |
| `feat/encounters`   | `src/encounters`, `tests/encounters`, `docs/ENCOUNTER_AND_QUEST_SYSTEM.md` | Combat, inventory                      |
| `feat/effects`      | `src/effects`, `tests/effects`, `docs/STATUS_EFFECT_SYSTEM.md`             | Attack damage, patrons                 |
| `feat/divine`       | `src/divine`, `tests/divine`, `docs/DIVINE_SYSTEM.md`                      | Building rules, effect engine          |

Each adds one `export *` line to `src/index.ts` and one line to the README of `game-core`. `src/integration` and
`src/session` are frozen during the wave: report what is missing, and one person changes it for everyone.

All five can start at once. Merge D first, because A and E can then replace the test adapter, then B, A, E and C. The
**campaign coordinator** and its place in the sandbox are a separate task after that: it holds the session and the five
states, routes requests and events, and saves them together.

## Required integration tests

Within each branch, with fixtures:

1. Every returned request and event passes `parseIntegrationMessage` unchanged.
2. A refusal returns no state, and no generator advances.
3. Saving, restoring and continuing gives the same results as continuing.
4. The same seed and commands give the same results.

For the coordinator, all in `packages/game-content/tests/campaign`:

5. Ambush: exploration is suspended, the combat ends, exploration continues as it was, and the reward arrives once.
6. Demolition: the blessing goes, the wrath comes and expires, and a new temple does not end it.
7. A storm blocks a bridge, and the bridge is open again afterwards.
8. A blessing, an effect and a sword are each counted once in a check and in an attack.
9. Poison brings a character to 0: `downed`, not eligible, and recovery makes them eligible.
10. A refused request discards the whole command, over all systems.

## Potential conflicts

| Risk                                                        | Prevention                                                              |
| ----------------------------------------------------------- | ----------------------------------------------------------------------- |
| `src/index.ts`, READMEs                                     | One line each                                                           |
| Exported names collide, because everything shares one index | Start general names with the system: `CombatRules`, not `Rules`         |
| `CHARACTER_RULES`, `TECHNIQUES` in `game-content`           | A may extend techniques. Nobody else changes these files                |
| A new item definition field, such as weapon damage          | A keeps weapon data by `itemId` in its own content. The item type stays |
| Two systems raise the revision                              | Only `runCommand` does, once                                            |
| A copies positions into the arena                           | Arena positions are A's. Overworld positions stay in the session        |
| D and A both reduce health                                  | A calls `changeHealth` for attacks. D only sends `change-health`        |
| Effects are applied by D and again as E's modifiers         | With a duration: D. Without: E                                          |

## Open design decisions

The GDD has not decided these. Take them as configuration without a default, or use a value marked provisional, and list it.

| Decision                                                                                        | Concerns |
| ----------------------------------------------------------------------------------------------- | -------- |
| Invitation radius, consent, joining a running combat, retreat                                   | A, C     |
| How combat time moves the world clock; how rounds become days                                   | A, C, D  |
| Initiative ties, line of sight, cover, occupancy, opportunity attacks, damage and armor formula | A        |
| Exploration of others while some fight. The session suspends everyone                           | A, C     |
| Stacking, ticks, immunity, priority of removal                                                  | D        |
| How long downed lasts, revival health, cost of rescue, fatigue formula                          | D        |
| Whether 0 health while exploring is the same `downed`                                           | D        |
| Costs, material loss, quality, building time, upgrade levels                                    | B        |
| Who may spend shared resources; who approves a demolition, and how                              | B, E     |
| Recovery when an essential construction fails                                                   | B, C     |
| Repeatability, frequency and deadlines of encounters; how long overflow stays                   | C        |
| Favor thresholds, changing patrons, duration and stacking of wrath, appeasement                 | E        |
| Whether action points are needed for items; consent to gifts                                    | Session  |
