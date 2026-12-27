# Character and Profession System

Characters, professions, attributes, skills, derived statistics, health, the party of four, who controls whom, and
levels. The rules are in `packages/game-core/src/characters`, the data in `packages/game-content/src/characters`.

The [Game Design Document](game-design/GAME_DESIGN_DOCUMENT.md) (GDD) decides what the game is. **All numbers here are
provisional**, and [some of them are placeholders](#provisional-balance).

## Quick start

```ts
import { CHARACTER_DEFINITIONS } from '@mortal-odyssey/game-content';
import {
  allocatePoints,
  applyLevelMilestone,
  createCharacter,
  createCharacterCatalog,
  createParty,
  distributeCharacters,
  getPartyCharacter,
  resolveCharacterStatistics,
  updatePartyCharacter,
} from '@mortal-odyssey/game-core';

const catalog = createCharacterCatalog(CHARACTER_DEFINITIONS);

const daidala = createCharacter(catalog, {
  id: 'character-1',
  name: 'Daidala',
  professionId: 'engineer',
  allocation: { attributes: { INT: 2, CON: 2 } },
});
let party = createParty(catalog, [daidala, second, third, fourth]);
const ownership = distributeCharacters(
  party.characters.map(({ id }) => id),
  ['player-1', 'player-2'],
);

party = applyLevelMilestone(catalog, party, 'labyrinth:act-1');
const stronger = allocatePoints(catalog, getPartyCharacter(party, 'character-1'), {
  attributes: { INT: 1 },
  skills: { engineering: 2 },
});
party = updatePartyCharacter(catalog, party, stronger);

const statistics = resolveCharacterStatistics(catalog, stronger, modifiers);
```

## Architecture

```mermaid
flowchart LR
  content[game-content<br/>CHARACTER_DEFINITIONS] --> catalog[CharacterCatalog<br/>validated]
  catalog --> operations[create, allocate,<br/>health, milestones]
  operations --> party[Party<br/>4 characters, milestones]
  catalog --> resolve[resolveCharacterStatistics]
  party --> resolve
  external[CharacterModifier list<br/>from other systems] --> resolve
  resolve --> view[CharacterStatisticsView] --> consumers[Turns, inventory,<br/>checks, combat]
  ownership[CharacterOwnership] -.->|character identifiers| party
```

| Module                          | Responsibility                                              |
| ------------------------------- | ----------------------------------------------------------- |
| `attributes.ts`                 | The six attributes and the modifier of a score              |
| `definitions.ts`, `catalog.ts`  | Shape of the content, and its validation                    |
| `character.ts`, `creation.ts`   | State of a character, creation, points, permanent values    |
| `modifiers.ts`, `statistics.ts` | External modifiers, and everything calculated with them     |
| `health.ts`                     | Bounded current health                                      |
| `party.ts`, `ownership.ts`      | Four characters and their milestones, and who controls them |
| `errors.ts`, `validation.ts`    | `CharacterError`, and checks of untrusted values            |

- Every operation is a pure function. It returns a new value, or throws a `CharacterError` and changes nothing.
  `error.code` is stable and meant for programs; `error.message` is for developers.
- `CharacterError` is a `RangeError`, like the errors of the rest of `game-core`.
- Only what cannot be calculated is stored. Base values, statistics and available points follow from the character and
  the catalog, so they cannot contradict each other.

### State of a character

| Part                     | Fields                                   | Changes                          |
| ------------------------ | ---------------------------------------- | -------------------------------- |
| `CharacterIdentity`      | `id`, `name`, `professionId`             | `id` and `professionId` never    |
| `CharacterBuild`         | `allocatedAttributes`, `allocatedSkills` | When the player allocates points |
| `CharacterCampaignState` | `level`, `currentHealth`                 | During the campaign              |

The profession is referenced, never copied. Identifiers of all kinds have 1 to 100 letters, digits or `._:-`, and begin
with a letter or digit.

## Attributes and modifiers

`STR`, `DEX`, `CON`, `INT`, `WIS` and `CHA`. A **score** (such as 8) is not a **modifier** (such as +1), and checks use
the modifier.

| Value           | Is                                | From                          |
| --------------- | --------------------------------- | ----------------------------- |
| Base score      | The profession's                  | `baseAttributes`              |
| Permanent score | Base + allocated points           | `permanentAttributes`         |
| Effective score | Permanent + external modifiers    | `CharacterStatisticsView`     |
| Modifier        | `floor((score - neutral) / step)` | `attributeModifier`, the view |

With the provisional rule (neutral 5, step 2) this gives the table of GDD section 07: 1–2 → −2 up to 13–14 → +4. The
formula continues beyond both ends of that table, because external modifiers can go there.

## Professions

A `ProfessionDefinition` is data: identity, base attributes, affinities, starting skills, techniques, optional
statistic bonuses and metadata. This is the engineer:

```ts
{
  id: 'engineer',
  name: 'Engineer',
  description: 'Construction, mechanisms, repair and fabrication.',
  baseAttributes: { STR: 4, DEX: 6, CON: 5, INT: 8, WIS: 5, CHA: 4 },
  affinities: { attributeIds: ['INT'], skillIds: ['engineering', 'fabrication'] },
  startingSkills: { engineering: 4, fabrication: 4 },
  techniqueIds: ['improvised-defense'],
  metadata: FROM_GDD,
}
```

- Another profession is another entry. No code mentions a profession.
- Affinities describe. The advantage itself is in the numbers.
- A profession never blocks a fundamental action: there is no such field. Only techniques are exclusive.
- `metadata.balance` says whether product has approved the numbers. None are.

### Techniques

A `TechniqueDefinition` is a reference with a name and a minimum level. `eligibleTechniques` lists those of the
profession that the level allows. Costs, targets, cooldowns and effects belong to a future ability system. The content
has one example per profession. The others in GDD section 09 (Side Effects, Forceful Argument, Heretic mark, Inflation,
Irresistible Offer, Boarding) are left for content design.

## Skills

The 18 candidates of GDD section 07, each with its usual attribute. A character has a value for every skill: what the
profession starts with, or 0, plus allocated points. Skills outside the profession cost the same and have the same
limits. The value is the number a check adds.

## Creation and points

`createCharacter` checks the profession, identifier, name, budget and limits, and returns a character of level 1 with
full health. Points may be left for later. `allocatePoints` spends them, and `availablePoints` says how many there are.
Points cannot be taken back.

| Limit                             | Defined in                                          |
| --------------------------------- | --------------------------------------------------- |
| Points at creation                | `rules.levels[0]`: `attributePoints`, `skillPoints` |
| Points per level                  | The other entries of `rules.levels`, added up       |
| Highest permanent score and skill | `attributeMaximum`, `skillMaximum` of the level     |
| Lowest base score                 | `rules.attributeMinimum`                            |

External modifiers do not count towards these limits.

## Derived statistics

```text
statistic = base + sum(factor × attribute modifier) + profession bonus + level bonuses + external modifiers
```

and then at least `minimum`, if there is one. Bases, factors and minimums are data in `rules.statistics`.

| Statistic               | Meaning                                                             |
| ----------------------- | ------------------------------------------------------------------- |
| `maximumHealth`         | Upper bound of the current health. Never below 1                    |
| `defense`               | Threshold for hits. Combat decides how it is used                   |
| `armor`                 | Mitigation after a hit. Combat decides how it is used               |
| `movementModifier`      | Added to movement points, which the turns own                       |
| `actionModifier`        | Added to action points, which the turns own                         |
| `initiativeModifier`    | Added to the initiative roll. **Already contains** the DEX modifier |
| `inventorySlotModifier` | Added to the inventory slots, which the inventory owns              |

There is no statistic for the carrying limit of a single resource, such as more wood for a strong character. The
GDD mentions the idea without a rule.

### External modifiers

Other systems pass a list of `CharacterModifier` to each calculation. Characters never store it.

```ts
const modifiers: CharacterModifier[] = [
  {
    id: 'equipment:bronze-shield-17',
    source: 'equipment',
    target: { type: 'statistic', id: 'defense' },
    value: 2,
  },
];
```

- **Sources:** `equipment`, `technique`, `divine-favor`, `temple-blessing`, `divine-wrath`, `injury`, `fatigue`,
  `status-effect`, `environment`. They explain a number and do not change how it is applied.
- **Targets:** an attribute, a skill of the catalog, or a statistic.
- **Stacking (provisional):** everything adds up, whatever the source. There are no percentages, and nothing replaces
  or caps anything else. The GDD leaves stacking open.
- **Order:** effective attributes, then their modifiers, then skills, then statistics, then minimums. So +2 DEX can also
  raise defense and initiative. The order of the list does not matter.
- **Validation:** values are integers. Unknown sources and targets are rejected.
- **No double application:** two modifiers with the same `id` are rejected. Take the `id` from what causes the modifier,
  such as an item instance, and use one per target. This cannot detect one effect with two identifiers.
- Effective attributes and skills have no bounds, and can be negative.

## Health

`changeCharacterHealth` adds or subtracts and stays between 0 and the maximum. Nothing here says what 0 means: downed,
stabilized and incapacitated characters belong to combat and recovery, and there is no permanent death.

The maximum depends on external modifiers, so pass the current ones to every health operation. When they change:

- A higher maximum does not heal. That includes levels and points in CON. This is provisional.
- After a modifier ends, call `limitCharacterHealth`. The view never shows more than the maximum, but until the state
  itself is limited, putting the same item on again would bring the health back.

`deserializeCharacter` accepts a current health above the maximum without modifiers, because an item can explain it.

## Party

`createParty` accepts exactly four valid characters of level 1 with different identifiers. Professions may repeat. The
order is stable and is not the order of turns. `updatePartyCharacter` replaces the state of one character, and rejects
another profession or a level of its own. The number of human players appears nowhere in a party.

## Ownership

```text
device  --input system-->  player slot  --client-->  HumanPlayerId  --CharacterOwnership-->  CharacterId
```

`CharacterOwnership` is a value of its own, so changing it cannot change a character. A `HumanPlayerId` is an open
identifier. The client maps its slots to it, and a device that disconnects changes nothing here.

- `distributeCharacters` deals 4, 2 + 2, 2 + 1 + 1 or 1 + 1 + 1 + 1. Use it again when the number of humans changes, for
  example when a campaign is resumed.
- `reassignCharacters` applies one or more changes at once, so two characters can be exchanged in one call.
- Every ownership is complete: each character has one human player who takes part, and each of them has a character. Before
  play begins, there is simply no ownership yet.

The Board Sandbox keeps its own `party.ts`, bound to input slots and four fixed identifiers. Its automatic exchange when
a player would be left without a character is a diagnostic rule, and was not taken over.

## Milestones and levels

`applyLevelMilestone` raises all four characters by one level. It is the only way to gain levels: there is no experience,
and nothing else calls it. The caller, a future quest system, decides that a milestone was reached.

- `party.milestoneIds` records what was applied. The same identifier is rejected a second time.
- The level is the number of milestones plus 1, and data that says otherwise is rejected.
- A level grants points, higher limits, statistic bonuses and techniques, as `rules.levels` and `minimumLevel` say.
- A new campaign begins with a new party.

## Serialization

| State                | Store                   | Restore                                          |
| -------------------- | ----------------------- | ------------------------------------------------ |
| `Character`          | As it is                | `deserializeCharacter(catalog, data)`            |
| `Party`              | `serializeParty(party)` | `deserializeParty(catalog, data)`. Has a version |
| `CharacterOwnership` | As it is                | `deserializeOwnership(characterIds, data)`       |

Restoring checks everything that creation checks, and drops unknown fields. A `CharacterCatalog` contains Maps and is not
state. Store the version of the content with a save: after a change of balance, an old character can have other
statistics, or exceed a lower limit and be rejected. Migrating saves is undecided.

## Integration contracts

Other systems read a `CharacterStatisticsView` from `resolveCharacterStatistics`: plain data with `characterId`,
`professionId`, `level`, `attributes`, `attributeModifiers`, `skills`, `currentHealth` and the seven statistics.
Compared with the conceptual contract of the specification, it adds the last four statistics.

| System       | Takes                                                                             | Supplies                               |
| ------------ | --------------------------------------------------------------------------------- | -------------------------------------- |
| Turns        | Character identifiers, `movementModifier`, `actionModifier`, `initiativeModifier` |                                        |
| Inventory    | Character identifiers, `inventorySlotModifier`                                    | `CharacterModifier` for equipped items |
| Skill checks | `skillModifiers(catalog, view, skillId, attributeId?)`                            |                                        |
| Combat       | `defense`, `armor`, health operations                                             | `CharacterModifier` for effects        |

A coordinator connects them, and none has to import another. It must apply each effect in one place only:

- A modifier passed to `resolveCharacterStatistics` is already in the view. Do not add it again to a check or a budget.
  To show an item separately in the explanation of a check, give it to the check and not to the character.
- Do not add the DEX modifier to `initiativeModifier`.
- An item that adds inventory slots goes through the character or directly to the inventory, never both.

## Provisional balance

Everything is in `packages/game-content/src/characters`. The tests of `game-core` use numbers of their own.

| From an example in the GDD                                      | Placeholder, chosen only so that the system runs                      |
| --------------------------------------------------------------- | --------------------------------------------------------------------- |
| Modifier table                                                  | Maximum health 20 + 4 × CON modifier, and +4 per level                |
| Four attribute points at creation, scores from 1 to 10          | Defense 10 + DEX modifier, armor 0                                    |
| Base attributes of engineer, physician, philosopher and soldier | Base attributes of hunter, priest, merchant and navigator             |
| Engineering +4 of the engineer                                  | 4 in every other skill of affinity                                    |
| Levels 1 to 5, for a short campaign                             | 1 attribute and 2 skill points per level, none for skills at creation |
| Initiative with the DEX modifier                                | Limits per level: attributes 10 to 14, skills 6 to 10                 |
|                                                                 | All techniques from level 1                                           |

Professions with more skills of affinity start with more points in total: 20 for the hunter, 4 for the priest. This is
not balanced.

## Open decisions

- Base attributes, starting skills, health and defense formulas, points and techniques per level.
- Whether creation must spend all points, and whether points can ever be taken back.
- Whether a level heals.
- Stacking, bounds of effective values, and bonuses for carrying single resources.
- What happens when a human player gives away their last character. It is rejected now.
- Starting equipment, patrons, and the version and migration of content in saves.

## Testing

`pnpm --filter @mortal-odyssey/game-core test` and `pnpm --filter @mortal-odyssey/game-content test`.
