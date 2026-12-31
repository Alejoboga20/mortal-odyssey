# Status effects and recovery

What temporarily changes a character or an enemy, what health of 0 means, and how characters recover. Pure functions over
immutable, JSON-compatible data in `packages/game-core/src/effects`. The rules come from sections 10, 12 and 13 of the
[Game Design Document](game-design/GAME_DESIGN_DOCUMENT.md) (GDD), and the boundaries from the
[contracts of Gameplay Wave 2](planning/GAMEPLAY_WAVE_2_CONTRACTS.md).

It does not own health, calculate attack damage, know why an effect was requested, or run turns. Content is in
`packages/game-content/src/effects`. **All of its numbers are provisional.**

```ts
import {
  applyEffectsRequest,
  createEffectProvider,
  createEffectsModifierProvider,
  createEffectsRules,
  createEffectsState,
  reactToEffectsEvent,
} from '@mortal-odyssey/game-core';
import { EFFECTS_DEFINITIONS } from '@mortal-odyssey/game-content';

const rules = createEffectsRules(EFFECTS_DEFINITIONS, sessionRules); // checks the content
let effects = createEffectsState();

// Another system returned `apply-effect` or `remove-effects`.
({ state: effects } = applyEffectsRequest(effects, session, request, rules, context));

// Something happened: `change-health` requests can follow.
const { state, events, requests } = reactToEffectsEvent(effects, session, event, rules, context);

// What others read. A snapshot: create both again after every change.
const effectsOn = createEffectProvider(state, rules);
const modifiersOf = createEffectsModifierProvider(state, rules);
```

## Public functions

| Function                                           | For                                                         | Can refuse |
| -------------------------------------------------- | ----------------------------------------------------------- | ---------- |
| `createEffectsRules(definitions, catalogs)`        | Checks the content. Throws `RangeError`                     |            |
| `createEffectsState()`                             | Nobody has effects                                          |            |
| `applyEffectsRequest`                              | `apply-effect`, `remove-effects`                            | No         |
| `reactToEffectsEvent`                              | Every `SessionEvent` and `IntegrationEvent`                 | No         |
| `executeRecovery`                                  | A player's recovery while exploring: authority, points      | Yes        |
| `performRecovery`                                  | The recovery alone: in combat, or for someone who is unable | Yes        |
| `changeFatigue`                                    | An explicit change                                          | No         |
| `createEffectProvider`                             | The `EffectProvider` of the contracts                       |            |
| `createEffectsModifierProvider`                    | The `ModifierProvider` of the session                       |            |
| `serializeEffectsState`, `deserializeEffectsState` | Saving                                                      |            |

All that change something return a `SystemTransition`. What cannot be refused throws `RangeError` for a mistake of content
or of the caller, such as an unknown definition. The given state never changes.

### Context

Turn events, `clock-advanced` and requests for characters do not name their combat. So pass
`context.combat = { combatId, clock }` with everything that belongs to a combat. Without it, whatever needs the combat clock
throws. `context.isImmune` is optional: whoever defines enemies knows their immunities. A request that is ignored because of
it still succeeds.

## Definitions

An `EffectDefinition` is data. There are no scripts or conditions in it.

| Field                 | Meaning                                                                              |
| --------------------- | ------------------------------------------------------------------------------------ |
| `category`            | `status`, `blessing`, `curse`, `injury`, `disease`. Treatments choose by it          |
| `subjects`            | Characters, enemies or both                                                          |
| `durations`           | Which can be requested: `world`, `combat`, `until-removed`                           |
| `stacking`            | See below. Chosen for each effect, never globally                                    |
| `removal`             | `anyone`, or `cause-system`: only the system that caused it can use `remove-effects` |
| `source`, `modifiers` | `CharacterModifier`s for one stack, with that source                                 |
| `prevents`            | Actions, movement                                                                    |
| `tick`                | A final change of health for one stack, and when                                     |
| `treatment`           | Units of rest and care that end it. Without it, no recovery does                     |

An effect with none of these is a mark, such as `wet` or `flammable`. Others find it in `definitionIds`.

Another system adds its own effects as data. There is one catalog, and `EFFECTS_DEFINITIONS` already has those of the gods.
Further lists join before the check:

```ts
createEffectsRules(
  { ...EFFECTS_DEFINITIONS, effects: [...EFFECTS_DEFINITIONS.effects, ...moreEffects] },
  sessionRules,
);
```

Identifiers of definitions have up to 60 characters, so that those of modifiers fit in their limit of 100.

## Instances and stacking

Every accepted request is an `EffectInstance` with its own identifier, cause and duration, also when several count as one
effect. So whoever caused one can undo exactly that one, including the time that it added.

| Policy        | A second application                                                                                   |
| ------------- | ------------------------------------------------------------------------------------------------------ |
| `unique`      | Is ignored                                                                                             |
| `refresh`     | Counts once. Lasts as long as the `longest`, or the `latest`, of them                                  |
| `stacks`      | Adds a stack up to `maximum`. All end together. Above the maximum, it only refreshes                   |
| `independent` | Counts and ends by itself                                                                              |
| `replace`     | One effect of a `family` for each subject. The new one replaces it, unless the active `rank` is higher |

The same request twice changes nothing, even after the effect has ended: identifiers are remembered. Another request with a
used identifier throws. Removing nothing succeeds.

## Time

There are no counters. An instance keeps a `RoundDuration`, and the state remembers up to which round each clock was
processed.

| Clock    | Followed by                                                          | Ends                 |
| -------- | -------------------------------------------------------------------- | -------------------- |
| `world`  | Requests with that clock, and those of characters without a duration | With its rounds      |
| `combat` | Requests with that clock, and those of enemies without a duration    | Also with the combat |

World effects stay active in a combat, and neither tick nor get shorter in it. This system never advances a clock.

### Ticks

| `at`                     | Event                       | How often in N rounds                                           |
| ------------------------ | --------------------------- | --------------------------------------------------------------- |
| `round`                  | `clock-advanced`            | N times. In the last round it ticks first, and then it ends     |
| `turn-start`, `turn-end` | The own turn of the subject | N times, or once less if that moment of the first round is past |

- A tick is a `change-health` request with the cause `{ system: 'effects', id: effectId }` of the first application. The
  session carries it out for characters, and combat for enemies. The amount is final.
- Stacks and refreshed effects send one request. Independent ones send one each.
- An event that was already processed does nothing. When a clock jumps several rounds, each of them ticks.
- A participant whose turn is skipped does not tick in turns. Provisional content only uses `round`.

## Conditions

This system owns `able`, `downed` and `incapacitated`. The session owns the number.

```text
able ──health 0──▶ downed ──time is up, or the combat ends──▶ incapacitated
  ▲                  │ stabilized: no more time limit              │
  └──────────── healing (policy), or a recovery ───────────────────┘
```

`EffectsConditionPolicy` has no default. It says what 0 health is in exploration and in combat, how many rounds there are to
rescue, what becomes of the downed after a combat, and whom healing revives by itself. Someone who is not `able` can neither
act nor move. Nobody dies. A stabilized character is still `downed` for others, and stays so after the combat.

## Recovery

A `RecoveryProcedure` is data, too. Each concern has its own field:

| Concern                        | Field                                                     |
| ------------------------------ | --------------------------------------------------------- |
| Who can be helped              | `patients`: able, downed, stabilized, incapacitated       |
| Who may do it                  | `performer`, `professionIds`                              |
| What must be there             | `facilityId`                                              |
| The check                      | `check`, with `professionModifiers`                       |
| The price                      | `cost` (items, Drachmas), `actionPoints`                  |
| How often                      | `everyRounds` of the world clock, for each patient        |
| What happens, for each outcome | `results`: condition, health, fatigue, treatment, effects |

The caller supplies `RecoveryAccess`: whether the performer reaches the patient, and which facilities are available. This
system knows neither buildings nor ranges. Everything is checked before rolling, and a refusal keeps every state and
generator. The check uses `resolveCheck` of the session, so this system has no generator of its own.

- **Exploring:** `executeRecovery` checks the player, the revision and the turn, charges points, and performs it.
- **In combat:** the combat system checks range and charges points. Then the coordinator calls `performRecovery`.
- **Unable to act:** with `performer: 'facility'` the patient is also the performer, and does not need to be able. The
  coordinator calls `performRecovery`, because someone who is not eligible has no turn.

Content has `stabilize`, `treat`, `rest`, `camp-rest`, `settlement-recovery` and `clinic-treatment`. Everyone may stabilize;
physicians have a bonus besides their skill.

### Injuries and diseases

They are effects with a `treatment`, such as `{ rest: 2, care: 1 }`. Procedures give units, to every effect of some
categories or to the one that the command names. When both are complete, the effect ends. `injured` and `ill` are diagnostic.

### Fatigue

A number for each character, between 0 and `maximum`. The highest stage that is reached gives modifiers or restrictions, and
the others do not count. **Nothing raises it by itself.** The coordinator or content calls `changeFatigue` when product
decides what tires. Suitable events are `round-completed` of exploration, `character-moved` (it has the cost) and
`combat-ended`. Call it once for each occasion: it has no identifier.

## The end of a combat

On `combat-ended`, effects of its clock and effects on its enemies end. World effects on characters and other combats stay.
A second notification does nothing. Later events of that combat are ignored, and later requests for it throw.

## What a coordinator does

The [campaign coordinator](CAMPAIGN_COORDINATOR.md) does all of this.

1. Join this `ModifierProvider` with that of the divine system in `rules.modifiersOf`, and create it again after every change.
   Identifiers start with `effects:` or `effects.fatigue:`.
2. Pass on every event in order, together with the combat it belongs to. Carry out the requests, and pass on their events,
   such as `health-changed`, until there are none.
3. On `condition-changed`, call `setEligibility` for the turns that are running.
4. Do not start the next turn before the events of the last one are processed: projections do not look at clocks.
5. Give enemies' `change-health` to combat, also after the enemy was defeated: its effects stay until the combat ends.
6. Keep session and state together, or neither.

## Saving

`serializeEffectsState` adds a version. `deserializeEffectsState(data, session, rules)` checks the data against the session
that was saved with it and against the content. It applies, ticks and ends nothing.

## Provisional values

Decisions that the GDD leaves open. None has a default in `game-core`.

| Open decision                                      | Value in `game-content`                                |
| -------------------------------------------------- | ------------------------------------------------------ |
| 0 health while exploring                           | `downed`, as in combat                                 |
| Time to rescue                                     | 3 rounds of either clock                               |
| Downed and not stabilized at the end of a combat   | `incapacitated`                                        |
| Whether healing revives                            | The downed, not the incapacitated                      |
| Stacking and refreshing                            | For each effect                                        |
| Tick timing                                        | At the end of a round, before the effect ends          |
| Immunity                                           | None. A function in the context                        |
| Who can dispel                                     | Anyone, except `cursed`: its cause, or a treatment     |
| Health, costs, difficulties, intervals of recovery | All of `RECOVERY_PROCEDURES`                           |
| Fatigue                                            | Maximum 10, stages from 5 and 8, no automatic increase |
| All effect amounts                                 | All of `effects`                                       |

## Known limitations

- **Vulnerable** lowers armor, because no statistic means "damage taken". Without armor it does nothing. **Confused** lowers
  the skills of attacks, because there is no accuracy.
- Reduced or improved healing, such as Apollo's, cannot be expressed: amounts are final.
- `wet` and `flammable` only mark. What reacts to them is not decided.
- An effect on a character for a whole combat, without a number of rounds, cannot be requested: `duration: null` is the world.
- Resting is one action with an interval. It does not take several rounds, and nothing interrupts it.
- Identifiers of past effects are kept for the whole campaign, so the state grows slowly.
- A lower maximum health limits the current health only when health changes next. The session shows the limited number.

## Tests

`packages/game-core/tests/effects` (engine, with invented content) and `packages/game-content/tests/effects` (content).
