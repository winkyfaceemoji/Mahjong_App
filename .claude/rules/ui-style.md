---
paths:
  - "public/*.html"
  - "public/style.css"
  - "public/shared/*.css"
  - "public/game.js"
  - "public/ruleset-editor.js"
---

# UI style: quiet dark

Theme: near-black and grey, muted felt, tiles are the only bright thing. Dark only.
Tokens are on `:root` in `public/style.css`. Use them, never a raw colour.

- **Colour has one meaning each.** `--warn` amber: your turn, time, the tile that matters
  now. `--main` green: the one main action on a screen (Start, Win, Discard). `--ink`:
  claim buttons and chips. `--good`/`--bad`: points won or lost, errors. Nothing else is
  coloured. Bots, difficulty and claim types are not colour-coded.
- **Type:** system font, 15px body, never under 13px (tile corner labels excepted).
  Sentence case, no all caps.
- **No emoji in labels.** The chat emoji bar is the exception.
- **Wording:** say what is happening and what to do. The table's wording comes from
  `shared/status-core.js`, which has tests.
- **Nothing covers tiles, the wall count or the status line** (ADR 0010).
- The 3D page doesn't load `style.css`, so `shared/*.css` must carry its own values.
- Icon: `public/favicon.svg`, a red 中 drawn as paths so it needs no font.
  `apple-touch-icon.png` is rendered from it.
