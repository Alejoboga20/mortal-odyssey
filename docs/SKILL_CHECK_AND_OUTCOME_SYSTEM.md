# Skill checks and outcomes

Resolves "die + modifiers against a difficulty" into one of five outcomes, in
`packages/game-core/src/skill-checks`. It answers three questions: which modifiers apply, how likely each
outcome is, and which one occurred. It never decides what the outcome does to the game.

The rules come from sections 07 and 08 of the
[Game Design Document](game-design/GAME_DESIGN_DOCUMENT.md). Rolls come from the existing
[dice and generator](RANDOMNESS_AND_DICE.md).

```ts
import {
  calculateOutcomeProbabilities,
  createRandom,
  PROVISIONAL_D20_OUTCOME_POLICY,
  resolveSkillCheck,
  type SkillCheckSpecification,
} from '@mortal-odyssey/game-core';

const check: SkillCheckSpecification = {
  checkId: 'repair-bridge',
  dice: { count: 1, sides: 20 },
  difficulty: 15,
  modifiers: [
    { id: 'attribute.intellect', source: 'attribute', label: 'attribute.intellect', value: 1 },
    { id: 'skill.engineering', source: 'skill', label: 'skill.engineering', value: 4 },
    { id: 'equipment.tools', source: 'equipment', label: 'equipment.tools', value: 2 },
  ],
  policy: PROVISIONAL_D20_OUTCOME_POLICY,
};

calculateOutcomeProbabilities(check).fullSuccess; // 0.65, before committing
resolveSkillCheck(createRandom('my seed'), check).outcome; // 'success', 'partial-success', ...
```

## Functions

| Function                                          | Result                                                 | Draws     |
| ------------------------------------------------- | ------------------------------------------------------ | --------- |
| `resolveSkillCheck(random, specification)`        | Rolls and classifies: `SkillCheckResult`               | 1 integer |
| `evaluateSkillCheck(specification, recordedRoll)` | The same result for a natural roll that already exists | None      |
| `calculateOutcomeProbabilities(specification)`    | The exact chance of every outcome                      | None      |
| `aggregateCheckModifiers(modifiers, stacking?)`   | Every modifier, subtotals and total                    | None      |
| `supportedOutcomes(policy)`                       | The outcomes a policy can produce, from worst to best  | None      |
| `parseSkillCheckSpecification(data)`              | A validated, frozen copy of unknown data               | None      |

All are pure, except that `resolveSkillCheck` advances the generator it receives.

## Specification

| Field        | Meaning                                                                       |
| ------------ | ----------------------------------------------------------------------------- |
| `checkId`    | Identifies the check in its result. Not interpreted                           |
| `dice`       | One die of 2 or more sides. Its own `modifier` must be absent or 0: see below |
| `difficulty` | The total needed for a success                                                |
| `modifiers`  | Numbers that their owners already worked out                                  |
| `stacking`   | How modifiers combine. Optional: `additive`                                   |
| `policy`     | Which outcomes exist and when. Always explicit: there is no default           |

A modifier inside `dice` would be missing from the explanation, so it is rejected instead of added.

Invalid input is never corrected. Malformed data throws `TypeError` and values that are not allowed throw
`RangeError`, always before drawing. Every function validates, so calling `parseSkillCheckSpecification`
first is only useful to check content early. Unknown fields are dropped.

Values are integers up to 1,000,000 either way (`MAX_CHECK_VALUE`), and a check has at most 1,000 modifiers.
These limits are technical. The bounds that the game will use are undecided.

## Modifiers

A modifier has an `id`, a `source`, a `label` and an integer `value`, which can be negative or zero.

- **`source`** is one of `CHECK_MODIFIER_SOURCES`. Only `attribute` and `skill` are read, for their
  subtotals. The rest is information. Naming a source does not mean that its system exists.
- **`label`** is carried to the result and never read. Use a translation key, not a sentence.

### Aggregation

`additive`, the provisional and only policy: every modifier counts in full, whatever its source. The result
keeps every entry in the order supplied, zeros included, with the sums `attribute`, `skill`, `additional`
(everything else) and `total`. The order never changes the total.

A repeated `id` is rejected, so the same benefit cannot be added twice by accident. The engine cannot notice
one benefit under two identifiers. For example, if a skill value already includes the bonus of a profession,
do not also supply a `profession` modifier. Stable identifiers such as `skill.engineering` help.

A different rule, such as "only the highest of each source", would be another value of `ModifierStacking`.

## Difficulty

```text
total  = natural roll + modifiers.total
margin = total - difficulty
```

A margin of zero or more is a success. The number belongs to each check. There are no global tiers and no
difficulty modes. The numbers in this document and in the tests are examples.

## Outcomes

`critical-failure`, `failure`, `partial-success`, `success`, `critical-success`: see `CHECK_OUTCOMES`.

An `OutcomePolicy` has an `id` and three rules, each of which can be `null`:

```ts
const policy: OutcomePolicy = {
  id: 'my-policy',
  criticalFailure: { naturalAtMost: 1, condition: 'always' },
  partialSuccess: { maxShortfall: 3 },
  criticalSuccess: { naturalAtLeast: 20, condition: 'with-qualifying-total' },
};
```

Success and failure always exist. Each of the others exists exactly when its rule does, which gives eight
possible sets. The set is derived from the rules, so the two cannot contradict each other. A rule left out
is rejected: write `null`.

### Order of the rules

1. The total gives `success`, `partial-success` or `failure`.
2. A natural roll in a critical range replaces it, if the condition of that rule holds.
3. The two critical ranges cannot overlap, so there is never a choice between them.

### Critical results

They depend on the natural roll, before modifiers.

| Condition               | Critical success                      | Critical failure                      |
| ----------------------- | ------------------------------------- | ------------------------------------- |
| `always`                | Whatever the total                    | Whatever the total                    |
| `with-qualifying-total` | Only if the total is itself a success | Only if the total is itself a failure |

When the total does not qualify, it decides. A natural 1 whose total is a partial success stays a partial
success. A range must leave at least one face outside it, and must cover at least one.

With `always`, a natural 20 succeeds however high the difficulty is. Whether an action is possible at all
is for the caller to decide before resolving a check.

### Partial success

A total from 1 to `maxShortfall` points below the difficulty. Critical rules with `always` go first.

### Disabled outcomes

| Disabled           | What happens instead                                         |
| ------------------ | ------------------------------------------------------------ |
| `critical-success` | The total decides                                            |
| `critical-failure` | The total decides                                            |
| `partial-success`  | A total below the difficulty is a failure, by however little |

### Policies included

- `BINARY_OUTCOME_POLICY`: success or failure.
- `PROVISIONAL_D20_OUTCOME_POLICY`: the illustrative model of the Game Design Document. Natural 1 and 20
  always critical, partial success up to three points below. **Provisional:** it awaits playtesting.

## Result

`SkillCheckResult` holds the data for an explanation such as this one, and no text for it:

```text
Difficulty: 15                 difficulty
D20 roll:          11          naturalRoll, dice
Intellect:         +1          modifiers.entries[0], modifiers.attribute
Engineering:       +4          modifiers.entries[1], modifiers.skill
Tools:             +2          modifiers.entries[2], modifiers.additional
Final result:      18          total, margin (3)
Outcome:           Success     outcome, decidedBy, policy
```

`decidedBy` is `natural-roll` when a critical rule applied and `total` otherwise. It explains a failure whose
total was high enough. `dice` is the `DiceRollResult` of the dice engine.

## Probabilities

Every face of the die is classified by the function that classifies real rolls, so both always agree. There
is no sampling.

For the check above:

| Outcome          | Natural rolls | `rollsByOutcome` | `byOutcome` |
| ---------------- | ------------- | ---------------: | ----------: |
| Critical failure | 1             |                1 |        0.05 |
| Failure          | 2–4           |                3 |        0.15 |
| Partial success  | 5–7           |                3 |        0.15 |
| Success          | 8–19          |               12 |        0.60 |
| Critical success | 20            |                1 |        0.05 |

- `fullSuccess` (0.65) includes critical success, and `anyFailure` (0.2) includes critical failure.
- `rollsByOutcome` holds exact integers. The probabilities are those numbers divided by `possibleRolls`, so
  adding them can differ from 1 by floating-point rounding.
- An outcome with probability 0 is either disabled or out of reach. `supportedOutcomes` tells which.

## Determinism and storage

- The same specification and generator state give the same result. A check always draws one integer, whatever
  its modifiers, difficulty or policy. Changing that needs a new `RANDOM_VERSION`.
- Specifications, policies, probabilities and results are plain data that JSON keeps unchanged. Results are
  frozen and share nothing with their input.
- A result contains its whole policy, not only its `id`, so it stays readable after a policy changes.
- To check a stored result without rolling again, pass its specification and `naturalRoll` to
  `evaluateSkillCheck`.
- In online play the server rolls. `evaluateSkillCheck` must never receive a roll sent by a client.

## Integration

```text
validate the action → collect modifiers → reserve costs → resolveSkillCheck → apply consequences
```

Only the fourth step is here. The caller owns the order, atomicity and permissions.

| System                  | Supplies or does                                                                        |
| ----------------------- | --------------------------------------------------------------------------------------- |
| Characters              | One `attribute` modifier (the modifier, not the raw attribute) and one `skill` modifier |
| Inventory               | `equipment` modifiers of the items that apply                                           |
| Divine, survival, world | Their own modifiers, once those systems exist                                           |
| Turns                   | Authorizes the action and charges it, before the check                                  |
| Encounters, crafting    | Choose difficulty and policy, and turn the outcome into consequences                    |
| Interface               | Shows modifiers and probabilities before rolling, and the result after                  |

The engine imports none of them. Each adapts its own data to `CheckModifier`:

```ts
const toModifier = (skillId: string, value: number): CheckModifier => ({
  id: `skill.${skillId}`,
  source: 'skill',
  label: `skill.${skillId}`,
  value,
});
```

**Combat** has separate attack and damage rolls and is not a five-outcome check. It can reuse
`aggregateCheckModifiers`, and `evaluateSkillCheck` or `resolveSkillCheck` with a policy of its own if an
attack roll turns out to fit. Damage, armour and critical damage do not belong here.

## Provisional and undecided

| Matter                                                  | Now                                                   |
| ------------------------------------------------------- | ----------------------------------------------------- |
| Critical ranges, their condition, and the partial range | In each policy. The document's example is provisional |
| Stacking                                                | `additive`                                            |
| Difficulty values and the bounds of modifiers           | Undecided. Only technical limits                      |
| Which actions can have critical results                 | Undecided. Each check names its policy                |
| How probabilities are shown                             | Undecided. The data is available                      |

## Limitations

- One die per check. Dice pools, advantage and rerolls are rejected or absent: no rule asks for them.
- Critical results depend on the natural roll, not on how far the total is from the difficulty.
- Every policy has success and failure. "Fail forward" is a consequence, for the caller to apply.
- No opposed checks, group checks or automatic success.

## Tests

`packages/game-core/tests/skill-checks` classifies every face of a D20 for representative policies and
compares the probabilities with those results over a wide range of difficulties. `examples.ts` holds
diagnostic checks for engineering, medicine, investigation, persuasion, exploration and a ritual. They are
not game content.

```bash
pnpm --filter @mortal-odyssey/game-core test
```
