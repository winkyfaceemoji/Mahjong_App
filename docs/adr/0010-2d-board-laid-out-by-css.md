# 0010. The 2D board is laid out by CSS grid, with name tags and actions in the flow

Status: Accepted (supersedes 0008 and 0009)

## Context

Name labels (0008) and the action bar (0009) were fixed-position overlays placed by JS.
Overlays covered things people needed: the timer puck sat on the local player's
discards, the reveal panel hid the round and the wall count, and side names had to be
read sideways. A phone layout would have needed a second set of positioning maths.

## Decision

Everything on the 2D board has its own space in a CSS grid. Each seat is a horizontal
name tag above its tiles. The local player's name, clock and action buttons share one row
above the hand. The wall count and latest discard sit side by side in the table's centre.
The travelling turn puck is gone from 2D: the active seat's tag is highlighted, and the
status line says in words what is happening. The phone layout is the same DOM with
different grid areas.

0008 rejected labels in the grid because bubbles couldn't be centred against rotated
strips. Labels are no longer rotated, so that reason is gone. 0009 rejected a grid action
bar because the puck and buttons had to stay centred together. The puck is gone too.

Rejected: restyling the overlays and keeping their JS positions.

## Consequences

- Don't add overlays over tiles, the wall count or the status line. Give new information
  its own reserved space.
- Chat messages are the one JS-placed element. They anchor beside the name tags, cut to two
  lines, so they never cover tiles.
- The 3D client keeps its puck (`js3d/token.js`).
