# 1. TypeScript monorepo with pnpm and Turborepo

Status: accepted (2026-12-26)

## Context

The client and the server must share game rules, content and network contracts. Much of the work will
be done by AI agents, which benefit from one repository with explicit boundaries.

## Decision

One TypeScript repository using pnpm workspaces and Turborepo. Shared packages are compiled with `tsc`
and consumed only through their `exports`. All code is ES modules.

## Consequences

- A contract change and both of its consumers fit in one commit and are type-checked together.
- pnpm rejects undeclared imports; Turborepo orders and caches tasks.
- Shared packages must be built before use. Turborepo does this, but running a tool directly inside a
  package requires building its dependencies first.
