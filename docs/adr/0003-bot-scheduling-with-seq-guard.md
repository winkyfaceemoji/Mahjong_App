# 0003. Bots scheduled from broadcast() behind a g.seq generation counter

Status: Accepted

## Context

Standalone per-bot `setTimeout`s fired after the game state they were scheduled
against had already changed, so bots acted on stale turns.

## Decision

Schedule bot actions from inside `broadcast()`. Every broadcast bumps `g.seq`; each
scheduled callback captures `seq` and no-ops unless the room, game, `seq`, and state
are all still current.

Rejected: an unguarded `setTimeout` per bot.

## Consequences

- Any timer-driven action (bots, turn clock, claim/rob resolution) must re-verify
  `rooms[room.code] === room && room.game === g` (bots also `g.seq === seq`) before
  mutating state.
- State changes must go through `broadcast()` so stale bot timers are invalidated.
