# CLAUDE.md

Multiplayer Hong Kong-style Mahjong: Node + Express + Socket.IO server, plain-JS 2D
board client, experimental Three.js/WebGPU first-person 3D client. Human-facing setup
and the project layout table are in `README.md`.

## Commands

- `npm install`: install deps (Express, Socket.IO; dev: nodemon, socket.io-client).
- `npm start`: run the server on port 3000 (all interfaces).
- `npm run start:tailscale`: bind only to the Tailscale interface (same as
  `TAILSCALE_ONLY=1`).
- `npm run dev`: nodemon auto-restart.
- `npm test`: every unit suite, then the end-to-end suites, sequentially. Run a single
  suite with `node test/<name>.js`.
- `scripts/smoke`: start the real server, load every page and its assets, run the lessons,
  play a practice hand and a game with friends over the socket. Run it after any change. It doesn't open a browser.
- Requires Node 24+ (`accounts.js` uses the built-in `node:sqlite`).

## Architecture in one breath

- `server.js` owns everything: rooms, game loop, timers, bots, scoring calls,
  accounts, every socket event (ADR 0005).
- `public/game.html` + `game.js`: default 2D client. `public/game3d.html` +
  `public/js3d/`: 3D client. Both speak the identical protocol.
- `public/learn.js` + `learn.css`: home screen, the lesson plan. `public/coach.js`: advice
  and review at practice tables (2D only).
- `public/shared/`: DOM/logic shared by both clients (hand dock, indicators,
  rules-client). ES modules (`package.json` `"type": "module"`).
- Pure, dependency-free cores (`public/js3d/lib/`, `public/shared/indicator-core.js`,
  `coach-core.js`, `lesson-core.js`, `status-core.js`, `rules-client.js`) exist so browser logic can be
  unit-tested under plain `node`.

## Conventions

- No framework, no bundler, no build step (ADR 0001).
- Server is authoritative; clients only render and offer affordances, the server
  re-validates every action (ADRs 0004, 0005).
- Add a scoring rule by appending a `PATTERNS` entry in `scoring.js`, never by changing
  the engine.
- Extract bug-prone browser math or logic into a dependency-free core with a Node
  test rather than testing through the DOM or Three.js.
- DOM/Three layers have no automated tests; verify UI changes visually in a browser.

## Project-wide gotchas

- E2E/timing suites (`e2e.js`, `two-humans.e2e.js`, `vote.test.js`, `timers.test.js`,
  `pace.test.js`, `practice.test.js`) each spawn their own server on fixed ports 3100-3104 (`vote` and
  `pace` share 3103). Don't run them in parallel, and stop any dev server holding
  those ports.
- Rooms and login sessions are in memory; a restart clears rooms and logs everyone
  out. Account balances persist in `data/mahjong.db` (gitignored).
- The 3D client loads Three.js from a CDN at runtime; the 2D board has no third-party
  runtime dependencies.
- Gitignored, local-only: `tools/release.js`,
  `public/tiles-preview.html`, `public/indicator-preview.html`, `docs/superpowers/`
  (planning artifacts), `data/`, `.claude/*` except `.claude/rules/`.

## Docs layout

- `.claude/rules/<area>.md`: path-scoped pitfalls and invariants, loaded when you
  touch matching files.
- `docs/adr/NNNN-*.md`: decision records. Never silently undo an accepted ADR; raise
  it first. Add one only for rejected alternatives, reverted experiments, or
  cross-cutting choices.

## ADRs

- [0001](docs/adr/0001-plain-js-no-framework-no-build.md) Plain HTML/CSS/JS, no framework, no build step
- [0002](docs/adr/0002-two-page-flow-with-rejoin-token.md) Two-page flow with a sessionStorage rejoin token
- [0003](docs/adr/0003-bot-scheduling-with-seq-guard.md) Bots scheduled from broadcast() behind a g.seq guard
- [0004](docs/adr/0004-idempotent-actions-host-seat-zero.md) Idempotent server actions; host is always seat 0
- [0005](docs/adr/0005-server-authority-shared-protocol.md) Server is the single source of truth; one protocol for 2D and 3D
- [0006](docs/adr/0006-flowers-auto-replace-on-draw.md) Flowers auto-replace on draw (manual declaration reverted)
- [0007](docs/adr/0007-shuffle-button-removed.md) Shuffle button removed from the 2D dock
- [0010](docs/adr/0010-2d-board-laid-out-by-css.md) 2D board laid out by CSS grid; name tags and actions in the flow, no overlays
- [0011](docs/adr/0011-lesson-plan-is-home.md) The lesson plan is home; help fades out; one core for coach, lessons and bots
