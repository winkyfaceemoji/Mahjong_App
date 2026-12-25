---
paths:
  - "server.js"
  - "bot.js"
---

# Server core: authority, sockets, rooms

See ADRs 0002 (rejoin token), 0003 (bot `g.seq` guard), 0004 (idempotent actions,
host = seat 0), 0005 (server is the single source of truth), 0006 (flowers).

## Invariants

- Every handler must tolerate duplicate emits and re-validate phase/turn/seat. Client
  affordances are hints only; `actionError` is the rejection path.
- Every state change goes through `broadcast()`: it bumps `g.seq`, (re)arms the turn
  clock, and schedules bots. Mutating state without a broadcast leaves bot timers and
  the clock stale.
- Every timer callback (turn timeout, claim/rob resolution, bot action) re-checks
  `rooms[room.code] === room && room.game === g` (bots also `g.seq === seq`) before
  mutating. Copy this guard into any new timer.
- Host-only lobby settings (timers, pace, bots, match length, ruleset) go through
  `requireHostWaiting`, so they are locked once the match starts. Bot pacing
  (`botTiming`) and the solo auto-pass rule are deliberately not host-configurable.
- Lobby inputs clamp client-side for UX, but the server re-clamps authoritatively.
  Never trust a client value.
- Two unrelated tokens exist: the per-seat room token (`genToken`, used by `rejoin`)
  and the account session token (`accounts.js`). Don't conflate them.
- `rejoin` must re-attach `socket.data.account`, or a returning logged-in player is
  treated as a guest (loses saved-ruleset access).
- A hand without `handOrder` is sent sorted with the drawn tile last. `organizeHand`
  clears `handOrder`; `handArranged` tells the client whether to offer Sort.
- `rejoin` re-sends `gameOver` when the hand is finished, or a refresh there would leave a
  table with no buttons.
- Rooms live only in memory; a restart clears every active room.

## Flowers and the drawn tile

- `drawFlowers` runs on every draw for all players. When it replaces a flower on the
  player's own turn it must also move `drawnGapId` and `lastDraw` to the replacement,
  or a self-draw won by the replacement is scored with the flower as the winning tile.
- `playFlower` is still handled but no client emits it (ADR 0006).
- `drawnGapId` drives three things: the right-hand gap in the dock, tsumogiri
  auto-discard, and the turn-clock arm key. Anything that changes it mid-turn affects
  all three, unless it re-keys `armedKey` the way `reorderHand` does.

## 3D cosmetic relays

- `playerLook` (rate-gated) and `interactState` are relayed with
  `socket.to(code).emit`, never back to the sender. `interactState` whitelists only
  `on`/`open` booleans. The last values are stored and replayed to late joiners via
  `sendSceneSnapshot`. They never touch game state.
