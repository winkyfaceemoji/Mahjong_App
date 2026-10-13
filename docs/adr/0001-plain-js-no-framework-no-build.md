# 0001. Plain HTML/CSS/JS, no framework, no build step

Status: Accepted

## Context

The app started as a small multiplayer game that should be hackable and runnable
instantly with `node server.js`. Game rules needed to stay swappable.

## Decision

Use plain HTML/CSS/vanilla JS on the client and plain Node (Express + Socket.IO) on
the server. No framework, no bundler, no transpile step. Core rules live in
`mahjong.js` so the ruleset stays isolated. The 3D client follows the same stance:
native ES modules, with Three.js pulled from a pinned CDN import map instead of a
bundle.

Rejected: React/Vue and any bundler.

## Consequences

- Don't introduce a framework or build tool; raise it first if one seems necessary.
- Code shared between server and browser must load both ways without a build
  (hence verbatim twins such as `mahjong.js` / `public/shared/rules-client.js`, and
  dependency-free pure cores tested directly under `node`).
- The 3D client needs internet access at runtime (CDN).
