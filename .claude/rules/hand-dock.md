---
paths:
  - "public/shared/hand-render.js"
  - "public/shared/hand-dock.css"
---

# Shared hand dock

- One builder (`buildHandDock`) and one stylesheet serve both clients. Never fork dock
  or tile DOM per client (ADR 0005).
- The `spread` layout (2D) is split across two files: base styling in
  `hand-dock.css`, the `.hand-dock--spread` grid in `public/style.css`. The 3D page
  doesn't load `style.css` (it injects `hand-dock.css` itself), so 3D must never rely
  on `.hand-dock--spread`.
- In `spread`, the left side cluster is appended even when empty so the centre group
  stays in the middle grid column. Removing it lets the hand drift off-centre.
- The grid's `column-gap` must exceed the hover spread reach (16px) so the popout never
  crowds the flanking clusters.
- On phones the hand wraps to two lines. The hover picker and the drag placeholder both
  take the pointer's Y as well as X for this.
- `.can-drag` needs `touch-action: none`, or the browser takes the touch for scrolling
  and cancels the drag. Hover is skipped for touch pointers.
- `bare` (3D) returns right after the tile row: no header, flowers, melds, or
  controls, so passing organize/reorder/toggle callbacks with `bare` does nothing. 3D
  uses hotkeys instead (`o` sort, `u` shuffle).
- `isTurn` is accepted and passed by both clients but not read by the builder.
- No `innerHTML` in the builder: everything goes through `textContent`, so player names
  need no escaping here. Keep it that way.

## Hover

- Hover is driven by `attachSeamlessHover` picking the tile from *layout* geometry
  (`offsetLeft`/`offsetWidth`) and toggling `.is-hover`, not CSS `:hover`. The hovered
  tile lifts and scales and its neighbours slide apart; with `:hover` those transforms
  open a dead zone under the cursor and flicker. Don't pick the hovered tile from its
  transformed box (per-tile `getBoundingClientRect`) or switch to `:hover`.
- The picker bridges the drawn-tile gap via nearest-tile fallback and returns `null`
  in the margins beside the hand.
- Hover is suppressed while the row has `row-dragging`, so it doesn't fight a drag.

## Drawn tile and discard

- `drawnId` is moved to the far right with the `.just-drawn` gap **only when the server
  already has it last**. After a manual drag or sort the server returns the hand in the
  player's order, and the dock honours that instead of forcing the tile right.
- In 2D, a first click only selects (and emits `selectTile`, which the server's timeout
  auto-discard honours). A second click on the same tile discards (handled in `game.js`),
  so does dragging it over `#center` (`onDiscard`), and so does the Discard button in
  `game.html`, which appears once a tile is selected. All three are always on.
- Sort shows only while `gameState.handArranged` is true (the player moved tiles).
- No DOM tests exist for the dock; hover geometry and layout are verified visually in
  the browser.
