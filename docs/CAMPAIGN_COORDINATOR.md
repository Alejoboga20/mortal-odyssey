# Campaign coordinator

One campaign that holds the session and the five systems of Wave 2, and the only place where they meet. It lives in
`packages/game-core/src/campaign`, is plain TypeScript, and gives the same results in the browser and on the server.

It follows the [Game Design Document](game-design/GAME_DESIGN_DOCUMENT.md) (GDD) and the
[contracts between systems](planning/GAMEPLAY_WAVE_2_CONTRACTS.md). It adds no gameplay rule: what the GDD leaves open is a
[policy](#policies) that content has to choose. The [Gameplay Sandbox](GAMEPLAY_SANDBOX_II.md) plays it. No game screen and
no server uses it yet. The decision behind it is [ADR 15](adr/0015-campaign-coordinator.md).

Import everything from `@mortal-odyssey/game-core`. The files inside `campaign/` are internal.

```mermaid
flowchart LR
  ui[Screens, server] -->|CampaignCommand| boundary[executeCampaignCommand]
  boundary --> transaction[Transaction<br/>one queue of requests and events]
  transaction --> session & combat & construction & encounters & effects & divine
  session & combat & construction & encounters & effects & divine --> transaction
  transaction -->|new CampaignState, events| ui
  state[(CampaignState)] --> projections[Projections, read only] --> ui
  state <--> saving[serializeCampaign<br/>deserializeCampaign]
```

## What a campaign is

`CampaignState` puts the states side by side. Nothing is stored twice.

| Part           | Owner        | Contents                                                                        |
| -------------- | ------------ | ------------------------------------------------------------------------------- |
| `session`      | Session      | Party, health, level, items, storage, positions, overworld, world clock, checks |
| `combat`       | Combat       | The running combat, or `null` while exploring                                   |
| `construction` | Construction | Projects, buildings                                                             |
| `encounters`   | Encounters   | Encounters, quests, rewards that are due                                        |
| `effects`      | Effects      | Effects, conditions, fatigue                                                    |
| `divine`       | Divine       | Patrons, favor, the temple, wraths                                              |
| `proposals`    | Coordinator  | Questions to the players, with their votes. No other system knows the people    |

`CampaignRules` holds all content and configuration. It is never saved.

## Using it

| To …                                        | Use                                                           |
| ------------------------------------------- | ------------------------------------------------------------- |
| Check content and policies once             | `checkCampaignRules(rules)`                                   |
| Begin                                       | `createCampaign(setup, rules)`                                |
| Carry out what a player does                | `executeCampaignCommand(campaign, command, authority, rules)` |
| Ask what would be refused, without doing it | `campaignCommandRefusal(campaign, command, playerId, rules)`  |
| Carry out what the host decides             | `executeCampaignDirective(campaign, directive, rules)`        |
| Show something                              | The [projections](#projections)                               |
| Save, restore, compare                      | `serializeCampaign`, `deserializeCampaign`, `isSameCampaign`  |

```ts
const result = executeCampaignCommand(
  campaign,
  { system: 'exploration', command: { type: 'move-character', characterId, destination } },
  { playerId, expectedRevision: campaign.session.revision },
  rules,
);
if (result.ok) campaign = result.campaign; // and show result.events
```

**Commands** name the system that owns them: `exploration`, `combat`, `construction`, `encounters`, `effects` (recovery),
`divine` and `campaign` (proposals). The coordinator adds what a system cannot know: facilities, holy places, multipliers,
approvals, who can act.

**Directives** are for a scenario script, a host or a diagnostic tool: carry out a request, announce or draw an encounter,
change favor or fatigue, let rounds pass, end a combat from outside. **Never accept one from a player.** Nobody checks who asks.

## One command, one transaction

1. The player, the revision and the character are checked. An old revision is refused with `stale-command`.
2. The command runs in the system that owns it.
3. Its requests and events go into one queue, first in, first out. The requests of a result come before its events.
4. When the queue is empty, the coordinator looks at what follows from the states: health above a lower maximum, who fell
   or got up, proposals that are no longer current. That can fill the queue again.
5. When nothing is left, the new campaign is returned. The revision has risen by **exactly one**.

**All or nothing.** Every state is immutable, so a refusal anywhere returns only the refusal: no points, items, random
numbers or events of the attempt remain. Wrong content, such as an unknown effect, throws `RangeError`, and also changes nothing.

### Order for one event

1. **Effects** tick, end, and change conditions.
2. On `combat-ended`, the **coordinator** resumes exploration, so that rewards find a running session.
3. **Divine** answers with blessings, favor and wrath.
4. **Encounters** move stories and quests on, and hand out rewards.
5. On `quest-milestone-reached` of the main line, the coordinator raises the level. Side quests never do, and a milestone
   counts once.

Only events in `SHARED_EVENTS` go around. It is a record over the type, so the compiler asks about each new event. All
others only go to whoever shows them.

### Requests

| Request                                     | Carried out by                    |
| ------------------------------------------- | --------------------------------- |
| `apply-effect`, `remove-effects`            | Effects                           |
| `change-health` of a character, of an enemy | Session, combat                   |
| `change-traversal`, `end-traversal-changes` | Session                           |
| `start-combat`                              | Coordinator, session, then combat |

### Endless chains

`maximumReactions` (2,000 unless the rules say otherwise) limits the reactions to one command. More of them throw a
`RangeError` that names what was waiting. This is a technical limit against wrong content, not a rule of the game.

## Modifiers

`campaignSessionRules(campaign, rules)` joins the modifiers of effects and gods with those of the equipment, from the
**current** states, each time it is asked. Every check, attack and statistic goes through it, so each source counts once.
Changes of cost by a god are multipliers for the construction system, and are not modifiers of a character.

## Combat

1. An encounter asks with `start-combat`. The session is suspended, and combat creates its arena.
2. A wrath that concerns enemies, such as that of Ares, is applied to them once, after initiative.
3. While it goes on, only `combat` commands and `campaign` commands about proposals are accepted. Effects of enemies and characters use its clock.
4. Stabilizing is an ability of combat, which checks reach and points, and a recovery of the effects system.
5. After `combat-ended` the order above applies. Its round, positions and turn order in the world are as before.

**Time.** The world clock stands still during a combat. `worldRoundsPerCombat` says how many rounds pass afterwards. The
provisional value is 0, because nobody has decided it.

**Who takes part** comes from the encounter: one to four characters. Somebody outside of the combat who falls has the
condition of exploration, not of combat.

## Health

Whoever is `downed` or `incapacitated` is taken out of the turn order, and is back in it after recovery. **Nobody dies for
good.** When all four are out, no round can begin, and only the facilities of the settlement can still help. What a lost
campaign means is open.

## Collective approval

Section 04 of the GDD. Votes belong to **people**, never to characters.

| Operation                                       | Needs                                   |
| ----------------------------------------------- | --------------------------------------- |
| New building of the settlement, whoever pays it | More than half of the humans. Confirmed |
| Demolition of the temple                        | All humans. Confirmed                   |
| Crafting, also from the storage                 | No vote. Confirmed                      |
| Choosing a patron                               | The owner of the character, alone       |
| Upgrades, field structures, other demolitions   | **Open.** `policies.approvals`          |

- `propose-construction` contains the exact command. It counts as the approval of whoever proposes, so somebody who plays
  alone proposes and then begins.
- An approval is good for **that command only**: the same character, building, place and source. It is used once.
- When players, cost, level or possibility change, the proposal ends as `outdated`. An old approval never pays a new price.
- Votes can be given at any time and in any mode. A vote can be changed.
- Whoever has not voted has not approved. Nothing runs out.

**Not decided:** votes of people who disconnect or abstain, a time limit, and who may cancel a project that was approved.

## Policies

None has a default in `game-core`. The provisional values are in `packages/game-content/src/campaign/policies.ts`.

| Open decision                                 | Setting                                       | Provisional value                           |
| --------------------------------------------- | --------------------------------------------- | ------------------------------------------- |
| Approval of upgrades                          | `approvals.upgrades`                          | Majority                                    |
| Approval of field structures                  | `approvals.fieldStructures`                   | None                                        |
| Approval of other demolitions                 | `approvals.otherDemolitions`                  | Majority                                    |
| Taking others into an encounter               | `encounterConsent`                            | The whole party, without asking             |
| Rounds of the world for a combat              | `worldRoundsPerCombat`                        | 0                                           |
| Where the incapacitated are                   | `incapacitated`                               | At the settlement                           |
| Distance for helping                          | `recovery.reach`                              | 0, the same tile                            |
| What buildings and the settlement offer       | `recovery.facilities`, `settlementFacilities` | Camp, medical center; the settlement itself |
| Procedure behind stabilizing in combat        | `recovery.stabilization`                      | `stabilize`                                 |
| Points for accepting and claiming quests      | `encounters.actionCosts`                      | 0                                           |
| Points for collecting, sight                  | Session settings                              | 1, and 1 tile                               |
| Building in the field, rounding, cancellation | Construction settings                         | 1 tile, up, 50 %                            |

## Projections

For screens. They only read: no projection changes a state or uses a random number, and none tells what the party does not
know. Interfaces show them and send commands. They never calculate a rule, a cost or a chance.

| Function                       | Tells                                                                               |
| ------------------------------ | ----------------------------------------------------------------------------------- |
| `describeCampaign`             | Mode, revision, level, rounds, phase, whose turn it is, budgets, order              |
| `describeCampaignParty`        | Each character: owner, position, condition, statistics, effects, inventory          |
| `describeCampaignActions`      | Actions of the turn, each with its command and why it would be refused              |
| `describeExploration`          | Tiles in reach, known caches                                                        |
| `previewCampaignMovement`      | Way and cost to a tile                                                              |
| `describeCampaignCombat`       | Arena, combatants, health, tiles in reach, abilities                                |
| `previewCampaignAbility`       | Targets and chances of an ability                                                   |
| `describeCampaignEncounters`   | Known encounters, choices, obstacles, chances, costs, risks                         |
| `describeCampaignQuests`       | Accepted and available quests, objectives, rewards that are due                     |
| `describeCampaignConstruction` | Buildings, projects, and every plan with command, cost, chances, obstacle, approval |
| `describeCampaignProposals`    | Votes, and what is missing                                                          |
| `describeCampaignDivine`       | Patrons, favor, temple, wraths                                                      |
| `describeCampaignRecovery`     | Procedures for one helper and one patient, with command and refusal                 |
| `campaignBoard`                | The board of the current mode, without unknown tiles                                |

## Saving

`serializeCampaign` returns JSON data with `version: 1`. Every part has a version of its own. `deserializeCampaign(data, rules)`
restores each part with the function of its owner and then checks what only the whole can show:

- a combat, a suspended session and an encounter that waits for it exist together or not at all;
- effects on enemies belong to an enemy of the running combat;
- the temple of the settlement and that of the divine system are the same;
- open tiles belong to structures that stand; levels belong to milestones;
- proposals are current and could have been made;
- nothing is left to happen. A save in the middle of a transaction cannot exist.

Anything else throws `RangeError`. Restoring rolls, delivers and publishes nothing.

### For a save system

- Save after a command, whole, together with the identifier and version of the content. The rules are not in the save.
- Changed or removed content can make a save invalid. There are no migrations yet.
- The state grows slowly: past effects, choices and milestones are remembered.
- Database, save slots and hosting are not part of this.

### For the interface

- Send the revision that was shown. After `stale-command`, show the new state and ask again.
- Take the reasons of refusals from the projections, before somebody presses anything.
- Every player needs their own way to vote. The rules ask people, and an interface can only collect the answers.
- Play `events` in order. The state is already the final one.

## Assessment before the work

At commit `868f9ef`, the 1,715 tests of `game-core`, `game-content` and `web` passed. The five systems were complete and tested alone, and nothing joined them.

| Found                                           | Solved with                                                      |
| ----------------------------------------------- | ---------------------------------------------------------------- |
| No step of the session changed eligibility      | `setSessionEligibility`                                          |
| `applyLevelMilestone` returned no event         | `raisePartyLevel`, `party-level-raised`                          |
| Nobody could be moved without a way             | `relocateCharacter`, `character-relocated`                       |
| The world clock had no step that returns events | `passWorldRounds`                                                |
| Approvals did not say what they were for        | Proposals. Construction only gets the flag for the exact command |
| No event for the beginning of a combat          | The coordinator starts it, so it needs none                      |
| No event for a failed construction              | Still missing. `factsOf` can tell quests                         |
| Modifiers have no target for attack and damage  | Still missing. Content uses skills, as before                    |
| Interventions do not work in combat             | Still missing. They are refused with `exploration-suspended`     |

```mermaid
flowchart LR
  steps[Steps of the session] --> contexts[Contexts and modifiers] --> transaction[Transaction]
  proposals[Proposals] --> commands
  transaction --> commands[Commands, directives] --> content[Policies, diagnostic campaign]
  content --> scenarios[Scenario tests]
  commands --> projections[Projections] --> page[Gameplay Sandbox]
  commands --> saving[Saving] --> page
```

## Limits

- One combat at a time, and everybody waits for it.
- Deadlines of encounters follow the world clock only.
- Sites of the settlement have no coordinates.
- No content exists yet for a temple of Hephaestus. His multipliers are tested with a wrath put into the state.

## Tests

`packages/game-content/tests/campaign`: the integration scenarios of the specification (`scenarios.test.ts`, numbered as
there), projections, saves and policies, all with real content. `packages/game-core/tests/session/coordination.test.ts`: the
new steps of the session.
