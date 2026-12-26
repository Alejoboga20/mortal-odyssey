# 4. PostgreSQL as the sole database

Status: accepted (2026-12-26)

## Context

The game will need relational data (users, memberships) and large, evolving documents (game state).

## Decision

Use PostgreSQL for both, with JSONB for serialized state, accessed through Prisma in
`packages/database`. No other data store.

## Consequences

- One system to run, back up and reason about, with transactions across both kinds of data.
- The contents of JSONB documents need versioning and validation in the application.
- Another store, such as a cache, requires a demonstrated need and a new record.
- Prisma 7 was chosen over the newly released 8; moving later means rewriting queries.
