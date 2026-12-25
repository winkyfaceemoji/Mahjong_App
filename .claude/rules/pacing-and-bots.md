---
paths:
  - "server.js"
  - "bot.js"
  - "test/timers.test.js"
  - "test/pace.test.js"
---

# Turn clock, react window, pace, bots

## Turn clock

- Bots are never put on the turn clock (`maybeArmTurnTimer` returns early for
  `p.isBot`), so a bot turn has `turnDeadline === null` and the client shows a ring
  with no digit. That is intended, not a bug.
- Clock on (`turnTimer > 0`): every human turn is bounded the same, connected or not.
  Clock off (`0`): a present player is never rushed; only a disconnected player on
  turn gets the `DISCONNECT_FALLBACK_MS` safety net, armed from the `disconnect`
  handler. `rejoin` cancels that fallback because the player is present again.
- The clock is armed at most once per turn, keyed on `currentTurn:drawnGapId`
  (`armedKey`), so organize/shuffle rebroadcasts don't reset it. A replacement draw
  (kong, flower) changes `drawnGapId` and re-arms the clock as a fresh draw. `reorderHand`
  nulls `drawnGapId` but re-keys `armedKey` first, so a drag can't buy a fresh clock
  (`timers.test.js` T3).
- `turnTotal` (the full window in ms) is sent so the client bar starts calibrated even
  when a `gameUpdate` arrives mid-window.
- `doDiscard` clears the turn timer first, so the clock stops the instant a player
  acts or is auto-acted.
- Auto-discard picks: the player's selected tile (`pendingDiscardId`, set by the
  `selectTile` emit), then the just-drawn tile, then the rightmost visible non-flower.
  The flower/last-tile fallbacks exist only so a degenerate hand can't stall a turn.

## React window and pace

- `autoPassOn` is true when `connectedHumans <= 1` OR `pace === 'fast'`. A solo game
  (or the lone human left after others drop) always auto-passes no-claim windows,
  whatever the pace setting says.
- In fast/solo, `autoPassNoClaimHumans` runs *before* the broadcast so a window that
  resolves instantly never flashes a stale claim countdown. Players who can claim
  still decide manually.
- In realistic multiplayer a non-responding player blocks the window until
  `claimDeadline`; that is the intended feel.
- The rob-the-kong window (`openRobWindow` / `resolveRob`) reuses the claim-window
  mechanism and `claimDeadline`.
- Client `liveClock` fallbacks (5 s claim, 30 s turn) are display-only; server timing
  uses `DEFAULT_REACT_TIMER` / room settings.

## Bots

- `botTiming` is locked to ~1 s (`SOLO_BOT_MS`, 900) when at most one human is connected,
  so a learner can follow; it was 300 ms before the lesson plan. Multiplayer uses
  `BOT_DELAY_MS`. Suites that play solo hands set `SOLO_BOT_MS` low.
- Levels: easy throws a random tile 12% of the time and passes 60% of claims; normal
  discards by tile usefulness; hard uses `rankDiscards` from `coach-core.js`. Normal and
  hard claim only when it brings them closer. Measured over 400 hands (easy, normal,
  hard, normal): 26 / 75 / 196 / 97 wins. Keep that order if you retune.
- `bot.js` is pure decision logic with no socket or room access; keep it that way.

## Tests

- `timers.test.js` / `pace.test.js` spawn their own server with low `BOT_DELAY_MS`
  (and `DISCONNECT_FALLBACK_MS=800` for timers) so timing is observable quickly.
  Assertions are timing-based; keep margins when changing delays.
