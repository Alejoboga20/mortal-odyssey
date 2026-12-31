# 15. One coordinator with a queue joins the gameplay systems

Status: proposed (2026-12-31).

## Context

Five systems were built in parallel. They never import each other, return requests and events, and keep their own states.
Something has to carry these messages, for all of them or none, in an order that is always the same. The rules also ask
people for approval, which no system can check, because none knows who plays.

## Decision

- `packages/game-core/src/campaign` holds all states side by side in one immutable `CampaignState`, and copies nothing.
- Players have one entrance, `executeCampaignCommand`. One command is one transaction and raises the revision by one.
- Requests and events go through one queue, first in, first out, and each event visits the systems in a fixed order.
- What the host decides is a `CampaignDirective`, with a function of its own, so that it cannot be mistaken for a command.
- Proposals and votes belong to the coordinator. An approval contains the exact command.
- What the design leaves open is a policy without a default. Content chooses, and marks it as provisional.

Rejected: an event bus with subscriptions, because the order would depend on who subscribed first; systems that call each
other, because every pair would need its own rules for refusals; a copy of important values in the campaign, because copies
disagree; and undo steps, because immutable states make them unnecessary.

## Consequences

- A new system is added in the transaction, the saving and the projections. The compiler asks about new shared events.
- Every command recalculates what follows from the states. That is cheap for four characters.
- Screens and the server depend on projections and commands, not on the states of the systems.
- One save holds everything, and it can only be restored whole.
