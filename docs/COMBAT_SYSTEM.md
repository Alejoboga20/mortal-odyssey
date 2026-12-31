# Combat system

One combat on its own small board: who acts, where they stand, attacks, abilities, enemies and the outcome. It lives in
`packages/game-core/src/combat`, is plain TypeScript, and gives the same results in the browser and on the server.

It follows section 12 of the [Game Design Document](game-design/GAME_DESIGN_DOCUMENT.md) (GDD) and the
[contracts of Wave 2](planning/GAMEPLAY_WAVE_2_CONTRACTS.md). The [campaign coordinator](CAMPAIGN_COORDINATOR.md)
connects it with the other systems, and the [Gameplay Sandbox](GAMEPLAY_SANDBOX_II.md) plays it.

Import everything from `@mortal-odyssey/game-core`. The files inside `combat/` are internal.

## Public API

| To …                                                  | Use                                                                 |
| ----------------------------------------------------- | ------------------------------------------------------------------- |
| Check the content once                                | `createCombatCatalog(definitions)`, `combatEffectIds(catalog)`      |
| Carry out a `start-combat` request                    | `startCombat(session, request, context)`                            |
| Run a command of a player                             | `executeCombatCommand(session, state, command, authority, context)` |
| Let an enemy do one thing inside another command      | `advanceEnemy(session, state, context)`                             |
| Carry out a `change-health` request of an enemy       | `applyCombatRequest(session, state, request, context)`              |
| Notice changed conditions and health of characters    | `refreshCombat(session, state, context)`                            |
| End it without a winner                               | `withdrawFromCombat(session, state, context)`                       |
| Show what is possible                                 | `combatAbilities`, `reachableCombatTiles`, `previewCombatAbility`   |
| Show the arena as it is now, or what an enemy will do | `combatBoard(state)`, `decideForEnemy(session, state, context)`     |
| Save and restore                                      | `serializeCombat`, `deserializeCombat(data, session, catalog)`      |

Everything that changes something is a pure function that returns a `SystemTransition`: the next session, the next
`CombatState`, events and requests, or a refusal with a `reason`. Malformed data and unknown content throw instead.

`CombatContext` is what every operation needs and nothing saves:

| Field     | Contents                                                             |
| --------- | -------------------------------------------------------------------- |
| `catalog` | The checked definitions                                              |
| `rules`   | `CombatRules`: every open or provisional rule. There are no defaults |
| `session` | `SessionRules`, with `modifiersOf`                                   |
| `effects` | The `EffectProvider` of the effects system                           |

`modifiersOf` and `effects` must be projections of the same state of the effects system. Supply new ones when it changes.

## State

`CombatState` is immutable and versioned.

| Field                                | Contents                                                                 |
| ------------------------------------ | ------------------------------------------------------------------------ |
| `combatId`, `cause`                  | Those of the request                                                     |
| `arenaId`, `board`, `terrainChanges` | The arena at the beginning, and what abilities changed                   |
| `characterIds`                       | Who takes part. Nothing else about characters                            |
| `enemies`                            | Identifier, definition and health                                        |
| `positions`                          | In the arena. Overworld positions stay in the session                    |
| `turns`                              | `CombatTurns` of the [turn engine](TURN_AND_ACTION_SYSTEM.md), unchanged |
| `cooldowns`, `uses`                  | By participant or feature, and ability                                   |
| `actionCount`                        | Makes the identifiers of moves, uses and effects                         |
| `random`                             | The generator `['combat', combatId]`                                     |
| `outcome`                            | Null while it goes on                                                    |

**Health.** That of characters belongs to the session, and combat changes it only with `changeHealth`. That of enemies is
here. A defeated enemy never returns. What 0 health means for a character belongs to the effects system. Combat only
treats whoever has 0 health as downed at once, even if the provider has not heard of it yet.

## Lifecycle

```mermaid
stateDiagram-v2
  [*] --> Between: startCombat
  Between --> Awaiting: begin-round
  Awaiting --> Active: start-turn, advance-enemy
  Active --> Active: move, use-ability, advance-enemy
  Active --> Awaiting: end-turn, advance-enemy
  Active --> Between: nobody is left in the round
  Active --> Over: one side has fallen
  Over --> [*]
```

1. `startCombat` checks the request, places everyone on the spawns in the order of the request, and rolls initiative once.
   It does not suspend exploration: the coordinator does.
2. Commands are `begin-round`, `start-turn`, `move`, `use-ability`, `end-turn` and `advance-enemy`. Each raises the revision
   of the session once. `begin-round` and `advance-enemy` can be sent by any player.
3. Every operation ends by looking at who still stands. Whoever cannot go on loses eligibility, and their turn if it is
   theirs.
4. The last enemy at 0 is a `victory`. No character who is able is a `defeat`. `combat-ended` is published in that same
   transition, always last, and only once. After that every command is refused as `combat-over`.

Someone who is stunned stays in the order. Their turn starts with 0 points, so that time passes for them.

## Arena

An arena is a list of `HexTile`s, spawns, and features. Terrain definitions add what only matters in combat:

| Terrain             | Meaning                                                             |
| ------------------- | ------------------------------------------------------------------- |
| `blocksSight`       | Nothing that needs sight passes. Holes in the board do not block it |
| `cover`             | Added to the defense of whoever stands there                        |
| `effectsOnEntering` | Requested for whoever enters, by walking or by being pushed         |
| `endsMovement`      | A way can end there, but not lead through it                        |

- Movement takes a destination and finds the cheapest way. One hexagon holds one participant. Whether allies and enemies
  can be passed is a rule. A downed character still occupies a hexagon. Defeated and incapacitated ones do not.
- Everyone has the size of one hexagon.
- A **feature**, such as a brazier, offers an ability to whoever is next to it. Its range begins at the feature.

## Abilities

Attacks, techniques, shields, sprinting and braziers are all `CombatAbilityDefinition`s: data, without code of their own.

| Part                                                     | Says                                                                             |
| -------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `cost`, `consumes`                                       | Points, and items from the inventory                                             |
| `cooldownRounds`, `usesPerCombat`                        | When it can be used again. The round of its use is the first of the cooldown     |
| `targeting`                                              | Mode, range, sight, area (`single`, `radius`, `line`), and who in it is affected |
| `resolution`                                             | `automatic`, `attack` against defense, or `check` of a character                 |
| `damage`, `healing`                                      | Dice, and an attribute whose modifier is added                                   |
| `effectsOnTarget`, `effectsOnActor`, `removesFromTarget` | Requests to the effects system                                                   |
| `displacement`, `terrain`, `grants`                      | Pushing and pulling, changing hexagons, more points in this turn                 |
| `stabilizes`                                             | Reports `stabilization-attempted`                                                |

A character has the abilities of their equipped items, of the techniques for which the character system calls them
eligible, and the universal ones. An enemy has those of its definition. Weapons are keyed by `itemId`, so items know
nothing about combat, and anyone can use any weapon.

**Friendly fire** exists only where `targeting.affects.allies` allows it. `previewCombatAbility` returns the hexagons,
affected enemies and allies, those in the area who are spared, the cost, the chances, and why it would be refused. It
uses the same code as the real use, and rolls nothing.

**Interactions** say how an effect and a type of damage influence each other, for example fire on something flammable.
They are one list for all abilities. Use them only for what `CharacterModifier`s cannot say: modifiers of effects are
applied already, and would count twice.

## Attacks and damage

Everything is checked before anything is rolled, in this order: the combat goes on; the player controls the character;
it is their turn; they can act; they have the ability, and it is ready; target, range and sight; points and items.

```text
hit     = D20 + attribute modifier + skill + accuracy + interactions  >=  defense + cover
damage  = dice + attribute modifier, changed by percentages and armor, at least the minimum
```

- Each target in an area gets its own rolls. A miss rolls no damage.
- A critical hit rolls the dice again as many times as the rules say. The attribute counts once.
- Percentages are those of the target and of interactions. A single 0 is an immunity, and the only way to 0 damage.
- The numbers of characters come from `characterStatistics`, which includes equipment and effects. Those of enemies are in
  their definition, plus `effects(subject).modifiers`.
- An ability with a `check` is one `resolveCheck`, with the generator of the session. It is not an attack.
- Whoever falls gets no further effects from the same use.

## Enemies

`advanceEnemy` does one thing: start the turn, move, use an ability, or end the turn. Only one, because the effects system
has to carry out its requests before the next decision. It uses no random numbers to decide.

1. It judges every ready ability, from every hexagon within reach, on every target, with the plan that players get.
2. The score adds expected damage, the chance to defeat, new effects and healing, and subtracts damage to its own side.
   The weights are in the definition of the enemy.
3. The highest score above 0 wins. Ties go to the shortest way, then the first ability in its list, then the canonical
   order of hexagons.
4. If nothing scores, it approaches the nearest or weakest character. If it is close enough or stuck, it ends the turn.

It does not plan ahead, avoid harmful terrain, or use features.

## Events and requests

Returned events are, in order of what happened: the `TurnEvent`s of the turn engine unchanged; those of the session
(`health-changed`, `check-resolved`, `cost-paid`); those of `CombatOwnEvent`; and `combat-ended`.

Combat sends `apply-effect` and `remove-effects`, and never applies an effect itself. The cause is
`{ system: 'combat', id: useId }`, where `useId` is `combatId:n`. Effects are `combatId:n:m`. For this, a `combatId` can have
at most 80 characters.

## Saving

`serializeCombat` gives JSON data with a `version`. `deserializeCombat` needs the restored session and the catalog. It
checks identifiers, positions, turns, eligibility, cooldowns, generator and outcome, and rolls nothing.

## Coordinator

The [campaign coordinator](CAMPAIGN_COORDINATOR.md) does this. The example shows the idea. It keeps all new states together, or none.

```ts
const suspended = suspendSession(session, request.combatId);
if (!suspended.ok) return suspended;
let result = startCombat(suspended.session, request, contextOf(effects));

// For every command:
result = executeCombatCommand(session, combat, command, authority, contextOf(effects));
if (!result.ok) return result;
// 1. Carry out result.requests in the effects system, then let it react to result.events.
// 2. Its change-health requests: characters with applySessionRequest, enemies with applyCombatRequest.
// 3. For stabilization-attempted, call its recovery.
// 4. Look at who stands now, with the new projection. This can end the combat.
result = refreshCombat(nextSession, nextCombat, contextOf(nextEffects));
// 5. On combat-ended: effects of the combat end, encounters decide about rewards, resumeSession.
```

- Repeat steps 1 to 4 for everything that returns events or requests. `refreshCombat` without changes returns no events.
- Compare `combatEffectIds(catalog)` with the content of the effects system when loading.
- Enemies act with the command `advance-enemy`, or with `advanceEnemy` inside a command that is already running.

## Content

`packages/game-content/src/combat`. All numbers are provisional.

| Export                     | Contents                                                                                     |
| -------------------------- | -------------------------------------------------------------------------------------------- |
| `COMBAT_DEFINITIONS`       | Everything for `createCombatCatalog`                                                         |
| `PROVISIONAL_COMBAT_RULES` | One value for every rule below                                                               |
| `ITEMS`                    | Bronze sword, spear, bow, round shield and tome as items, shared with the other content      |
| `COMBAT_EFFECTS`           | `burning`, `confused`, `flammable`, `protected`: names of definitions in the effects content |

Techniques: Hoplite Formation, Existential Crisis, Improvised Defense, Divine Judgment and Man Overboard. The bandit, the
Minotaur, the brazier and the clearing are diagnostic, and not the design of any encounter.

## Open rules

Decided by nobody. The engine takes them as configuration, and the content has a provisional value.

| Topic                                    | Where                       | Provisional value                                          |
| ---------------------------------------- | --------------------------- | ---------------------------------------------------------- |
| Ties of initiative                       | `initiative.ties`           | Highest modifier, then the order of the request            |
| Budgets, critical rolls, minimum damage  | `turns`, `attack`, `damage` | 3 and 2 points; 1 misses, 20 doubles the dice; 1 (all GDD) |
| Armor                                    | `damage`                    | Each point takes away 1, physical only, after percentages  |
| Combining resistances                    | `damage.percentages`        | Multiplied, rounded down                                   |
| Passing others                           | `movement`                  | Allies yes, enemies no                                     |
| Line of sight                            | `sight`, terrain, abilities | Terrain blocks it, participants do not                     |
| Cover                                    | `cover`, terrain            | Of the hexagon of the target, against ranged attacks       |
| All fall at once                         | `mutualDefeat`              | Victory                                                    |
| Arena sizes, spawns                      | Arena definitions           | Radius 3                                                   |
| Attributes and skills of attacks, damage | Abilities                   | The GDD's affinity, also added to the damage               |
| Improvised strike, raising a shield      | Abilities                   | Invented                                                   |

Fixed by the engine for now, because the smallest version needs an answer:

- A cooldown counts completed rounds, including the one in which the ability was used.
- The combat is lost as soon as no character is able, even if one of them is only downed.
- Downed characters cannot be attacked or healed.
- A line ends at the chosen hexagon, and walls do not shield anyone inside an area.

Not implemented, because the design has not decided them:

- **Late joining:** the order of turns is fixed at the beginning.
- **Invitations and consent:** the request already names the participants.
- **Retreat:** `withdrawFromCombat` exists, but no command of a player calls it.
- **Opportunity attacks, disengaging, reactions:** moving away from an enemy has no consequence.
- **World time during a combat:** combat never touches the world clock.

## Known limitations

- `CharacterModifier` has no target for attack rolls, damage or resistances. An effect or blessing can only change them
  through attributes and skills, or through an interaction here. The GDD's temple of Ares (more physical damage) needs one.
- Attributes of enemies change their rolls, but not their defense, health or initiative, which are fixed numbers.
- Slowing someone in the middle of their turn only shows in the next one.
- Terrain has an effect when it is entered, not while someone stays there.
- Displacement moves the target, never whoever uses the ability.

## Tests

```bash
pnpm --filter @mortal-odyssey/game-core exec vitest run tests/combat
pnpm --filter @mortal-odyssey/game-content exec vitest run tests/combat
```

The first uses invented numbers and the fixtures of the contracts. The second plays whole combats with the real
characters, items and content.
