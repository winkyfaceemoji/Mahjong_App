# 0007. Shuffle button removed from the 2D dock

Status: Accepted

## Context

The original shared hand dock shipped a random Shuffle button. Once drag-to-reorder
and Sort Hand landed (`426eae5`), random shuffling added nothing for 2D players.

## Decision

Remove the Shuffle control from the 2D dock. Hand order is controlled by Sort Hand
(`organizeHand`) and drag-to-reorder (`reorderHand`).

## Consequences

- Don't reintroduce a Shuffle button in the 2D dock.
- The server `shuffleHand` handler remains because the 3D client still binds it to
  the `u` hotkey.
