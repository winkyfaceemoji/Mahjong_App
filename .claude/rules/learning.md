---
paths:
  - "public/learn.js"
  - "public/coach.js"
  - "public/learn.css"
  - "public/shared/coach-core.js"
  - "public/shared/lesson-core.js"
  - "public/shared/guide.js"
  - "public/shared/progress.js"
---

# Lessons and coach

- `coach-core.js` "away" counts useful tiles still needed before ready: 0 = one tile from
  winning, -1 = complete. It knows standard hands and seven pairs, not thirteen orphans or
  knitted hands, so check a win with `checkWin`, never with `away`.
- Pass `pairsOk = false` when the ruleset forbids seven pairs (the bots do).
- A lesson question can have several right answers; `right(indices)` decides, and the tests
  check it against `mahjong.js` and `scoring.js`. Use the score screen's hand names.
- `coach.threw` rates a throw once per `gameState` object, so repeated clicks don't count twice.
- Practice tables send `reactTimer: 0`: no clock on claims. The server honours it only with
  one human at the table.
- `advise` ignores `claimResponded` on your own turn: a win on a discard used to leave it
  set and silence the coach at the start of the next hand.
- `#btn-win` is a static element, so `coach.render` clears `.coach-press` first. Without that,
  a hint from one hand stayed lit in the next.
- Colours come from the tokens in `style.css` (see `ui-style.md`); the words for tiles come
  from `tileName` in `coach-core.js`, which `status-core.js` re-exports.
- A session with `practice` set never resumes from the home screen: `/` clears it.
- Step pass marks (`tablePass`) and the good-throw rule (`isGoodThrow`) are the only
  definition of "good"; the review, the lessons and the coach's praise all use them.
