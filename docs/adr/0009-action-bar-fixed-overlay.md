# 0009. Action bar is a fixed overlay positioned by JS, not a board-grid item

Status: Superseded by 0010

## Context

`82f7987` made the action bar a grid item in the 2D board. Grid placement could not
keep the turn puck and the action buttons centred as one unit across board widths.

## Decision

Take the action bar out of the board grid and make it a fixed overlay.
`positionToken()` in `public/game.js` places the puck and `#action-bar` together, with
the buttons to the right of the puck at the same height. Commit `5955530`.

Rejected: the action bar as a board-grid item.

## Consequences

- Any change to puck placement must move the action bar with it.
- Don't put the action bar back into the grid.
