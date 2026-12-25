---
paths:
  - "public/game.js"
  - "public/game.html"
  - "public/style.css"
---

# 2D board client

- The board is a CSS grid with no overlays (ADR 0010). Side piles span the full height of
  `#center` on purpose: with 21 discards each they don't fit in the middle row.
- Tile sizes come from `--tw` (everything outside the hand) and `--dock-tile-w` (the
  hand), set on `#game-wrap` per breakpoint. `#center.crowded` shrinks `--tw` on phones
  once a pile passes 12.
- On phones the page grows and scrolls when a hand has many melds. Don't put back a fixed
  height: it makes the seats overlap the table.
- `repeat()` is invalid in a `grid-template` shorthand that names areas. The browser drops
  the whole rule silently.
- The server announces our own rejoin as `playerReconnected` before the first
  `gameUpdate`, so notices are skipped until `gameState` exists.
- `style.css` holds the 2D-only `.hand-dock--spread` grid that the shared dock relies
  on; see the hand-dock rule before touching it.
- No Shuffle button in the dock (ADR 0007). Hand order comes from Sort Hand
  (`organizeHand`) and drag-to-reorder (`reorderHand`).
- `#notice` sits in the header, an open chat narrows `#game-wrap`, and a side seat's claim
  chip sits above its tag. All three used to cover tiles or names.
- `playerReconnected` also fires for everyone when the game page opens, so "is back" shows
  only for players this page saw drop.
- Click selects, a second click on the same tile discards, and so do the Discard button and
  dragging to `#center`. There is no mode switch.
- Shared widgets (dock, indicators, rules helpers) come from `public/shared/`; change
  them there, not with 2D-only forks (ADR 0005).
