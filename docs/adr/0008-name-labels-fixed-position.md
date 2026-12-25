# 0008. Player name labels are fixed-position divs anchored by JS

Status: Superseded by 0010

## Context

Name badges lived in corner cells of the 2D board grid. Chat bubbles and action
bubbles could not be centred against the rotated side labels from there.

## Decision

Move name labels out of the player-area DOM into fixed-position divs that JS anchors
(`nameLabelMap` in `public/game.js`). Bubbles anchor to the inner edge of the rotated
label strip. Commit `82f7987`.

Rejected: name badges inside the board grid.

## Consequences

- Label and bubble positions are computed in JS, not by CSS grid placement.
- Moving labels back into the grid brings back the bubble-centring problem.
