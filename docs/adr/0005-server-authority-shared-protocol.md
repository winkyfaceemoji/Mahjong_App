# 0005. Server is the single source of truth; 2D and 3D clients share one protocol

Status: Accepted

## Context

An experimental first-person 3D client was added alongside the default 2D board.
Two clients carrying their own game logic would drift apart in rules and behaviour.

## Decision

All game logic lives on the server (`server.js`). The 2D and 3D clients speak the
identical Socket.IO protocol and only render state and collect input. Client-side
rules code only decides which affordances to offer; the server re-validates every
action. DOM/logic that both clients need lives once in `public/shared/`.

Rejected: per-client logic forks.

## Consequences

- A feature is built once on the server and mirrored by each client.
- The only 3D-specific events (`playerLook`, `interactState`) are cosmetic relays; the
  2D client ignores them.
- Don't fork shared widgets (hand dock, indicators, rules helpers) per client.
