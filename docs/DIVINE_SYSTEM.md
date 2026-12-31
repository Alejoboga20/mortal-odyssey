# Mythology and divine system

Patrons, favor, offerings, interventions, the collective temple, wrath and appeasement. The rules are in
`packages/game-core/src/divine`, and the gods are data in `packages/game-content/src/divine`. The design is section 13 of
the [Game Design Document](game-design/GAME_DESIGN_DOCUMENT.md) (GDD). The boundaries with other systems are in the
[contracts](planning/GAMEPLAY_WAVE_2_CONTRACTS.md).

No rule knows a god by name. Nothing here applies effects, changes the board or builds: it asks others with requests.

| File                           | Responsibility                                                   |
| ------------------------------ | ---------------------------------------------------------------- |
| `definitions.ts`, `catalog.ts` | The shape of the content, and its validation                     |
| `types.ts`, `state.ts`         | State, commands, events, refusals; favor and limits              |
| `commands.ts`                  | What players do: patrons, offerings, interventions, appeasement  |
| `reactions.ts`                 | What follows from buildings, milestones, combats and time        |
| `wrath.ts`, `consequences.ts`  | The life of a wrath, and turning consequences into requests      |
| `projections.ts`               | Modifiers, cost multipliers, effects on enemies, view for the UI |
| `serialization.ts`             | Saving and restoring                                             |

## Public API

```ts
const catalog = createDivineCatalog(DIVINE_DEFINITIONS, rules); // validates
const state = createDivineState(session, catalog, { patrons: { soldier: 'apollo' } });

executeDivineCommand(state, session, command, { authority, rules, catalog, places });
reactToDivineEvent(state, session, event, catalog); // any event of the session or of another system
changeFavor(state, session, { changeId, characterId, deityId, amount }, catalog);

divineModifiers(state, catalog); // a ModifierProvider
divineCostMultiplier(state, session, catalog, { category, characterId });
enemyWrathRequests(state, session, catalog, startCombatRequest);
describeDivine(state, session, catalog, placesOf);
interventionRefusal(state, session, catalog, { characterId, interventionId, places });
activeWraths(state, session);

serializeDivineState(state);
deserializeDivineState(data, session, catalog);
```

Commands and reactions return a `SystemTransition`. A refusal is a value with a `reason` and changes nothing. Malformed
input and events that contradict the state, such as a second temple, throw `RangeError`.

A command checks the player, the revision, the turn and its action points, then what the god demands, then the cost. Only
after all that is a check rolled, with the generator of the session. `runCommand` raises the revision once.

## Deity definitions

A `DeityDefinition` has an identity, favor thresholds, offerings, interventions, a temple with its blessing, a wrath and
ways to appease it. A campaign passes only its own gods. `createDivineCatalog` checks every reference to skills, items and
parts of a wrath, so mistakes appear when the game starts. It also refuses free unlimited interventions, offerings
without a price, and a wrath that never ends.

## Individual patronage

- Each character has one patron or none, whatever their profession and the temple are. Several can share one.
- Patrons are chosen with `createDivineState` or later with `choose-patron`.
- Changing loses all favor with the previous patron (GDD). `patronage.favorAfterChange` is the favor with the new one.
- `patronOpportunityId` keeps a god locked until the story unlocks the opportunity for that character.

## Favor

Favor exists only with the patron. It stays within `rules.favor`, and time never changes it. It grows or shrinks through:

- offerings;
- `rewards`, for exactly the milestones and combats that they name;
- `changeFavor`, for decisions that have no event. The same `changeId` works once.

Every threshold reached gives its benefit until the favor falls below it, which spending can cause.

## Offerings

An offering costs items, Drachmas and action points, and can need a place, an opportunity and a check. The items come from
the character, never from the communal storage. An offering without a check is certain. With one, each outcome has its own favor,
and the price is paid in any case. `limit` is required, so favor cannot be farmed. At maximum favor it is refused before payment.

**Places.** The caller says where the acting character can worship: `places: [{ kind: 'sanctuary', deityId: 'zeus' }]`. This
system has no positions of temples or sanctuaries. A `temple` only counts while the settlement is dedicated to that god.

## Interventions

Only the patron helps. An intervention costs favor, and can have other costs, a limit and an opportunity. It is for the
character, one character within a distance, or the party. What it does becomes requests:

| Consequence      | Request            |
| ---------------- | ------------------ |
| `effect`         | `apply-effect`     |
| `remove-effects` | `remove-effects`   |
| `health`         | `change-health`    |
| `traversal`      | `change-traversal` |

They can only be asked for while exploring, because `payForAction` only works then.

## Collective temple

`temple.buildingDefinitionIds` says which buildings belong to a god. The temple is a building of the settlement. One in the
field is not collective.

| Event                                    | Result                                                                    |
| ---------------------------------------- | ------------------------------------------------------------------------- |
| `building-completed`, no temple yet      | Allegiance, and the blessing for all four characters. No wrath ends       |
| `building-completed`, the current temple | Nothing. It is an upgrade or a repeated event                             |
| `building-completed`, another temple     | `RangeError`: construction allows only one                                |
| `building-demolished`, the current one   | The allegiance and the blessing end, and the wrath begins. Patrons remain |
| `building-demolished`, anything else     | Nothing                                                                   |

A `buildingId` that was demolished never counts again, so **every new building needs a new identifier**.

## Who owns which modifier

| Consequence                             | Owner                | Through                                                        |
| --------------------------------------- | -------------------- | -------------------------------------------------------------- |
| Favor threshold, blessing of the temple | Divine               | `divineModifiers`, with `divine:favor:…` and `divine:temple:…` |
| Intervention, wrath over characters     | Effects              | `apply-effect`                                                 |
| Wrath over enemies                      | Effects              | `enemyWrathRequests`                                           |
| Blocked or slower tiles                 | Session              | `change-traversal`                                             |
| Costs                                   | Whoever has the cost | `divineCostMultiplier`                                         |

Nothing with a duration is in `divineModifiers`, so nothing counts twice. A cost multiplier is a number such as 1.25 and its
sources. Whoever owns the cost multiplies and rounds.

## Wrath

A demolition starts one wrath, with the cause `{ system: 'divine', id: 'wrath:N' }`. All its requests have that cause.

- It lasts a number of world rounds and always ends. No consequence may last longer.
- Neither a new temple nor a rebuilt one ends it.
- The wraths of different gods coexist. For the same god, `whenRepeated` decides: `coexist` or `replace`.
- A campaign without a temple has no wrath.

**Ownership.** `DivineWrath` says that a god is angry, since when and for how long. It is needed for costs, for enemies of
later combats, for appeasement and for the interface. The effects on characters and the blocked tiles are not in it: the
effects system and the session own them and let them expire. The same world clock ends both.

### Zeus

Demolishing `temple-of-zeus` returns, all with the cause `divine / wrath:1`:

| Request            | Content                                                                         |
| ------------------ | ------------------------------------------------------------------------------- |
| 4 × `apply-effect` | `divine-zeus-storm-winds`, 5 rounds, for each character                         |
| `change-traversal` | `block` on 3 random tiles at a distance of 2 to 4 from the settlement, 3 rounds |
| `change-traversal` | `cost` +1 on 6 random tiles at a distance of 1 to 4, 5 rounds                   |

### Ares

Demolishing `temple-of-ares` returns no request. The characters are not weakened. When a combat begins during the wrath,
`enemyWrathRequests` returns `divine-ares-enemy-fury` for each enemy, for the remaining rounds of the wrath.

### Hephaestus

His wrath raises the multiplier of crafting and construction to 1.25. It needs no request.

## Traversal

An area is a list of coordinates, for maps that are known, or a number of tiles around the settlement (wrath) or the
character (intervention). Tiles come from the generator of this system, `createRandomStream(seed, ['divine'])`. Random areas
only include tiles that the effect would change, and a blocked one never has a character on it.

A bridge is a normal tile here. The session combines the changes: `block` wins over `open` while the storm lasts, and then the
bridge is open again.

## Appeasement

An appeasement is an offering with an optional check, or a milestone of a quest. It names the parts that end:

| Part        | How it ends                                                        |
| ----------- | ------------------------------------------------------------------ |
| `effects`   | `remove-effects` by the cause of the wrath. Later enemies get none |
| `traversal` | `end-traversal-changes` with the cause of the wrath                |
| `costs`     | The multiplier no longer includes it                               |

A wrath with parts left goes on, and one without any is over. Other effects of the same god have other causes and stay. Any
character can appease any god. An offering always has a price. A milestone calms every wrath of its god, once.

## Narrative

`rewards` connect an event to a god: favor for the characters of the event who follow that god, and opportunities for all of
them. An opportunity unlocks a patron, an offering or an intervention. Milestones that no definition names do nothing.
Nothing here raises a level.

## Saving

`serializeDivineState` gives versioned JSON data with patrons, favor, the temple, wraths, opportunities, uses, answered
events and the generator. Restoring validates it against the session and the definitions, and returns no requests: the
effects and tiles are in the saved states of their owners.

## Integration requirements

The [campaign coordinator](CAMPAIGN_COORDINATOR.md) does the following, except 5: only a directive changes favor from outside.

1. Join `divineModifiers(state, catalog)` with the modifiers of the effects system in `rules.modifiersOf`, and create it
   again after every change of the state.
2. Pass every event to `reactToDivineEvent`, also `clock-advanced`, and carry out the requests in order.
3. Call `enemyWrathRequests` once when a combat has its enemies, and pass the result to the effects system. There is no
   event for the beginning of a combat.
4. Say in `places` where the acting character can worship.
5. Call `changeFavor` for choices in encounters: no event tells about them.
6. Clamp health with `changeHealth` and an amount of 0 when a benefit with `maximumHealth` ends. No reference god has one.
7. Compare `catalog.effectDefinitionIds` with the definitions of the effects system.

What the contracts lack:

- Modifiers have no target for attack, damage or resistance to divine damage. Blessings and wraths use `melee` and
  `marksmanship` instead. Combat has to read them for enemies.
- An event or hook for the beginning of a combat, and one for choices in encounters.
- Interventions during a combat need its action points.

## Content

`DIVINE_DEFINITIONS` has the ten approved gods. Zeus, Ares and Hephaestus are reference configurations. The other seven only
have an identity and a temple: no benefits and no wrath. `DIVINE_EFFECTS` are the effects that the gods ask for, and
part of `EFFECTS_DEFINITIONS`. The buildings are `temple-of-<god>`, and construction has to
use the same names. `templeAssetId` names the approved models of Zeus and Ares. No rule reads it.

All numbers are **provisional**:

| Value                                         | Now                                                        | Origin      |
| --------------------------------------------- | ---------------------------------------------------------- | ----------- |
| Favor                                         | 0 to 100                                                   | GDD example |
| Thresholds                                    | 25, 50, 75, 100                                            | GDD example |
| Favor cost of an intervention                 | 10                                                         | GDD example |
| Favor at the start, and after changing patron | 0, 0                                                       | Placeholder |
| Choosing a patron                             | 1 action point, at a temple or sanctuary                   | Placeholder |
| Offerings                                     | 5 favor (Zeus 3, 5 or 8 with a check), once every 5 rounds | Placeholder |
| Victory in combat                             | 3 favor for followers of Ares                              | Placeholder |
| Wrath                                         | 5 rounds; the storm blocks tiles for 3                     | Placeholder |
| Wrath of the same god again                   | `replace`                                                  | Placeholder |
| Costs of Hephaestus                           | 90 % blessed, 125 % in his wrath, 95 % at favor 75 and 100 | Placeholder |
| Appeasement                                   | Materials; for Zeus and Ares also religion against 12      | Placeholder |

Open in the GDD, and only configuration here: benefits of patrons, rules for changing them, effects, duration and stacking of
wrath, and appeasement. Demolishing the temple
needs every participating human (GDD section 04), which construction and the coordinator have to ensure, not this system. Not covered: whether upgrades improve a blessing, renouncing a
patron without a new one, and favor with gods who are not the patron.
