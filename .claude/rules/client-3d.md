---
paths:
  - "public/js3d/**/*.js"
  - "public/game3d.html"
  - "test/js3d-*.test.js"
---

# 3D client (Three.js / WebGPU)

## Boundaries

- Protocol parity with 2D (ADR 0005): the server knows nothing 3D-specific beyond the
  cosmetic `playerLook` / `interactState` relays. Gameplay must not depend on them.
- `net.js` is the only module that touches the socket; `net.js` and `state.js` import
  no Three. `main.js` is the only module with broad imports (the orchestrator).
- Affordances (`input.js computeAffordances`) mirror `game.js renderActions` exactly
  and use `public/shared/rules-client.js`; keep them in sync with the 2D client.
- `hud.js` injects its own CSS, including `/shared/hand-dock.css`; `style.css` is not
  loaded by `game3d.html`.

## Loading and rendering

- The import map pins `three@0.184.0` from jsdelivr; `three` resolves to the WebGPU
  build. No bundler (ADR 0001). Bump all four map entries together.
- `await renderer.init()` does the WebGPU/WebGL2 handshake before the first render;
  init failures surface on the splash via `showStartupError`.
- Net handlers are registered *before* connecting. `state.subscribe()` replays the
  latest snapshot immediately, so subscribers that attach after the background GLB
  loads still render.
- The render loop body is wrapped in try/finally so one throw can't kill the rAF
  chain. Keep it that way.

## Pitfalls

- Pure cores in `lib/` (`seat-geometry`, `camera-math`, `tile-math`) import nothing,
  not even three, so they run under `node` tests. Tweak orientation/seat/tile
  constants there, not inline.
- Relative seats everywhere: `0` near (local), `1` right, `2` across, `3` left.
- The camera never translates, only rotates. A same-seat reseat (routine reconnect)
  must preserve the current look; forcing a look reset caused the old "camera jump on
  reconnect" bug.
- Tile GLB node names: server suit `'bam'` maps to `S_sou`; flowers 1-4 to `S_flower`,
  5-8 to `S_season`; honour values are strings; unmapped tiles warn once and use a
  blank node.
- Tile/avatar clones share cached geometry and untinted materials. Dispose only the
  per-instance material clones (highlighted discard, `Avatar_Accent`), never shared
  geometry.
- The local avatar is hidden (its head clips the first-person camera), but only once
  `myIndex` is known.
- HUD and input share state through `window.__hud_selectedTileId` /
  `window.__hud_hoverTileId`, not the store.
- The opening deal is animation-only: dice derive from the hand number so all clients
  agree with no server round-trip. `wallCount` is persisted in `sessionStorage` so a
  mid-hand reload doesn't replay the roll.
- Touch devices get no free-look (pointer-lock is desktop only); they use the tappable
  HUD buttons and dock.
- THREE-dependent layers have no Node tests; verify scene/HUD changes in a browser.
