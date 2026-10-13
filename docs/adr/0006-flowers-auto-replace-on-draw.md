# 0006. Flowers auto-replace on draw for everyone (manual declaration reverted)

Status: Accepted

## Context

Commit `426eae5` (2026-06-25) made human players declare flowers manually before
discarding (a `playFlower` button and socket event), because silent auto-replacement
hid a decision point. Auto-replacement stayed for the deal and for bots. Commit
`f1b93bc` reverted this: `drawFlowers` again runs on every draw for all players and
the 2D client no longer emits `playFlower`. The reason for the revert was not
recorded.

## Decision

Flowers are auto-extracted and replaced on every draw (deal, normal draw, kong
replacement) for humans and bots alike.

## Consequences

- Don't reintroduce manual flower declaration without finding out why it was reverted.
- The server-side `playFlower` handler in `server.js` is no longer used by any client.
- Because the replacement becomes the freshly drawn tile, `drawFlowers` updates
  `drawnGapId` and `lastDraw`; otherwise a self-draw completed by the replacement is
  scored with the flower as the winning tile.
