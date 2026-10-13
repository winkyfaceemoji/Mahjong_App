# 0002. Two-page flow (lobby to game page) with a sessionStorage rejoin token

Status: Accepted

## Context

Navigating from the lobby (`index.html`) to the game page destroys the Socket.IO
connection, so the server would otherwise lose track of which socket owns which seat.
A mid-game page refresh has the same problem.

## Decision

Keep two pages. Each player stores a random per-seat token in `sessionStorage`
(`'mahjong'`), and the game page re-binds its seat by emitting `rejoin { code, token }`.
The same path handles mid-game refresh and reconnect.

Rejected: merging lobby and game into a single page.

## Consequences

- "Simplifying" to one page breaks both game start and reconnection; don't.
- The per-seat room token is unrelated to the account session token (see the
  accounts rule).
- Both the 2D and 3D game pages boot by reading the session token and emitting
  `rejoin`; a missing token redirects to `/`.
