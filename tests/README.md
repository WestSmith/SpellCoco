# Regression tests

Run with Node 22 or newer, from the repository root:

```sh
node --test tests/*.test.mjs
```

No package installation or network access is needed. `helpers.mjs` loads the
page's local scripts (`engine.js`), its actual inline JavaScript and the Worker module into deterministic DOM, timer,
storage and socket doubles. Tests cover all thirteen findings from the
[v70 audit](../docs/audit/2026-09-12-v70.md) — `sync.test.mjs` holds the
revision / durable-pending-move / statistics / per-match recap cases — plus
related compatibility and failure paths. `v73.test.mjs` covers the compact word
engine, memoized solvers, selection-only sync (`livesel`), incremental board
rendering and the service worker's caching rules. `v74.test.mjs` covers the turn replay log,
its sanitizer and sync, and the replay viewer. `v75.test.mjs` covers keeping every
turn and the per-round replays in the play history and recap. `v76.test.mjs` covers the long-word bonus
riding in the same online fx message as the score line. `v77.test.mjs` covers the instant,
free undo swap and the replay showing the end-of-turn board players actually saw. `v78.test.mjs` covers
sound after an iOS audio interruption (no backlog burst) and one purr at a time. The GitHub checks workflow
runs this command. `improvements.test.mjs` covers v79–v86: durable Swap/start retry,
AI lifecycle, room validation/security, HTML escaping, copy and bubble dismissal.
`offline.test.mjs` covers shell installation, engine retention, 5xx and timeout fallback.

The doubles do not implement browser layout, native event synthesis, real
WebSockets, Durable Object transactions, push delivery or iOS suspension.
They exercise the relay's revision check with in-memory storage, not real
Durable Object transactions, two real browsers, or push delivery. The
[follow-up document](../docs/audit/proposed-follow-ups.md) records what was
shipped for findings 1, 2, 9 and 10 versus the fuller designs it proposed.

Manual localhost checks performed for this proposal:

- Spell ONE with Enter/Space and arrow keys; Backspace removes E and focus
  stays on that tile. Resubmit ONE for four points and advance to Shawn.
- Open Swap using the keyboard; A receives focus. Shift+Tab wraps to Cancel
  and Tab returns to A. Selecting A changes the tile, deducts three treats,
  and restores focus to the board.
- One pointer click selects one letter without being undone by a second
  handler invocation.

To reproduce the original audit against an unmodified v70 checkout:

```sh
node tests/reproduce-v70.mjs /path/to/v70-checkout
```

This separate script asserts the presence of 13 defect scenarios. A
`REPRODUCED` line is evidence of a bug, not a passing correctness test. It is
deliberately excluded from the regression-test glob. The tested revision is
`106203a463eefc8254c631fc240614c452896b91`. Keyboard access was audited separately
in the browser. `SPELLCOCO_TEST_ROOT` can also point the regression suite at
another source checkout for comparisons.

## Local review builds

Run `node tools/parity.mjs` for the controlled gameplay comparison with v102.
An optional list of local Git refs tests each snapshot in sequence.

Follow [the loopback preview instructions](../tools/preview/README.md) first.
The browser scripts use Playwright and a fresh context for every player.
Install Playwright and @axe-core/playwright into a separate test directory
and set NODE_PATH to its node_modules folder. With the preview running, use
`PORT=4173 AXE=1 node tools/browser/play.cjs`. Set SHOTS to a directory for
screenshots and CHROME=1 to compare installed Chrome to bundled Chromium.

## Local review through v106

The v103–v106 cases exercise speech priority, input, paid swaps, practice,
turn selection for Coco’s Pick, household consent, challenge data, backup
recovery and the privacy of cached invites. The historical counter and quota
fixtures use an explicit approved-household decision so they keep testing
their original storage limits. The history and consent suites exercise the
real decision, including unapproved connections, revocation, mixed clients
and repeat delivery. Broad legacy statistics and dictionary exchange is now
expected to be blocked.

See [browser checks](../tools/browser/README.md) for real sockets, large
text, controlled refills, naturally dealt games, offline recovery and a return
to earlier local checkpoints.
