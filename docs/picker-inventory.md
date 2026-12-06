# picker - inventory note (S4)

## New in S4 (all pure JS, no React, no storage, no network)
- `src/picker/lists/items.js` - item text rules (60 characters, 500 items), parse lines, stable ids (`i1`...), switch off, remove duplicates, numbers list, `displayName` (First Last).
- `src/picker/pick/draw.js` - seeded random, pick, round (no repeats), put back, start over, reconcile, instant spin run.
- `src/picker/group/groupTools.js` - plan by size or count (leftovers spread, sizes differ by at most 1, max 50 groups), deal round by round, swap, group word.
- `src/picker/test/*.test.js` - 25 node:test tests.

## Rules fixed here (used by later sessions)
- Random source is always passed in (`rng`), default `Math.random`; tests use `seeded(n)`.
- `pick()` returns `{ id, state, fresh, last }`: `fresh` = round restarted before this pick, `last` = this pick used the round up. Dong's "last one" line (S9) reads `last`.
- Items are `{ id, text, on }`. Round and history hold ids only.
- Groups hold item ids; `rounds` = deal rounds, for Dong's "Round 2 of 4" and `markerDeg`.

## Touches outside src/picker
None yet. Tests need `"type": "module"` in the frontend package.json (run here with a temporary one, not shipped).

## Not yet checked
The real frontend package.json (test script name, `type`). Not uploaded.
