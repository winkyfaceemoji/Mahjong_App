---
paths:
  - "mahjong.js"
  - "public/shared/rules-client.js"
  - "test/rules-parity.test.js"
---

# Win/claim rules: server and client twins

- `public/shared/rules-client.js` reproduces the validation/affordance logic of
  `mahjong.js` **verbatim** (and `tileLabel`/`tileGlyph` verbatim from `game.js`) so
  client affordances match the server's re-validation exactly. The 3D page doesn't
  load `/mahjong.js`; it imports these ES-module exports instead.
- Any change to `mahjong.js` rules must be mirrored in `rules-client.js`;
  `test/rules-parity.test.js` fails if they diverge.
- `rules-client.js` must stay pure: no DOM, socket, or Three.js imports.
- Tile shape traps: honour tiles carry **string** values (`'east'`, `'red'`), suited
  and flower values are numbers; `'back'` is the face-down sentinel. `tileImageSrc`
  returns `null` for `'back'`, flowers, and unknown suits; callers fall back to the CSS
  back or glyph+label.
