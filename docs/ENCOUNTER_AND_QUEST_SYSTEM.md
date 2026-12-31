# Encounters and quests

The engine that turns written stories into play: places to discover, choices, checks, consequences, quests and
their milestones. It is in `packages/game-core/src/encounters`. The rules come from sections 02, 08 and 14 of the
[Game Design Document](game-design/GAME_DESIGN_DOCUMENT.md), and the boundaries from the
[contracts of Gameplay Wave 2](planning/GAMEPLAY_WAVE_2_CONTRACTS.md).

It contains no campaign. `REFERENCE_ENCOUNTER_CONTENT` in `packages/game-content/src/encounters` shows what it can do;
its stories are invented and its numbers provisional.

```ts
import {
  createEncounterCatalog,
  createEncounters,
  executeEncounterCommand,
  handleEncounterEvent,
  inspectEncounter,
  updateEncounters,
  type EncounterContext,
} from '@mortal-odyssey/game-core';

const catalog = createEncounterCatalog(content, { items, characters }); // once
const context: EncounterContext = {
  catalog,
  rules, // SessionRules
  world: { buildings: [], facts: [], authorizedCharacterIds: ['b'], effectsOn },
  actionCosts: { acceptQuest: 0, claimReward: 0 },
};
const created = createEncounters(session, placements, catalog);
const first = updateEncounters(created, session, context); // what is known from the start

const roles = { characterId: 'a', performerId: 'b', recipientId: 'a', participantIds: ['a', 'b'] };
inspectEncounter(first.state, first.session, { encounterId: 'old-bridge', ...roles }, context);

const result = executeEncounterCommand(
  first.state,
  first.session,
  { type: 'choose-in-encounter', encounterId: 'old-bridge', choiceId: 'repair', ...roles },
  { playerId: 'ana', expectedRevision: first.session.revision },
  context,
);
if (result.ok) result.requests; // for the coordinator to carry out
```

## Functions

| Function                                                      | Purpose                                                        | Can refuse | Random numbers          |
| ------------------------------------------------------------- | -------------------------------------------------------------- | ---------- | ----------------------- |
| `createEncounterCatalog(content, references)`                 | Checks content and copies it                                   | Throws     | None                    |
| `createEncounters(session, placements, catalog)`              | The state of a new campaign                                    | Throws     | None                    |
| `inspectEncounter(state, session, query, context)`            | An encounter and its choices, for an interface                 | No         | None                    |
| `executeEncounterCommand(state, session, command, authority)` | Choose, accept a quest, claim a reward. Also takes `context`   | Yes        | One roll of the session |
| `handleEncounterEvent(state, session, event, context)`        | What follows from an event of the session or of another system | No         | None                    |
| `updateEncounters(state, session, context)`                   | What follows from the current states                           | No         | None                    |
| `announceEncounter(state, session, encounterId, context)`     | Makes an encounter known because of something in the world     | Yes        | None                    |
| `drawEncounter(state, session, { tableId, coordinate }, …)`   | A random opportunity from a table                              | Yes        | One draw of this system |
| `serializeEncounters`, `deserializeEncounters`                | Saving and restoring                                           | Throws     | None                    |

All are pure. All but the first three and the last return a `SystemTransition`. Only `executeEncounterCommand` raises the
revision.

| File               | Responsibility                                          |
| ------------------ | ------------------------------------------------------- |
| `definitions.ts`   | The types of content                                    |
| `types.ts`         | State, context, commands, events, refusals              |
| `catalog.ts`       | Reads and checks content                                |
| `structure.ts`     | References between definitions, reachability, endings   |
| `requirements.ts`  | Whether a requirement is met                            |
| `choices.ts`       | What is in the way of a choice, previews, and making it |
| `progress.ts`      | Outcomes, consequences, rewards, quests, deadlines      |
| `commands.ts`      | Commands of players                                     |
| `reactions.ts`     | Events, announcements, tables                           |
| `create.ts`        | A new state, and whether it fits the board              |
| `payments.ts`      | Costs and rewards in the form that the session expects  |
| `serialization.ts` | Saving and restoring                                    |

## Content

Plain JSON: `{ encounters, quests, tables }`. Every field is required, and `null` says that something does not exist, so no
default decides anything about a story. Definitions hold no code. There is a fixed set of requirements and consequences;
if a story needs another one, add it here instead of working around it.

A **definition** says what an encounter is. A **placement** says where: `{ encounterId, definitionId, coordinate }`. Several
placements can share a definition, and content always refers to definitions.

### Encounters

| Field           | Meaning                                                                                     |
| --------------- | ------------------------------------------------------------------------------------------- |
| `location`      | `tile`, with the distance at which one can act and the terrains it can be on, or `anywhere` |
| `discovery`     | See below                                                                                   |
| `availability`  | Requirements of every choice                                                                |
| `participants`  | How many, and how far from whoever acts. `minimum: 4` needs the whole party                 |
| `stages`        | Situations, each with its choices. The first is the beginning                               |
| `combats`       | Arena, enemies, and an outcome for victory, defeat and withdrawal                           |
| `repeatability` | How often it can end, always a finite number, and the rounds in between                     |
| `deadline`      | Rounds of the world from the discovery, and what happens then. `null` for none              |

| Discovery     | Found when                                                              |
| ------------- | ----------------------------------------------------------------------- |
| `tile`        | The session's exploration has its tile as `discovered`, or as `visible` |
| `presence`    | Any character is close enough                                           |
| `conditions`  | Its conditions hold                                                     |
| `unlocked`    | An `unlock-encounter` consequence says so, or a table produced it       |
| `world-event` | The coordinator calls `announceEncounter`                               |

The first three can have further conditions.

### Requirements

`encounter`, `quest`, `objective`, `building`, `items`, `characters-near`, `tile-known`, `skill`, `fact`, and `any` with a list
of alternatives. `skill` and the items of a `character` only work in choices, where somebody acts.

There is no requirement of a profession, because the design gives professions an advantage and never a permission. A check
can have `situation` modifiers that only count for some professions.

A `fact` is an identifier that the coordinator supplies in `world.facts`. It covers what only it can know.

### Choices

A choice has requirements, action points, a cost that is paid before the outcome is known, `risks` for the players, and
a limit of attempts. It is resolved in one of two ways:

- `automatic`: one outcome.
- `check`: a skill, a difficulty, an `OutcomePolicy`, and an outcome for exactly the results that the policy supports.

An outcome has a narrative, consequences, and what comes `then`: `resolved`, `failed`, another `stage`, or a `combat`. A failure
that leads to a stage is a new situation instead of an end. The same stage again is a retry or a withdrawal.

### Consequences

| Consequence                                           | Carried out by                                            |
| ----------------------------------------------------- | --------------------------------------------------------- |
| `reward`                                              | Here, with `deliverReward`                                |
| `pay`                                                 | Here, with `payItemCost`                                  |
| `reveal-tiles`                                        | Here, with `revealTiles`                                  |
| `unlock-encounter`, `activate-quest`, `fail-quest`    | Here                                                      |
| `complete-objective`, `fail-objective`                | Here. The first one decides, also before the quest begins |
| `apply-effect`, `remove-effect`, `remove-own-effects` | Request to the effects system                             |
| `change-health`                                       | Request to the session                                    |
| `change-traversal`, `end-own-traversal-changes`       | Request to the session                                    |
| `then: { kind: 'combat' }`                            | Request to combat                                         |

What is requested is never applied here as well. `pay` with `required` is checked for every possible outcome before the roll,
so a player needs the material whatever happens. `available` takes what there is. Combats can only use `available`, because
nobody can refuse the end of a combat.

`reward` and `pay` need an outcome. Deadlines and quests have nobody who acts, so their consequences concern the `party`.

### Quests

| Field            | Meaning                                                                                                    |
| ---------------- | ---------------------------------------------------------------------------------------------------------- |
| `line`           | `main` or `side`. Copied to milestones                                                                     |
| `prerequisites`  | Requirements                                                                                               |
| `activation`     | `automatic`, `accept` by a player, or `consequence`, which has no prerequisites                            |
| `objectives`     | Each with a goal, and with the objectives that must be completed, or failed, before                        |
| `routes`         | Lists of objectives. Completing one list completes the quest. Objectives in no completed list are optional |
| `deadlineRounds` | Rounds of the world from the activation. `null` for none                                                   |
| `milestones`     | Reached with an objective, or with the quest                                                               |
| `rewards`        | Due when it is completed                                                                                   |

A goal is `narrative`, which only a consequence completes, or a list of requirements. Those are compared with the current
states, so what happened before the quest began counts too. `keep: 'while-met'` opens the objective again if they stop
holding before the quest is completed, for example because a building was demolished.

**Alternative ways.** Give a quest several `routes`, or an objective that comes `after` the failure of another, or activate
another quest in `onFailure`. This is how a story avoids that one bad roll ends it.

### What the catalog checks

Besides the form: items, skills and professions exist; references between definitions are correct; milestones are
unique among all quests; encounters and quests do not share identifiers.

It also refuses content that cannot work by its structure. It starts with nothing, adds whatever could follow, and
repeats until nothing new does. Whatever is missing then waits for itself or for nothing: a quest that cannot begin,
circular prerequisites, an unreachable stage. Every stage must lead to an end, and must have a choice without a limit of
attempts. `createEncounters` checks that all tiles exist and that enough encounters are placed.

**This is not a proof that players can win.** It assumes that dice, combats, items, positions, buildings and facts are
possible, and does not notice that one thing can rule out another. In particular, an objective that needs one outcome of a
finite encounter can become impossible after another outcome. Write a `fail-objective` or an alternative for that case.

## Lifecycle

```mermaid
stateDiagram-v2
  [*] --> undiscovered
  undiscovered --> available: discovery
  available --> inProgress: choice that leads to a stage
  inProgress --> inProgress: choice
  available --> awaitingCombat: start-combat
  inProgress --> awaitingCombat: start-combat
  awaitingCombat --> inProgress: combat-ended, stage
  available --> resolved
  inProgress --> resolved
  awaitingCombat --> resolved: combat-ended
  available --> failed
  inProgress --> failed
  awaitingCombat --> failed: combat-ended
  available --> expired: deadline
  inProgress --> expired: deadline
  resolved --> available: repetition
  failed --> available: repetition
```

Quests go from `unavailable` over `available` (only if they must be accepted) and `active` to `completed` or `failed`, and never
back. Objectives are `locked`, `active`, `completed` or `failed`.

A choice happens at once, so two can never overlap. While a combat is pending there are none.

## Who takes part

| Role             | Does                                                          |
| ---------------- | ------------------------------------------------------------- |
| `characterId`    | Chooses in their own turn, spends the action points and pays  |
| `performerId`    | Makes the check                                               |
| `recipientId`    | Receives rewards for one character                            |
| `participantIds` | Everyone, the other three included. They take part in combats |

Everyone except the acting character must be in `world.authorizedCharacterIds`. How characters are invited and agree is an
open decision, so the coordinator decides and passes the result. With `effectsOn`, participants must be `able`, and whoever
chooses or checks must be able to act.

## Previews

`inspectEncounter` returns `undefined` for undiscovered encounters. Otherwise each choice has everything that is in its way
(`obstacles`), its points and cost, the attempts left, the written risks, and for checks the difficulty, every modifier and the
exact chances. Commands use the same function, so a choice that looks available is. A preview never includes the narrative,
the identifier or the consequences of an outcome.

One thing shows through: a choice is refused when a `required` payment of some outcome cannot be covered. Tell players
in `risks`.

## Combat

1. An outcome returns `start-combat`. The combat is named `<encounterId>:<step>`, and its cause is
   `{ system: 'encounters', id: encounterId }`. The encounter is `awaiting-combat` and remembers the roles.
2. The coordinator suspends exploration and runs the combat.
3. `combat-ended` continues it, only if both the combat and the cause match. The outcome written for the result follows. Loot
   goes to the recipient chosen at the beginning.

The step grows with every outcome, so a second combat of the same encounter has another name. An event that arrives
twice, or late, finds nothing that waits for it and changes nothing.

## Rewards

An encounter delivers at once. A quest has nobody in particular who completes it, so its rewards become due, and a
character claims each with `claim-quest-reward`. `deliverReward` leaves what does not fit in a cache on the tile of the
recipient. The state keeps what was accepted, what remained and where.

Each reward of an encounter is given once per repetition, however often its outcome happens, and repetitions are finite.
Identifiers are `<encounterId>:<repetition>:<reward>` and `<questId>:<reward>`. Items that do not stack become instances named
after the reward.

## Milestones

`quest-milestone-reached` is published once per milestone, and remembered. On the `main` line it names the whole party, and the
coordinator calls `applyLevelMilestone`: nothing here changes a level. On the `side` line it names whoever accepted the quest
or completed objectives, or the whole party if that is nobody, for example after a building.

## Time

Deadlines are `RoundDuration`s of the world clock. They are over when no rounds remain: with 5 rounds, the fifth completed
round is too late. Expiry comes before everything else, so an objective that is met in the same moment does not count.
After the time, choices are refused even if `clock-advanced` has not arrived.

A pending combat is not interrupted. If it leaves the encounter open after the time, it expires then. There is no
countdown of a campaign.

## Events

| Received                                                     | Effect                                                                                      |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| `combat-ended`                                               | See above                                                                                   |
| `building-completed`, `building-demolished`                  | Requirements of buildings. The event counts even if `world.buildings` is not up to date yet |
| `clock-advanced` of the world                                | Deadlines and repetitions                                                                   |
| Movement, discoveries and changes of items, from the session | Discoveries and objectives                                                                  |

Everything else is ignored. Besides the milestone and events of the session, it publishes `EncounterEvent`s for interfaces and
logs: `encounter-discovered`, `encounter-choice-made`, `encounter-outcome` with the narrative, `encounter-ended`, `quest-completed` and others.

Reactions look at states, not at events, so doing one again changes nothing. A reaction can reveal tiles and so publish
`tiles-discovered`, also when it received one. That ends, because statuses only go forward.

## Atomicity and randomness

Everything is checked before the roll, and afterwards nothing is refused. A refusal contains neither a state nor a session. A
malformed command throws `RangeError`. Checks use `resolveCheck` and so the generator of the session. Tables use
`createRandomStream(session.seed, ['encounters'])`, kept in the state.

## Saving

`serializeEncounters` gives versioned JSON. `deserializeEncounters` needs the session that was saved with it, and checks both
against the content: identifiers, stages, pending combats, deadlines, deliveries, milestones, draws. It delivers and
publishes nothing. Content is not saved, so changing or removing definitions can make a saved game invalid.

## What the coordinator must do

The [campaign coordinator](CAMPAIGN_COORDINATOR.md) does all of this. Drawing from tables is a directive of the host.

1. Create the state, then call `updateEncounters` once.
2. After every command of the session or of a system, pass each event to `handleEncounterEvent`, with the session and
   `world` after that event.
3. Carry out the requests in order, or discard everything if one fails. The session has its new revision already.
4. Suspend exploration for `start-combat` and resume it before passing on `combat-ended`.
5. Call `raisePartyLevel` for milestones of the `main` line.
6. Supply `buildings`, `facts`, `authorizedCharacterIds` and `effectsOn`, and call `updateEncounters` when facts change.
7. Decide when to draw from tables.
8. Save this state together with the session.

## Open decisions

None of these has a default. Content or the coordinator must say it.

| Decision                                       | Where it is configured                                  |
| ---------------------------------------------- | ------------------------------------------------------- |
| Frequency of random encounters                 | Whoever calls `drawEncounter`; weights of the table     |
| Repeatability                                  | `repeatability`, `maximumEncounters`. Always finite     |
| Deadlines, and how rounds become days          | `deadline`, `deadlineRounds`, in rounds                 |
| Invitation radius                              | `participants.maximumDistance`                          |
| Consent, joining later                         | `world.authorizedCharacterIds`. Joining is not possible |
| Retreat                                        | The `withdrawal` outcome of each combat                 |
| How a combat moves the world clock             | Not here. Deadlines follow the clock                    |
| Action points for accepting and claiming       | `context.actionCosts`                                   |
| How long overflow stays                        | The session: without a limit                            |
| Difficulties, costs, rewards, outcome policies | Content                                                 |

Working choices that can be changed without touching content: quest rewards are claimed, from anywhere and by any
character in their turn; loot goes to the recipient chosen before the combat; who is named by milestones of side quests.

## Missing contracts

- **A failed construction has no event.** A story can only react to it through a deadline or a `fact`. An event of construction
  would let a quest open the recovery that the design asks for.
- **Nothing suspends one group only.** All of exploration waits during a combat, as the contracts say.

## Known limitations

- Quests cannot be repeated or abandoned.
- Every choice is remembered, withdrawals included, so a long game grows a little with each.
- Effects can only last for rounds of the world, because an encounter does not know a running combat.
- Definitions of effects, enemies, arenas and buildings belong to other systems and are not checked here.
- An encounter sees a combat's result, not who was defeated: loot does not depend on single enemies.

## Testing

| What                                                      | Where                                                       |
| --------------------------------------------------------- | ----------------------------------------------------------- |
| Content that is refused, structure, placement             | `packages/game-core/tests/encounters/catalog.test.ts`       |
| Discovery, choices, checks, rewards, combat, time, tables | `packages/game-core/tests/encounters/encounters.test.ts`    |
| Quests, buildings, milestones, failure, alternatives      | `packages/game-core/tests/encounters/quests.test.ts`        |
| Saving after every step, untrusted data                   | `packages/game-core/tests/encounters/serialization.test.ts` |
| The reference content, played with a small coordinator    | `packages/game-content/tests/encounters`                    |

Combat, construction and effects are played by fixtures and by the tests. The real systems have not been connected.
