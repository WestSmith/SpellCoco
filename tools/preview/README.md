# Local playtest

The game ships with one cleaned, untagged 6.8-second recording in `coco-purr.wav`. An optional `--purr <mono.wav>` overrides it for the first local game only. Keep test recordings outside the checkout. The override embeds up to eight seconds of untagged 16-bit mono PCM directly in the preview. A browser can cache that copy. The server never exposes the input file path or any original movie.

For a seamless recording with quiet breath boundaries, add `--loop-purr`. A tap plays a short excerpt. Hold Coco with a pointer or Space to keep listening. Releasing, leaving the page or pressing Escape ends the long pet.

Use Node 22 or later. From the repository root, install the pinned WebSocket dependency once and start the preview.

```sh
npm ci --prefix tools/preview --ignore-scripts --no-audit --no-fund
node tools/preview.mjs --port 4173 --data ../spellcoco-test-rooms
```

Open [the local game](http://127.0.0.1:4173/) in a fresh browser profile. Host a game, then open the invite in a second fresh profile on this computer. Use invented names and test words. Keep the invite here. An ordinary static file server would use the game's configured live relay.

The server binds only to 127.0.0.1. Each client uses local fonts and the same local WebSocket relay. The preview blocks external connections, removes PeerJS, and disables push subscription, delivery and display. Spelling and scores use the complete bundled dictionary. Online definitions and cloud lookups are unavailable. No production configuration or game files are edited.

Stop with Control+C. To resume, run the same command and reopen the same profiles on the same port. Browser data and the cached app belong to that origin. Room snapshots live separately in the selected directory. Omitting `--data` creates a new temporary directory on each launch and prints its path. Use a dedicated directory outside the checkout, with one running server per directory.

## Compare two versions

The optional second origin gets an independent browser store and service worker. Both clients connect to the same test rooms. Use only trusted local snapshots, since the tool loads the chosen relay's code.

```sh
node tools/preview.mjs --root . --port 4173 --data ../spellcoco-mixed-rooms \
  --legacy-root ../older-snapshot --legacy-port 4174
```

Host on one port. When opening the invite in the other test profile, change just the port to the other client's port. The room code stays the same. To compare server versions, stop the process, copy the room directory, then add `--relay-root ../older-snapshot` and point `--data` at the copy. The relay otherwise comes from `--root`. Use only disposable test data with older clients or relays. Earlier versions can exchange their test statistics and words.

To exercise an upgrade or rollback of the cached app, change `--root` while keeping the test profile and port fixed. Reopen online and check the build label and active service worker before testing another offline launch. A previously open tab can keep the earlier client until reloaded. No browser storage wipe is needed.

## Check the harness

```sh
node --test tools/preview/preview.test.mjs
```

These tests start loopback servers on temporary ports and exercise two real WebSockets, duplicate moves, room isolation, restart and blocked push registration. They run separately from the dependency-free game suite. The adapter calls the selected worker's actual Room handlers. It serializes events and writes an atomic JSON snapshot per storage update. It does not emulate Cloudflare scheduling, transactional durability, hibernation, idle expiry, push delivery or production network conditions.
