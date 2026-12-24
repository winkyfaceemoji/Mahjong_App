---
paths:
  - "public/shared/indicator-*.js"
  - "public/shared/indicator.css"
  - "public/js3d/token.js"
  - "test/indicator-core.test.js"
---

# Turn token and discard/claim panel

## Layering

- The 2D board hides the reveal panel in CSS; only 3D shows it. Its board halo still runs.

- Three deliberate layers: `indicator-core.js` is pure (no DOM, Three, or socket) and
  unit-tested in Node; `indicator-dom.js` holds the DOM widgets shared verbatim by 2D
  `game.js` and the 3D `hud.js`; `js3d/token.js` reimplements only the *visual* puck in
  Three.js but imports the same core helpers so timing and colours match exactly.
  Put logic in the core, not in the widgets.
- There is no socket protocol for this feature. Everything renders from existing
  `gameState` fields. Don't add events for it.

## Invariants

- The reveal is keyed off the discard tile's `id` changing, not the phase.
  `currentDiscard` returns `lastDiscard` in any phase, so auto-skipped discards that
  never enter a `'claim'` phase are still shown.
- `liveClock` is `null` on a bot turn (server arms no `turnDeadline` for bots), so the
  token shows a ring with no digit.
- Client claim affordances only decide what to offer; the server re-validates every
  claim.
- One-tap chow is offered only when exactly one chow option exists, with the discard
  tile excluded from `tileIds` (the server matches against the hand). Several options
  = `ambiguous`: no tap, the panel flares toward the per-option buttons.
- `localClaim` memoises on the `gameState` object reference. A new `gameUpdate` is a
  new object; mutating `gameState` in place will not trigger a recompute.
- A null-tile `update` clears the live claim immediately but lets an in-progress reveal
  finish its min-dwell. (A bare early return used to leave a stale tile, countdown, and
  80 ms timer running.)
- Restarting `ind-flash` needs a forced reflow (`void el.offsetWidth`) between removing
  and re-adding the class, or a second ambiguous tap won't animate.
- The 2D board halo uses `lastDiscardEl` captured in `renderDiscards` to avoid a
  `querySelectorAll` every 80 ms tick; it removes itself if that element is gone.
- Ticks are self-managed: the discard controller runs its own 80 ms interval while
  visible; the 2D token's interval is cleared and restarted each update; the 3D puck
  redraws its canvas only when the integer second changes.
- 3D has no in-scene claim halo; its puck just dims during a reaction window.
