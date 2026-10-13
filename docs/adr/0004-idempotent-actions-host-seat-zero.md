# 0004. Server actions are idempotent; the host is always seat 0

Status: Accepted

## Context

Clients can emit the same action more than once (retries, double-clicks, reconnects).
Host-only controls need a stable way to identify the host.

## Decision

Make every server action safe to receive twice: passes are a `Set`, and discards and
claims are validated against phase and turn. When a player leaves, the server reorders
seats so a human always holds seat 0, which is the host.

Rejected: trusting clients to emit exactly once.

## Consequences

- New socket handlers must validate phase/turn/seat and tolerate duplicates.
- Seat reshuffles emit `identityUpdate` so clients re-learn their own index.
