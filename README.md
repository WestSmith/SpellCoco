<p align="center">
  <img src="coco-mark.svg" width="110" alt="Coco the cat" />
</p>

<h1 align="center">✦ SpellCoco ✦</h1>

<p align="center">
  A two-player word battle game, made with love by Keith &amp; Shawn.<br>
  <em>In loving memory of Coco — the very best cat. 🐾</em>
</p>

## Play this version locally

Use the [isolated preview](tools/preview/README.md) with Node 22 or newer. It keeps test rooms on this computer and disables push delivery and external lookups. A plain static server uses the configured live relay.

```sh
npm ci --prefix tools/preview --ignore-scripts --no-audit --no-fund
node tools/preview.mjs --port 4173
```

Open [the local game](http://127.0.0.1:4173/) in a fresh browser profile. Try a practice turn, play Coco or invite a second test browser. Use **Game setup** for all modes, rules and profile choices. You can pin a setup on this device.

---

## How to play

Spell words by dragging through adjacent letters on a 5×5 board. Longer words earn escalating bonuses, multiplier tiles increase your score and the purple crystals hold **Coco Treats**. Earn them as you spell. The table shows the usual costs.

| Ability | Cost | Effect |
|---|---|---|
| 🔀 Shuffle | 1 treat | Re-deal the board (multipliers move too) |
| 🌪 Zoomies | 4 treats | Brand-new letters everywhere (multiplier types survive in new positions) |
| 🔄 Swap | 3 treats | Replace any tile with a letter of your choice |
| 💡 Hint | 2 treats | First two letters and the length of the best word on the board |
| ⏱ +15s | 1 treat | Add time when you're on the clock |
| 🐱 Coco Attack | 4 treats | Put your opponent on a 35-second timer |

## Three ways to play

- **Local** — pass and play on one device.
- **Solo** — take on Coco himself. Choose Sleepy, Cozy, Playful or Zoomies and he plays his own words.
- **Online** — one player hosts and shares a room code, the other joins from any device. Take turns live or hours apart. The room holds the board. Supported installations can use turn alerts outside the local preview.

## Choosing Coco’s mood

| Mood | How he plays |
|---|---|
| Sleepy | Prefers little words and saves his treats. |
| Cozy | Usually plays six letters or fewer, looks for bonuses and never swaps. |
| Playful | Plays at the original Cozy strength and can swap a letter to find a big word. |
| Zoomies | Usually plays the highest scoring word he can find and often swaps. |

Coco plays on the same board with the same scoring rules as you. His choices do not depend on who is winning. Use **Change mood** after a solo match to try another level or **Rematch** to keep playing at the same difficulty. An unfinished game or a pinned solo setup from before v107.8 keeps the original Cozy strategy under the name **Playful**.

## Features

- 196k-word dictionary (NWL2023) with a custom word list you can grow in-game
- Best-possible score feedback after a played word, then word reveals and efficiency in the recap
- Open a player’s card to compare each word with the board best and replay the swaps, shuffles and word path from that round
- Tap any played word for its definition
- Settings for motion, reading time, contrast, path numbering, sound and Cloud word check
- From a tile, press **D** to look up a word. Press **Escape** in the dictionary or scores to return to that tile with your path intact
- Watch an online opponent spell. After the first letter, **✓ Valid here** and **✗ Not found here** reflect your own word list. Your opponent’s personal words and cloud checks can differ.
- Coco’s Pick connects a play, the refill and a partner’s reply. Save favourites on this device or preview an anonymous board challenge before copying its link
- History starts privately. Both players can opt in to a shared score record. The original household and solo totals stay separate
- **History → Under Coco’s paw** lets you play the last turn of six sample games. A hidden word can also appear in Coco’s Pick after a complete, confirmed match. That discovery belongs to the open recap. Saving the pick keeps the original pair of plays
- If space runs low, the recap explains what History kept. Free space and choose **Retry saving replays** before leaving the recap
- Resume unfinished games — local or online; online games are held server-side, so close the tab and come back tomorrow
- My Online Games list on the start screen shows whose turn it is in every room you're in
- Installable as an app (Add to Home Screen); after one online visit, local and solo games work offline
- Bi pride palette with Coco's ginger, cream, and green as the reward colors

## Following a turn

The star under the scores marks the centre of Coco’s ledge. The colour stripe and turn label show who is playing. On your turn, the pink **Submit** button plays the word. The violet keys below it show ability costs. In an online game, the gold paw marks **Zoomies** on your turn and **Coco Attack** when you’re watching, if enabled. Each paw button includes the price and the effect.

Choose either player to open their **scorecard** for this game. The stars follow the rounds. Tap a word to look it up, or choose **Replay** to watch the move. The board best and best with a swap show points while a match is in progress. Their words appear after the game ends. The totals at the top count treats earned and spent separately.

When you’re watching online, tapping the board tells you who’s playing. To suggest a letter, choose **Point to a tile** and select one tile. The other player sees a brief paw print. It costs no treats and leaves the word alone. Both people need a compatible game and room. Either person can turn off **Share tile pointers** in **Room details** for this visit.

The globe opens **Room details**. Before switching browsers, copy the room link and wait for your move to finish saving. Close the first tab, open the link in the other browser and rejoin as yourself. A connected player’s seat stays unavailable. Rejoining restores the match. Your browser’s private history stays on that browser.

Coco walks to the next player when the turn changes. You can start spelling straight away. Reduced motion seats him immediately. Tap him on the ledge for a little of his real purr, or hold him with a pointer or Space to keep listening. Release or press Escape to stop. A deliberate tap on the ledge can still play when game sounds are off. Set the volume to zero for silence.

## Checking a word

The game loads its bundled dictionary and custom words at startup. The free dictionary box and the word you see your partner building use the list on your device. A different personal list or an online match can change what the other player can submit.

**Cloud word check** starts on and remembers your choice in Settings. When you press **Submit** in the online build, an unlisted word of 2 to 15 letters is checked automatically if you’re connected. A match adds it to your list and plays it immediately. Changing the letters or turning off the setting cancels the pending play. **Ask to add** is a separate request to your partner.

Only a submitted word that needs a check or an explicit request for a definition goes to a dictionary service. The game uses Wiktionary first and can fall back to DictionaryAPI. Your opponent sees your live selection through the room. The local review server disables outside lookups.

## History and sharing

Choose **Pair history** in setup or during a game. For pass and play, both people agree on the same device. Online, each person chooses a new pair or the corresponding saved pair while both are connected. Compare the short code shown before the names. The code helps find the right pair in the menu. It cannot restore a lost history.

After both online players agree, the app exchanges match identifiers and final scores for that pair. Favourite counts, saved boards and old household totals stay on the device. Dictionary sharing is a separate, temporary choice for both players. A recipient can keep a copy. Individual word requests still work. The current relay is needed to block old clients’ automatic sharing messages.

For the two regular profiles, open **Game setup**, host or join online and choose your own profile. While you’re both in the room, open **Pair history & sharing**. If you have saved histories, check the short code together. Each player can choose **Always save our games** once. Wait for **Automatic history on**. You can also enable this for an existing regular pair in **Settings**.

Next time, use the same browsers. **Play a friend** and invitations will offer your usual profile. Choose **Guest** for a visitor. Each new room needs both players online together at least once to verify the pair. You can play apart after that. A matching name alone can’t continue a saved pair. Your browser profile and backup contain private pairing information. Use separate browser profiles on a shared computer.

**Settings → Automatic history** turns off the remembered choice. Earlier results stay in your album. The preference belongs to this browser only. After restoring a backup, turn it on again if you want it.

An agreed match stays in its pair through a disconnect. To withdraw together, turn off history while both players are linked. After a disconnect, stopping on one device only affects that device. Reconnect and choose the same saved pair to exchange scores again.

A challenge link includes a finished board, its length bonuses and the played path. The recipient can try it before revealing the word. Anyone who has the link can decode the answer. Preview the word before copying the link.

Use **History → Back up** to save an encrypted copy. Keep the password and any manually loaded dictionary files. Restore into a fresh profile. Preview backups and regular game backups are separate. The room itself lives on its relay.

## Verification

Run `node --test tests/*.test.mjs` and `node tools/parity.mjs`. See the [browser checks](tools/browser/README.md) for accessibility, offline recovery, local multiplayer and rollback.

## For Coco

The treats, the attack, the colors, and the face in the corner are all his.
