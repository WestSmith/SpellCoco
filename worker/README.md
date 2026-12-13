# SpellCoco async relay (Cloudflare Worker)

One Durable Object per room, keyed by the room code. Stores the seats, the
latest game state, the config, and push subscriptions. Enforces turn order,
acks moves and new games with the sender's sequence number, applies Coco
attacks server-side, and sends Web Push turn alerts.

Deploy from this folder:

```bash
CLOUDFLARE_API_TOKEN=… CLOUDFLARE_ACCOUNT_ID=… npx wrangler deploy
```

Clients adapt to what the deployed relay supports: the welcome message lists
`caps` (v73: `livesel`, live selection previews that are relayed but never
stored). Until a relay with `livesel` is deployed, clients keep sending a full
game state per selected letter, as before — so deploying is safe at any time
and only reduces storage writes.

The rejoin screen can send `peek` with `watch: true`. Its `roster` includes
one `connected` boolean per name. While the read-only socket is open, a
`rosterchange` signal tells it to check again when someone enters or leaves.
A successful `welcome` also includes `opponentConnected` when there is an
opponent, so both players can show the correct status after a rejoin.
A watcher has no seat or access to private game or partner messages. The
choice is advisory and `hello` always checks the live seat again. Ordinary
peeks, saved room status and the stored room format are unchanged. Older
relays omit `connected` and the client uses the previous check on selection.

Run locally (`npx wrangler dev --port 8787`) and point a client at
`ws://localhost:8787/r/CODE`.
