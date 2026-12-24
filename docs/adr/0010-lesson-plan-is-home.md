# 0010. The lesson plan is home; help fades out; one core for coach, lessons and bots

Status: Accepted

## Context

The app's purpose is teaching beginners until they can play for themselves. Three versions
were tried on the real table: one line of advice every turn, a coach panel beside the
table, and lessons first with hints on request. Lessons first was chosen.

## Decision

`index.html` opens on a 12-step plan: nine lessons, then practice tables with advice every
turn, hints on request, and no help. `public/shared/coach-core.js` reads hands for the
coach, the lesson questions and the bots alike. Coaching exists only at practice tables
(`practice` in the `sessionStorage` session), never in games with friends.

Rejected: a coach panel that is always open (smaller table, and help that never fades);
hand-written question lists (they run out and get memorised); advice computed on the
server (it reads only what the player can already see, so ADR 0005 is untouched).

## Consequences

- Lesson answers, coach advice and hard-bot play agree by construction. Change hand
  reading in `coach-core.js` only.
- Don't add coaching to games with friends without raising it first.
- Lessons live inside `index.html`, so the two-page flow (ADR 0002) stands.
- Progress is in `localStorage` (`mj-learn`), so it is per browser.
