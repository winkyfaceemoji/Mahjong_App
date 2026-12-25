---
paths:
  - "public/*.html"
  - "public/style.css"
  - "public/shared/*.css"
  - "public/game.js"
  - "public/ruleset-editor.js"
---

# UI style: green table

Theme: the original green cloth, gold and coloured claim buttons, in the grid layout of
ADR 0010. A near-black version was built first and Adam chose to go back to these colours.
Tokens are on `:root` in `public/style.css`. Use them, never a raw colour.

- **Colours:** `--gold` is the main action (Start, Discard), your turn, time, scores and
  the room code. Claims are coloured by type: `--win` red, `--kong` orange, `--pong`
  purple, `--chow` blue. A selected tile is ringed green. Bot levels are green, gold and
  red. `--good`/`--bad` are points won or lost and errors.
- Never rely on colour alone: every coloured button or label also has its word.
- Text needs 4.5:1. `--win`, `--kong`, `--good` and `--bad` are the old colours shifted
  just enough to reach it, so don't swap the originals back.
- **Type:** system font, 15px body, never under 13px (tile corner labels excepted).
  Sentence case, no all caps.
- **No emoji in labels.** The chat emoji bar is the exception.
- **Wording:** say what is happening and what to do. The table's wording comes from
  `shared/status-core.js`, which has tests.
- **Nothing covers tiles, the wall count or the status line** (ADR 0010).
- The 3D page doesn't load `style.css`, so `shared/*.css` must carry its own values.
- Icon: `public/favicon.svg`, a red 中 drawn as paths so it needs no font.
  `apple-touch-icon.png` is rendered from it.
