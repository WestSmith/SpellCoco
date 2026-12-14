# Browser checks

Use Node 22 or later. Run from the repository root. These checks use temporary browser contexts, synthetic data and the [loopback preview](../preview/README.md). Never use a production room or a personal browser profile.

## Prepare

```sh
npm ci --prefix tools/preview --ignore-scripts --no-audit --no-fund
export LAB="$(mktemp -d)"
npm install --prefix "$LAB" --no-audit --no-fund playwright@1.56.1 @axe-core/playwright@4.14.1
"$LAB/node_modules/.bin/playwright" install chromium webkit
export NODE_PATH="$LAB/node_modules" SNAPSHOT_ROOT="$LAB/v107.8"
export PORT=4483 LEGACY_PORT=4482 AXE=1 SHOTS="$LAB/images"
mkdir -p "$LAB/v102" "$LAB/v107.3" "$LAB/v107.5" "$LAB/v107.7" "$LAB/v107.8"
git archive safety/v102-main | tar -x -C "$LAB/v102"
git archive review/v107.3 | tar -x -C "$LAB/v107.3"
git archive review/v107.5-final | tar -x -C "$LAB/v107.5"
git archive 9b521fec10920db674d7d6e2d6e30b73628b3545 | tar -x -C "$LAB/v107.7"
git archive HEAD | tar -x -C "$LAB/v107.8"
node tools/preview.mjs --root "$SNAPSHOT_ROOT" --port "$PORT" --data "$LAB/rooms" \
    --legacy-root "$LAB/v102" --legacy-port "$LEGACY_PORT" &
preview_pid=$!
```

The three historical tags are local review checkpoints. If working in another checkout, use equivalent local archives. Wait until both loopback addresses have appeared.

## Exercise the game

The `speech` suite checks the tail at both ends of the ledge, in portrait and landscape, through 200% text. It checks that the logo, clock, word and tiles stay clear and that speaking leaves the board and controls in place.

```sh
for suite in solo live-word player-history perch steps abilities play home interface comfort settings keyboard practice stories paw paw-layout magnification scaling place speech challenge recovery album replay-space pairs same-names automatic matches privacy invite-cache backup rejoin compact pointing point-fit purr purr-fallback
do
    node "tools/browser/$suite.cjs" || break
done
kill -INT "$preview_pid"
```

For the cached upgrade check, start a separate pair of local clients with v107.5 as the older build. Wait for both addresses before running the test.

```sh
export PORT=4577 LEGACY_PORT=4578
node tools/preview.mjs --root "$SNAPSHOT_ROOT" --port "$PORT" --data "$LAB/upgrade-rooms" \
    --legacy-root "$LAB/v107.5" --legacy-port "$LEGACY_PORT" &
upgrade_pid=$!
# After both clients are listening
node tools/browser/upgrade.cjs
kill -INT "$upgrade_pid"
```

Test a real v107.7 save and a pinned solo game by running the solo checks with the previous build on a second port.

```sh
export PORT=4587 SOLO_PREVIOUS_PORT=4588
node tools/preview.mjs --root "$SNAPSHOT_ROOT" --port "$PORT" --data "$LAB/solo-rooms" \
    --legacy-root "$LAB/v107.7" --legacy-port "$SOLO_PREVIOUS_PORT" &
solo_pid=$!
# After both clients are listening
node tools/browser/solo.cjs
kill -INT "$solo_pid"
```

- `solo` checks the four moods with enlarged text, keyboard selection and focus, a saved setup, two five-round games, mood changes and a rematch. The optional previous build checks that old Cozy games and pins keep their strength as Playful.
- `upgrade` mixes cached and current HTML, styles and scripts, plays a word and opens the scorecard.
- `pointing` and `point-fit` cover a deliberate suggestion, switching it off, accessibility and touch controls. `purr` checks the recording, release behaviour, muted audio, a slow load and offline playback. `purr-fallback` stalls the download and then serves a corrupted copy on disposable local origins. It checks that the board still loads and that the recording recovers on a healthy connection.
- Set `CHROME=1` for installed Google Chrome or `ENGINE=webkit` for Playwright WebKit. Keep each run’s screenshots in its own `SHOTS` directory. Omit `SHOTS` to skip screenshots. The rollback script uses Chromium’s network and profile controls.
- `play` covers the board, touch and nested dialogs. `home` exercises invitations, pinned games and the keyboard at reduced viewport heights. `keyboard` and `magnification` check focus position, text wrapping and navigation. `AXE=1` runs selected WCAG 2.0/2.1 A and AA checks. Automated audits cannot replace people using assistive technology.
- `compact` plays a real move on the local relay, then changes the second player's text size and viewport while a word stays selected. It checks every tile, both balances, the toolbar, the three abilities, Zoomies, Replay, Coco’s jokes and four kinds of dictionary result, including a 15-letter word. The last move must arrive intact at the other seat.
- `rejoin` opens invitations, pastes a link or code, tests invalid inputs, and moves an established seat between isolated browser profiles. It checks disabled names, keyboard focus, changes while the chooser is open, connection recovery and the return of both players. To check the fallback, start the preview with `--relay-root "$LAB/v107.3"` and run `LEGACY_RELAY=1 node tools/browser/rejoin.cjs`.
- `live-word` connects two seats, extends CAT to CATZ, backtracks and submits CATS. It checks local additions, keyboard focus, forced colours, the room button’s spoken name and stable positions for the word, Submit and abilities.
- `player-history` checks the per-round scorecard, Replay, definitions and the long-game layout at normal and enlarged text sizes.
- `perch` measures the drawn cat against the ledge in both turn states at 18 sizes, including portrait and landscape phones with enlarged text.
- `steps` checks the turn of Coco’s head, the whiskers and stripes, paw placement, size, speed and the transition from enlarged text to an ultrawide display. It also checks reduced motion and live spelling between two local seats during a walk.
- `abilities` checks the cost labels, keyboard focus, widths and target sizes of Shuffle, Zoomies and every letter in the Swap picker. Cancelling must leave the game and the treat balance unchanged.
- `settings` checks all three gear buttons, keyboard return, reflow, cross-tab preferences, dictionary checks and storage failures.
- `automatic` plays two full games, changes the host, reloads during a turn, checks the rematch and stops saving in a separate tab. A guest on the same device cannot restore a regular pair from the names.
- `interface` checks the Home shortcut, setup navigation, focus order, touch targets, large text and secondary actions.
- `replay-space` exercises partial results and replay-only retries under storage pressure. `place` checks the score’s text box, dictionary and scores, backward text selection and a held Escape while resizing on a live turn.
- `speech` plays through both seats with a four-line message, enlarged text and Extra time. It checks tap dismissal, the spoken name, keyboard return and an unobstructed Submit.
- `scaling` opens a match with 200% bold text already active, moves the pointer between both players, then keeps a live selection while changing the window, text size and clock. It checks the classic board footprint, tile spacing, scores, turn indicator, labels and dictionary cursor at the column boundary. It uses the keyboard to visit every tile with large letters and expanded spacing, restores the normal board and submits the word once. Window dimensions represent the available CSS space. These checks do not change a device’s display settings or load extensions.
- `paw` plays all six stories and a complete ten-turn game, revisits an earned word, and checks that the viewer leaves storage untouched. `paw-layout` checks enlarged touch layouts and reopens the story with the server shut down.
- `practice` and `challenge` use independent boards. `stories` plays the prescribed controlled refill, tests motion and changes the dictionary under a saved replay. `album` checks 1,200 synthetic matches.
- `matches` plays real deals with a second browser and against Coco, checking turn order, duplicate delivery, recap and rematch. `recovery` interrupts a paid swap before transmission, rejoins and verifies one refund. Its local test also exercises competing tabs.
- `pairs` tests consent and distinct identities. `same-names` checks two separate pairs choosing identical profiles and opting into the original totals. `privacy` requires the second client to run the earlier archive on the same local relay. `invite-cache` and `backup` each stop a temporary local server before visiting an uncached invitation or restoring an encrypted backup from the cached app. Both use `SNAPSHOT_ROOT` when provided.

## Restore previous versions with disposable copies

```sh
node --test tools/preview/preview.test.mjs
node tools/browser/rollback.cjs --baseline "$LAB/v102" --previous "$LAB/v107.7" \
    --current "$LAB/v107.8" --work "$LAB/rehearsals"
```

The rehearsal builds independent profiles, room snapshots and cached shells. It writes a results file below the requested work directory. Use only test data in this directory. Room snapshots and browser profiles can contain test identity material. The game’s password-protected backup does not include the relay’s storage.
