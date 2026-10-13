---
paths:
  - "server.js"
  - "public/game.js"
  - "public/game.html"
  - "public/js3d/hud.js"
  - "test/vote.test.js"
---

# Match flow and between-hands votes

## Rotation

- The dealer keeps the deal (連莊, `dealerStreak++`) on a draw OR a dealer win. Only a
  non-dealer win passes the deal and increments `dealerPasses`; the round wind
  advances once per full lap (`dealerPasses % n === 0`).
- `matchWillEndAfter` (projection) and `advanceDealer` (actual rotation) must apply
  the *same* repeat rule, or the projected match end and the real rotation disagree.
- The match ends after `matchRounds * n` passes. Only `1 | 2 | 4` rounds are accepted.

## Match end

- `matchOver` is decided at hand end in `endGame`, so the final hand emits `gameOver`
  with `matchOver: true` + `standings`. There is no separate `matchOver` event on the
  rounds-complete path; the standalone `matchOver` event only comes from
  `finishMatch` (unanimous End Match vote). Clients must handle both.
- Match points (`player.points`) are per-room and reset by `startMatch`, not by
  `returnToLobby`. Account balances persist separately (see the accounts rule).

## Votes

- Next Hand and End Match are both unanimous over *connected humans*
  (`votingHumans` excludes bots and disconnected seats). A lone human is instantly
  unanimous.
- The check is also gated on `humans.length > 0`, so a room with no connected humans
  never auto-advances.
- The two votes are mutually exclusive per player: casting one deletes the other, on
  the server (authoritative) and optimistically on the client.
- `broadcastVoteTallies` always emits `nextVoteUpdate` and `endVoteUpdate` together so
  both buttons update in lockstep.
- Votes require `state === 'finished' && !matchOver`; anything else is a no-op.
  Clients reset their local vote state on every `gameOver`.
