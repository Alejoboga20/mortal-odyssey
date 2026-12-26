# 11. Deterministic randomness with xoshiro128\*\* and named streams

Status: proposed (2026-12-26)

## Context

Future rules need dice, tables and generated content whose results can be reproduced, saved and tested.
`Math.random` cannot be seeded or saved. The rules run in Node.js and in browsers, so the results must not
depend on the engine.

## Decision

- `game-core` contains its own generator, xoshiro128\*\* 1.1. It needs only 32-bit operations, which
  JavaScript defines exactly, and its state is four 32-bit integers, which JSON represents exactly.
- Seeds are strings. MurmurHash3 x86_128 turns a seed, or a seed and a stream path, into a state.
- Streams depend only on the root seed and their path, never on the state of another generator.
- Functions receive a `RandomSource`. There is no shared generator.
- A saved state names its algorithm and a version, which covers everything that affects results, including
  how many numbers each function draws.

PCG32 was not chosen: it needs 64-bit multiplication, so `BigInt` or emulation. A dependency was not
chosen: the two algorithms are short enough to audit and to check against their reference code.

## Consequences

- Changing how a function draws numbers is a breaking change for saved states and needs a new version.
- The generator is predictable. It is unsuitable for security, and its state must stay on the server in
  online play.
- Streams are separate, but nothing proves that they are statistically independent or never overlap.
