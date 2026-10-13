---
paths:
  - "accounts.js"
  - "public/index.html"
  - "test/accounts.test.js"
---

# Accounts, sessions, balance

## Posture

- A 4-digit PIN is weak by design: this is fake-money fun among friends, not real
  authentication. The mitigations (scrypt + per-user salt, constant-time compare,
  escalating lockouts, in-memory sessions) are what make it acceptable; don't weaken
  them.
- PIN hashing uses promisified async `scrypt` on purpose, so a burst of logins can't
  block the event loop and freeze live games.

## Invariants

- Identity is the lower-cased name (`Josh` = `josh`); `display` keeps the original
  casing for UI only.
- Registration and login share one entry point (`loginOrRegister`): an unknown name
  is auto-created.
- Lockout escalates: after 5 wrong PINs the per-window count resets but `lockLevel`
  persists, so durations double (1m, 2m, 4m, ... capped at 1h). A successful login
  clears the history; idle history expires after 1h.
- Sessions live only in memory. A restart invalidates every token; clients get
  "Session expired" and must log in again. Balances survive (SQLite).
- The session sweeper interval is `.unref()`'d so it never keeps the process or a
  test alive.
- Match points are not the wallet: `endGame` updates both, but only `balance`
  persists. `addToBalance` floors at 0, never negative.
- `open()` is re-entrant (closes and reopens; tests point it at a temp DB). Tables
  are created idempotently so existing DBs upgrade in place.
- The account session token is separate from the per-seat room token (ADR 0002).

## Lobby (index.html)

- The 3D toggle is a per-browser `localStorage 'mahjong3d'` preference read by
  `gamePage()`; the rejoin token lives in `sessionStorage 'mahjong'` (ADR 0002).

## Tests

- `accounts.test.js` covers the store only. The socket wiring and the browser login UI
  have no automated tests; verify them manually.
