---
paths:
  - "public/game.js"
  - "public/game.html"
  - "public/style.css"
---

# 2D board client

- Name labels are fixed-position divs anchored by JS outside the player-area DOM
  (ADR 0008); chat and action bubbles anchor to the inner edge of the rotated side
  label strip. Don't move labels back into the board grid.
- The action bar is a fixed overlay that `positionToken()` moves together with the
  turn puck (ADR 0009). Changing puck placement means moving the bar too.
- `style.css` holds the 2D-only `.hand-dock--spread` grid that the shared dock relies
  on; see the hand-dock rule before touching it.
- No Shuffle button in the dock (ADR 0007). Hand order comes from Sort Hand
  (`organizeHand`) and drag-to-reorder (`reorderHand`).
- The 2D board hides the shared discard reveal panel (it covered the piles); the newest
  discard is ringed in its pile instead.
- `fitTable()` zooms the side hands and the four piles to the space there is. It must run
  after the piles are drawn and before `renderNameLabels`, which anchors to real rects.
- Click selects, a second click on the same tile throws; dragging to `#center` also
  throws. There is no mode switch.
- Shared widgets (dock, indicators, rules helpers) come from `public/shared/`; change
  them there, not with 2D-only forks (ADR 0005).
