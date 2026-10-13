---
paths:
  - "scoring.js"
  - "rulesets.js"
  - "probe.js"
  - "canonical-examples.js"
  - "public/ruleset-editor.js"
  - "public/sandbox.html"
  - "test/scoring.test.js"
  - "test/rulesets.test.js"
  - "test/mcr*.test.js"
---

# Scoring engine and rulesets

## Structure

- `scoring.js` (engine) must never `require('./rulesets')`; that creates a require
  cycle and the engine must stay embeddable. `rulesets.js` depends on `scoring.js`,
  not the reverse. The engine still accepts the legacy `{minFaan,limitFaan,basePoints}`
  cfg through `resolveCfg`.
- Adding a rule = appending one `PATTERNS` entry. Don't change `decompose`, the
  scorers, or the modes. The new id flows automatically into `KNOWN_PATTERN_IDS`, the
  sanitizer whitelist, `/api/catalog`, and the editor.
- `evaluate()` returns a multiplicity, not a boolean. A pattern retuned to 0
  contributes nothing and shows no breakdown row.
- Faan is monotonic in payout for both HK modes, which is why picking the top-faan
  decomposition also picks the top-paying one. Keep that true if you add a mode.

## Trust boundary

- `sanitizeRuleset()` is the only way client data reaches the engine (`setRuleset`,
  `saveRuleset`, and `probeScore` all go through it). It builds `patterns` on a
  null-proto object and skips `__proto__`/`constructor`/`prototype`.
- `MAX_FAAN` (99) is an input bound, not the payout cap; the engine still caps payout
  at `limitFaan`.
- `probe.js` bounds every untrusted array and assigns fresh tile ids because the
  recursive win search is a DoS vector on the single event loop.

## Rules that look wrong but aren't

- Seven pairs / thirteen orphans: `checkWin` gates on `allow.*` but `scoreWin` gates on
  `patterns[id].enabled`. The sanitizer forces `enabled` to track the allow flag so a
  ruleset can't produce a legal win that scores 0. Knitted hands score via the allow
  flag directly and need no sync.
- A pung completed by the winning discard is `ronCompleted`: excluded from concealed
  pung (暗刻) counts while the hand stays 門前清.
- HK keeps honour yakuhai (`additive`: dragon/seat/round wind) on top of named hands;
  MCR's non-repeat pass absorbs them.
- Special hands are scored at `melds.length === 0`, so they are fully concealed by
  definition and earn 門前清/不求人.
- Payouts are deliberately seat-symmetric: no dealer (莊家) multiplier.

## Presets and defaults

- `hk-standard` has no pattern overrides and must reproduce the legacy scoring
  byte-for-byte (`rulesets.test.js`, `library.test.js` guard this).
- New rooms start from `defaultRuleset()` built from env `MIN_FAAN`/`LIMIT_FAAN`/
  `BASE_POINTS`, so deployments keep their env tuning. The ruleset locks once a match
  starts.
- `canonical-examples.js` is shared by `test/mcr-catalog.test.js` and the sandbox's
  "run all" grid; update both expectations together.
