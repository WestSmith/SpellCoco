// SpellCoco async relay — Cloudflare Worker + one Durable Object per room.
//
// v69 (2026-09-12): hardening + hibernation.
//   - WebSocket Hibernation API: the room no longer stays resident (and billed)
//     while idle sockets sit open. The client's 20s ping is answered by the
//     runtime's auto-response without waking the object.
//   - newgame requires a seat (a seatless/peek socket could wipe a live game).
//   - states are validated (object, 2 players, 25 tiles, <=512 KB) before
//     they're stored; storage errors answer with a reject instead of silence.
//   - Coco Attack cost/enabled come from the stored config, and the attacker
//     must be the non-active seat.
//   - only seated players may relay side-channel messages (stats, customs, fx).
//     v71: and only the allow-listed async side messages (customs, stats, side,
//     fx, wordreq/wordok/wordno/addword, undoreq/undook/undono). The dormant
//     host-authoritative relay protocol (start/state/timer/act/sel/gameover as
//     plain `type`) is NOT relayed any more — it is unreachable while the client
//     hard-codes useAsync=true, and re-opening it would re-open the forgery hole.
//   - newgame is acked with moveok {q} like a move.
//   - rooms idle for 90 days are wiped by an alarm.
//
// v71 (2026-09-13): revisions. Every accepted write bumps a room-wide `rev`,
//   and the room remembers, per seat, the newest rev that seat did NOT author
//   (`fr`). A move/newgame carrying `base` (the rev the client's board was built
//   on) is rejected as `stale` when base < fr[seat]: the opponent moved, a Coco
//   Attack landed, or a rematch started since the client last looked, so the
//   snapshot would roll that back. A client's own successive pushes (selection
//   syncs) never trip it. Clients without `base` (pre-v71) are accepted as before.
//   welcome/moveok/state/newgame/reject/gameover all carry the current rev.
//
// v73 (2026-09-26): live selections. While a player spells a word their client
//   sends {type:'livesel', ids, r, t} (tile ids, round, turn) instead of pushing
//   the whole game after every letter — the room used to store (and bump the
//   revision for) each one. livesel is relayed to the opponent for display and
//   never stored. The welcome advertises 'livesel' in caps; clients only switch
//   to it when they see that, so an old deployment keeps getting full states.
//
// v106: cached clients still send stats, customs and addword. Discard them.
// Single-word approvals and optional sharing are scoped to the two current
// sockets. Consent and shared history/dictionaries never enter room storage.
//
// Wire protocol (v62 envelope + v71 rev/base): every game message is {type:'__a', op}.
//   client → server: hello, peek, ping, move, newgame, gameover, coco, push, pushoff
//   side channel (seated, filtered): side, fx, wordreq/wordok/wordno, undo*, livesel, bond, pointing, point
//   server → client: welcome, roster, pong, moveok, reject, state, newgame,
//                    gameover, peer, pushok, rosterchange (watching a rejoin screen only)

const PING = '{"type":"__a","op":"ping"}';
const PONG = '{"type":"__a","op":"pong"}';
const LIVE_MS = 45e3;              // a seat with no traffic for this long counts as gone
const MAX_STATE_BYTES = 512 * 1024;
const IDLE_WIPE_MS = 90 * 864e5;   // rooms untouched this long are deleted
const OPEN = 1;
const CAPS = ["livesel", "sealed", "point"]; // features this deployment understands (sent in welcome)
const POINT_INTERVAL_MS = 1000;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const parts = url.pathname.split("/").filter(Boolean);
    if (parts[0] === "r" && parts[1]) {
      if (request.headers.get("Upgrade") !== "websocket")
        return new Response("Expected WebSocket", { status: 426 });
      const code = parts[1].toUpperCase().slice(0, 64);
      const id = env.ROOMS.idFromName(code);
      return env.ROOMS.get(id).fetch(request);
    }
    if (parts.length === 0 || parts[0] === "health")
      return new Response("SpellCoco relay OK", { status: 200, headers: { "content-type": "text/plain" } });
    return new Response("Not found", { status: 404 });
  }
};

const record = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const integer = (v, max) => Number.isInteger(v) && v >= 0 && v <= max;
const seatIndex = (v) => v === 0 || v === 1;
const word = (v) => typeof v === "string" && /^[A-Z]{2,15}$/.test(v);
const validGameId = (v) => v == null || (typeof v === "string" && /^[A-Za-z0-9]{4,24}$/.test(v));
function validPlayer(p) {
  return record(p) && typeof p.name === "string" && p.name.length > 0 && p.name.length <= 24
    && integer(p.score, Number.MAX_SAFE_INTEGER) && integer(p.gems, 9999)
    && (p.wordsPlayed == null || Array.isArray(p.wordsPlayed));
}
function validState(s) {
  if (!record(s)) return false;
  if (!validGameId(s.id)) return false;
  if (!Array.isArray(s.players) || s.players.length !== 2 || !s.players.every(validPlayer)) return false;
  if (!seatIndex(s.turnIndex) || !seatIndex(s.startIndex) || !integer(s.round, 99) || s.round < 1) return false;
  if (!Array.isArray(s.tiles) || s.tiles.length !== 25 || !s.tiles.every((t) =>
    record(t) && typeof t.char === "string" && /^[A-Z]$/.test(t.char)
    && [null, "DL", "TL", "2W", "3W"].includes(t.mult) && typeof t.gem === "boolean")) return false;
  if (!Array.isArray(s.sel) || s.sel.some((id) => !integer(id, 24)) || new Set(s.sel).size !== s.sel.length) return false;
  if (typeof s.over !== "boolean" || typeof s.cocoTimerActive !== "boolean" || !integer(s.timeLeft, Number.MAX_SAFE_INTEGER)) return false;
  if (s.cocoPendingFor != null && !seatIndex(s.cocoPendingFor)) return false;
  if (s.finalPlayers != null && (!Array.isArray(s.finalPlayers) || s.finalPlayers.length !== 2 || !s.finalPlayers.every(validPlayer))) return false;
  try { if (new TextEncoder().encode(JSON.stringify(s)).byteLength > MAX_STATE_BYTES) return false; } catch { return false; }
  return true;
}
// A still-playable board may retain every letter of an unplayed solution.
// Keep scores on live snapshots, never solution paths, swap letters or words.
// Projection is read-only. The authoritative game still holds the recap.
function pointsOnly(w) {
  if (!record(w) || (!w.best && !w.swapBest)) return w;
  const out = { ...w };
  if (w.best) {
    out.best = null;
    if (integer(w.best.score, 99999)) {
      if (typeof w.word === "string" && w.best.word === w.word) out.best = { word: w.word, score: w.best.score };
      else out.bestScore = w.best.score;
    }
  }
  if (w.swapBest) {
    out.swapBest = null;
    if (integer(w.swapBest.score, 99999)) out.swapScore = w.swapBest.score;
  }
  return out;
}
function livePlayers(players) {
  return players.map(p => Array.isArray(p?.wordsPlayed) ? { ...p, wordsPlayed: p.wordsPlayed.map(pointsOnly) } : p);
}
function project(obj) {
  const s = obj.state;
  if (!s || s.over || !Array.isArray(s.players)) return obj;
  const state = { ...s, players: livePlayers(s.players) };
  if (Array.isArray(s.finalPlayers)) state.finalPlayers = livePlayers(s.finalPlayers);
  return { ...obj, state };
}
// Restore the withheld fields only on the exact same play. Neither a rematch
// nor an edited entry can inherit an old solution. Cached senders do not
// distinguish public words from a private dictionary, so keep only points on
// new suggestions from them, including in the finished game.
function carrySolutions(players, prior, capable) {
  let restored = false;
  players.forEach((p, i) => {
    if (!Array.isArray(p.wordsPlayed)) return;
    const before = prior?.[i];
    p.wordsPlayed = p.wordsPlayed.map((w, j) => {
      if (!record(w)) return w;
      const was = before?.wordsPlayed?.[j];
      if (record(was) && before.id === p.id && w.round === was.round && w.word === was.word && w.score === was.score) {
        const out = { ...w };
        for (const k of ["best", "swapBest", "bestScore", "swapScore"]) {
          if (Object.hasOwn(was, k)) out[k] = was[k];
          else delete out[k];
        }
        if (was.best || was.swapBest) restored = true;
        return out;
      }
      return capable ? w : pointsOnly(w);
    });
  });
  return restored;
}

const effects = new Set(["tileSelect", "tileDeselect", "submit", "longWord", "invalid", "shuffle", "swap", "timerWarn", "gameOver", "cocoAttack"]);
const line = v => typeof v === "string" && v.length > 0 && v.length <= 512;

// Rebuild every packet, including nested fields, so an old or extended
// client can't inadvertently attach its entire profile to a game effect.
function sidePacket(m) {
  const type = m.type;
  switch (m.type) {
    case "side":
      for (const k of ["host", "guest"]) if (typeof m[k] === "string" && /^[A-Za-z0-9 '\-]{1,24}$/.test(m[k])) return { type, [k]: m[k] };
      return null;
    case "fx": {
      const out = { type };
      for (const k of ["toast", "celebrate", "bubble"]) if (line(m[k])) out[k] = m[k];
      if (out.bubble && integer(m.bubbleDelay, 20000)) out.bubbleDelay = m.bubbleDelay;
      if (record(m.overlay) && line(m.overlay.t)) {
        out.overlay = { t: m.overlay.t };
        if (line(m.overlay.s)) out.overlay.s = m.overlay.s;
      }
      if (m.coco === true) out.coco = true;
      if (effects.has(m.sfx)) out.sfx = m.sfx;
      if (Object.keys(out).length === 1) return null;
      if (typeof m.event === "string" && /^[A-Za-z0-9:]{1,64}$/.test(m.event)) out.event = m.event;
      return out;
    }
    case "wordreq": case "wordok": case "wordno": return word(m.w) ? { type, w: m.w } : null;
    case "undoreq": return typeof m.from === "string" && typeof m.to === "string" && /^[A-Z]$/.test(m.from) && /^[A-Z]$/.test(m.to)
      ? { type, from: m.from, to: m.to } : null;
    case "undook": case "undono": return { type };
    case "livesel": return Array.isArray(m.ids) && m.ids.length <= 25 && m.ids.every((id) => integer(id, 24))
      && new Set(m.ids).size === m.ids.length && integer(m.r, 99) && seatIndex(m.t)
      ? { type, ids: m.ids, r: m.r, t: m.t } : null;
    default: return null;
  }
}
function seated(info) { return !!info && seatIndex(info.seat); }
function bondKey() {
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, "0")).join("");
}
function bondPacket(m, grants) {
  const header = { type: "bond", op: m.op, key: m.key };
  if (grants & 1) {
    if (m.op === "hello" && typeof m.restore === "boolean" && integer(m.classic, 2)
        && typeof m.proof === "string" && /^[a-f0-9]{64}$/.test(m.proof))
      return { ...header, restore: m.restore, proof: m.proof, classic: m.classic };
    if (m.op === "results" && Array.isArray(m.rows) && m.rows.length <= 64
        && m.rows.every(r => Array.isArray(r) && r.length === 3 && r[0] != null && validGameId(r[0])
          && integer(r[1], 999999) && integer(r[2], 999999))) return { ...header, rows: m.rows };
  }
  if ((grants & 2) && m.op === "words" && Array.isArray(m.words) && m.words.length <= 128
      && m.words.every(word) && typeof m.last === "boolean") return { ...header, words: m.words, last: m.last };
  return null;
}
const revOf = (v) => (Number.isInteger(v) && v >= 0) ? v : null;

export class Room {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this.pointAfter = [0, 0]; // Per seat, in memory only. No tile or preference survives delivery.
    // Heartbeats are answered by the runtime while we sleep. Exact-string match
    // on what the client's JSON.stringify produces.
    this.state.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG));
  }

  // ---- socket bookkeeping (attachments survive hibernation) ----
  info(ws) { try { return ws.deserializeAttachment() || null; } catch { return null; } }
  setInfo(ws, obj) { try { ws.serializeAttachment(obj); return true; } catch { return false; } }
  lastSeen(ws, info) {
    let t = (info && info.last) || 0;
    try { const a = this.state.getWebSocketAutoResponseTimestamp(ws); if (a) t = Math.max(t, a.getTime()); } catch {}
    return t;
  }
  sockets() { try { return this.state.getWebSockets(); } catch { return []; } }
  liveSeat(ws, info, now) {
    return ws.readyState === OPEN && seated(info) && !info.retired && this.lastSeen(ws, info) > now - LIVE_MS;
  }
  connectedSeats(seats) {
    const now = Date.now();
    const connected = seats.map(() => false);
    for (const s of this.sockets()) {
      const player = this.info(s);
      if (this.liveSeat(s, player, now) && seats[player.seat]) connected[player.seat] = true;
    }
    return connected;
  }
  // A name chooser only needs to know when to repeat its read-only peek.
  // No seat, match or partner information goes in this signal.
  rosterChanged() {
    for (const ws of this.sockets()) {
      const info = this.info(ws);
      if (info?.watch && !seated(info) && !info.retired) this.send(ws, { type: "__a", op: "rosterchange" });
    }
  }

  // A seat can be reclaimed by name. A grant cannot. Recheck the current
  // sockets on each packet, even after waking up from hibernation.
  pair(ws) {
    const seatedSockets = this.sockets().filter(s => s.readyState === OPEN && seated(this.info(s)));
    if (seatedSockets.length !== 2 || !seatedSockets.includes(ws)) return null;
    const peer = seatedSockets.find(s => s !== ws);
    const a = this.info(ws), b = this.info(peer), now = Date.now();
    if (!this.liveSeat(ws, a, now) || !this.liveSeat(peer, b, now) || a.seat === b.seat) return null;
    return { ws, peer, a, b };
  }
  clearGrants(leaving) {
    for (const s of this.sockets()) {
      const info = this.info(s);
      if (!info?.bond && !info?.requestedWord) continue;
      const hadBond = !!info.bond;
      delete info.bond;
      delete info.requestedWord;
      if (!this.setInfo(s, info)) { try { s.close(1011, "session unavailable"); } catch {} }
      if (hadBond && s !== leaving) this.send(s, { type: "bond", op: "closed" });
    }
  }
  retire(ws, reason) {
    // A delayed close event for this socket must not revoke its replacement.
    this.clearGrants(ws);
    this.setInfo(ws, { seat: null, retired: true });
    try { ws.close(1000, reason); } catch {}
  }
  status({ ws, peer, a, b }, key = bondKey(), mine = 0, theirs = 0) {
    a.bond = { key, mask: mine };
    b.bond = { key, mask: theirs };
    if (!this.setInfo(ws, a) || !this.setInfo(peer, b)) { this.clearGrants(); return; }
    this.send(ws, { type: "bond", op: "status", key, mine, peer: theirs });
    this.send(peer, { type: "bond", op: "status", key, mine: theirs, peer: mine });
  }
  onBond(pair, m) {
    const { a, b, peer } = pair;
    if (!a.capable || !b.capable || !a.bond || !b.bond || a.bond.key !== m.key || b.bond.key !== m.key) return;
    const mine = a.bond.mask, theirs = b.bond.mask;
    if (m.op === "want" && integer(m.mask, 3)) {
      // Any withdrawal invalidates every queued packet from the old grant.
      const key = (mine & ~m.mask) ? bondKey() : m.key;
      return this.status(pair, key, m.mask, theirs);
    }
    const packet = bondPacket(m, mine & theirs);
    if (packet) this.send(peer, packet);
  }
  async onPoint(ws, m) {
    const pair = this.pair(ws);
    if (!pair) return;
    const { a, b, peer } = pair;
    if (m.type === "pointing") {
      // Each player announces their own availability. The recipient decides
      // locally whether to display a point, even if a setting just changed.
      if (Object.keys(m).length === 2 && typeof m.enabled === "boolean")
        this.send(peer, { type: "pointing", enabled: m.enabled });
      return;
    }
    const { id, gid, r, t, rev } = m;
    if (Object.keys(m).length !== 6 || !integer(id, 24) || gid == null || !validGameId(gid)
        || !integer(r, 99) || r < 1 || t !== b.seat || !integer(rev, Number.MAX_SAFE_INTEGER)) return;
    // Limit attempts before reading the board, including overlapping requests.
    const now = Date.now();
    if (now < this.pointAfter[a.seat]) return;
    this.pointAfter[a.seat] = now + POINT_INTERVAL_MS;
    try {
      const game = await this.state.storage.get("game");
      if (game?.over !== false || game.id !== gid || game.round !== r || game.turnIndex !== t
          || !Array.isArray(game.tiles) || game.tiles.length !== 25) return;
      // Check the revision last so a move during the board read wins.
      if (await this.rev() !== rev) return;
    } catch { return; } // A missing preview should never trigger a move rejection.
    // Neither a replacement socket nor a re-hello inherits a gesture in flight.
    const live = this.pair(ws);
    if (live?.peer !== peer || live.b.seat !== t || live.a.epoch !== a.epoch || live.b.epoch !== b.epoch) return;
    this.send(peer, { type: "point", id, gid, r, t, rev });
  }
  onSide(ws, m) {
    const pair = this.pair(ws);
    if (!pair) {
      if (this.info(ws)?.bond || this.info(ws)?.requestedWord) this.clearGrants();
      return;
    }
    if (m.type === "bond") return this.onBond(pair, m);
    const packet = sidePacket(m);
    if (!packet) return;
    const { a, b, peer } = pair;
    if (packet.type === "wordreq") {
      // This single question works even with a cached client. Approval of
      // one word grants no access to either player's personal dictionary.
      b.requestedWord = packet.w;
      if (!this.setInfo(peer, b)) return;
    } else if (packet.type === "wordok" || packet.type === "wordno") {
      if (packet.w !== a.requestedWord) return;
      delete a.requestedWord;
      if (!this.setInfo(ws, a)) return;
    }
    this.send(peer, packet);
  }
  rememberMove(ws, seat, q, rev) {
    // Storage awaits can outlive a consent change. Never write an earlier
    // copy of the attachment over a withdrawal or a new socket session.
    const info = this.info(ws);
    if (info && info.seat === seat) this.setInfo(ws, { ...info, move: { q, rev } });
  }

  async fetch(request) {
    const pair = new WebSocketPair();
    const client = pair[0], server = pair[1];
    this.state.acceptWebSocket(server);
    this.setInfo(server, { seat: null, name: null, last: Date.now() });
    return new Response(null, { status: 101, webSocket: client });
  }
  async webSocketMessage(ws, data) {
    try { await this.onMessage(ws, data); }
    catch (e) {
      console.error("room handler failed", e && e.message);
      // No q on purpose: the client treats a reject echoing its q as an ack.
      this.send(ws, { type: "__a", op: "reject", reason: "error", state: null });
    }
  }
  async webSocketClose(ws) { this.drop(ws); }
  async webSocketError(ws) { this.drop(ws); }
  drop(ws) {
    const me = this.info(ws);
    // A replacement can finish its hello before the old tab's close arrives.
    if (!seated(me) || this.sockets().some(s => s !== ws && s.readyState === OPEN && this.info(s)?.seat === me.seat)) {
      this.setInfo(ws, { seat: null, retired: true });
      try { ws.close(); } catch {}
      return;
    }
    this.retire(ws, "closed");
    this.toOthers(ws, { type: "__a", op: "peer", seat: me.seat, present: false });
    this.rosterChanged();
  }

  async onMessage(ws, data) {
    let m;
    try { m = JSON.parse(data); } catch { return; }
    if (!m || typeof m !== "object") return;
    let inf = this.info(ws);
    if (ws.readyState !== OPEN || inf?.retired) return;
    // Check liveness before updating last-seen. Gestures cannot revive a
    // stale seat, alter partner grants or write anything to an attachment.
    if (m.type === "pointing" || m.type === "point") return this.onPoint(ws, m);
    if (seated(inf) && this.lastSeen(ws, inf) <= Date.now() - LIVE_MS) {
      this.clearGrants();
      inf = this.info(ws);
    }
    if (inf) { inf.last = Date.now(); this.setInfo(ws, inf); }
    if (m.type === "__a") {
      if (m.op === "hello") return this.onHello(ws, m);
      if (m.op === "peek") return this.onPeek(ws, m);
      if (m.op === "ping") return this.send(ws, { type: "__a", op: "pong" });
      if (m.op === "move") return this.onMove(ws, m);
      if (m.op === "newgame") return this.onNewGame(ws, m);
      if (m.op === "gameover") return this.onGameOver(ws, m);
      if (m.op === "coco") return this.onCoco(ws, m);
      if (m.op === "push") return this.onPush(ws, m);
      if (m.op === "pushoff") return this.onPushOff(ws, m);
      return; // Reserved protocol: never forward client-forged server messages.
    }
    if (seated(inf)) this.onSide(ws, m);
  }

  // ---- v71 revisions ----
  async rev() { return (await this.state.storage.get("rev")) || 0; }
  // Is `base` (the rev the client's snapshot was built on) older than the last
  // write somebody ELSE made? Missing/invalid base ⇒ legacy client ⇒ no check.
  async stale(seat, base) {
    base = revOf(base);
    if (base == null) return false;
    const fr = (await this.state.storage.get("fr")) || [0, 0];
    return base < (fr[seat] || 0);
  }
  // v87: only the same ordered stream may run ahead of its own acks. A
  // replay or another tab/device must not bypass revisions just for sharing a seat.
  async staleMove(ws, m, rev, newMatch = false) {
    const me = this.info(ws), base = revOf(m.base);
    if (m.stream != null) {
      if (typeof m.stream !== "string" || !/^[a-z0-9]{24}$/.test(m.stream) || !integer(m.q, Number.MAX_SAFE_INTEGER)) return true;
      const head = await this.state.storage.get("moveHead");
      const own = head && head.seat === me.seat && head.stream === m.stream && (newMatch || head.gid === (m.state.id || null)) && head.rev === rev;
      if (own && m.q <= head.q) return true;
      return (base == null || base < rev) && !(own && m.q > head.q) && rev !== 0;
    }
    // Compatibility: cached clients have no stream; own writes may outrun acks
    // across reconnects, but foreign writes still invalidate their base.
    const last = me.move;
    if (last && Number.isInteger(m.q) && m.q <= last.q) return true;
    return this.stale(me.seat, m.base);
  }
  // Record an accepted write by `by` (a seat, or -1 for a server-side change
  // such as Coco Attack): bump rev, and mark it foreign to every other seat.
  async bump(by) {
    const r = (await this.rev()) + 1;
    const fr = (await this.state.storage.get("fr")) || [0, 0];
    for (const s of [0, 1]) if (s !== by) fr[s] = r;
    await this.state.storage.put("rev", r);
    await this.state.storage.put("fr", fr);
    return r;
  }

  // A player announces who they are; assign/restore their seat by NAME so the
  // same person keeps their seat across devices and reopens. The dev nonce
  // guards the seat while it's LIVE, and lets a device rename itself.
  async onHello(ws, m) {
    const current = this.info(ws);
    if (ws.readyState !== OPEN || current?.retired) return;
    // A re-hello can change identity or capability. Pings are the keepalive.
    // A visitor denied a seat must not disrupt an existing pair.
    if (seated(current)) this.clearGrants(m.bond === 1 ? null : ws);
    const epoch = (current?.epoch || 0) + 1;
    const latest = () => ws.readyState === OPEN && this.info(ws)?.epoch === epoch;
    if (!this.setInfo(ws, { ...this.info(ws), epoch, capable: false, watch: false })) return;
    const name = String(m.name || "Player").replace(/[^A-Za-z0-9 '\-]/g, "").slice(0, 24) || "Player";
    const dev = typeof m.dev === "string" && m.dev ? m.dev.slice(0, 40) : null;
    let seats = await this.state.storage.get("seats") || [];
    if (!latest()) return;
    let seat = seats.findIndex((s) => s && s.name === name);
    if (seat === -1 && dev) {
      const mine = seats.findIndex((s) => s && s.dev === dev);
      if (mine !== -1) { seat = mine; seats[mine].name = name; await this.state.storage.put("seats", seats); }
    }
    if (seat === -1) {
      if (seats.length < 2) { seat = seats.length; seats.push({ name, dev }); await this.state.storage.put("seats", seats); }
    } else {
      let liveOther = false;
      const now = Date.now();
      for (const s of this.sockets()) {
        if (s === ws) continue;
        const info = this.info(s);
        if (!info || info.seat !== seat || s.readyState !== OPEN) continue;
        if (this.liveSeat(s, info, now)) liveOther = true;
        else this.retire(s, "stale");
      }
      if (liveOther && !(dev && seats[seat].dev && seats[seat].dev === dev)) {
        const prev = this.info(ws);
        this.send(ws, { type: "__a", op: "welcome", seat: seated(prev) ? prev.seat : -1, busy: true, full: false,
          names: seats.map((s) => s ? s.name : null), state: null, config: null });
        return;
      }
      if (dev && seats[seat].dev !== dev) { seats[seat].dev = dev; await this.state.storage.put("seats", seats); }
      if (liveOther) {
        for (const s of this.sockets()) {
          if (s === ws) continue;
          const info = this.info(s);
          if (info && info.seat === seat) this.retire(s, "superseded");
        }
      }
    }
    if (!latest()) return;
    if (seat !== -1) this.clearGrants();
    if (!this.setInfo(ws, { seat, name, last: Date.now(), epoch })) return;
    const game = await this.state.storage.get("game") || null;
    const config = await this.state.storage.get("config") || null;
    // Seated clients can distinguish a pending retry from a superseded disk record.
    // Cached clients ignore head and keep their existing revision/turn checks.
    const rev = await this.rev(), head = seat === -1 ? null : (await this.state.storage.get("moveHead")) || null;
    if (!latest()) return;
    // Only the earlier arrival receives the peer event below. The returning
    // player needs the other seat's current status on the first board too.
    const presence = seatIndex(seat) && seats[1 - seat] ? { opponentConnected: this.connectedSeats(seats)[1 - seat] } : {};
    this.send(ws, { type: "__a", op: "welcome", seat, full: seat === -1, names: seats.map((s) => s ? s.name : null), ...presence,
      state: seat === -1 ? null : game, config: seat === -1 ? null : config, rev, caps: CAPS, head });
    if (seat !== -1 && ws.readyState === OPEN) {
      const info = this.info(ws);
      if (!info || info.seat !== seat || info.name !== name) return;
      this.toOthers(ws, { type: "__a", op: "peer", seat, name, present: true });
      this.rosterChanged();
      if (m.bond === 1 && this.setInfo(ws, { ...info, capable: true })) {
        const pair = this.pair(ws);
        if (pair?.b.capable) this.status(pair);
      }
    }
    await this.touch();
  }

  // Read-only: report who holds seats WITHOUT assigning one.
  async onPeek(ws, m) {
    const seats = await this.state.storage.get("seats") || [];
    // Optional lightweight status for the eight remembered rooms. A peek
    // never claims a seat or returns a board, score, device or match ID.
    const g = m?.status === true ? await this.state.storage.get("game") : null;
    const status = g && seatIndex(g.turnIndex) ? { active: g.turnIndex, over: !!g.over } : {};
    // Opt in only on the chooser. Old clients and Home keep the same reply.
    // Inspect the same live sockets as hello, including hibernated heartbeats.
    // Never return device IDs, timestamps or the pairing attachments.
    const info = this.info(ws);
    if (m?.watch === true && info && !seated(info) && !info.retired) {
      status.connected = this.connectedSeats(seats);
      if (!info.watch) this.setInfo(ws, { ...info, watch: true });
    }
    this.send(ws, { type: "__a", op: "roster", names: seats.map((s) => s ? s.name : null), full: seats.length >= 2, ...status });
  }

  async onMove(ws, m) {
    const me = this.info(ws);
    if (!seated(me)) { this.send(ws, { type: "__a", op: "reject", reason: "no-seat", q: m.q, state: null }); return; }
    const game = await this.state.storage.get("game");
    const rev = await this.rev();
    // Remember closing attempts even when rejected. v89 recaps omit the move's
    // ordering fields; reconnect/hibernation must not turn them into legacy ends.
    if (game && m.state && m.state.over === true && (!game.id || !m.state.id || game.id === m.state.id)) {
      const old = await this.state.storage.get("closingAttempts");
      const attempts = old && old.gid === (game.id || null) ? old : { gid: game.id || null, seats: [] };
      if (!attempts.seats.includes(me.seat)) { attempts.seats.push(me.seat); await this.state.storage.put("closingAttempts", attempts); }
    }
    // Echo q: a bad state can't be fixed by re-pushing, so let the client retire it.
    if (!validState(m.state)) { this.send(ws, { type: "__a", op: "reject", reason: "bad-state", q: m.q, state: null }); return; }
    // Id-less snapshots are pre-v71 clients: retain their turn checks below.
    if (game && game.id && m.state.id && game.id !== m.state.id) {
      const receipt = m.state.over ? await this.state.storage.get("finished." + m.state.id) : null;
      this.send(ws, { type: "__a", op: "reject", reason: "wrong-match", q: m.q, state: game, rev, receipt: receipt || null }); return;
    }
    if (game && game.over) { this.send(ws, { type: "__a", op: "reject", reason: "game-over", q: m.q, state: game, rev }); return; }
    // Id-less legacy moves must not erase the room's authoritative match id.
    if (game && game.id && !m.state.id) m.state.id = game.id;
    // v71: the snapshot was built before somebody else's write landed — storing it
    // would roll that write back (the READING-style replay after a lost ack, or a
    // selection sync racing a Coco Attack). The client adopts the state we return.
    if (game && await this.staleMove(ws, m, rev)) { this.send(ws, { type: "__a", op: "reject", reason: "stale", q: m.q, state: game, rev }); return; }
    if (game && typeof game.turnIndex === "number" && game.turnIndex !== me.seat) {
      this.send(ws, { type: "__a", op: "reject", reason: "not-your-turn", q: m.q, state: game, rev }); return;
    }
    const restored = carrySolutions(m.state.players, game?.players, me.capable);
    if (m.state.finalPlayers) carrySolutions(m.state.finalPlayers, null, me.capable);
    if (!validState(m.state)) return this.send(ws, { type: "__a", op: "reject", reason: "bad-state", q: m.q, state: null });
    await this.state.storage.put("game", m.state);
    if (m.config && typeof m.config === "object") await this.state.storage.put("config", m.config);
    const nrev = await this.bump(me.seat);
    await this.state.storage.put("moveHead", { seat: me.seat, gid: m.state.id || null, stream: m.stream || null, q: m.q ?? null, rev: nrev });
    this.rememberMove(ws, me.seat, m.q, nrev);
    // The closer has already drawn a provisional recap. Return the missing
    // alternatives with the closing receipt, never with a live ack.
    this.send(ws, { type: "__a", op: "moveok", q: m.q, rev: nrev,
      ...(m.state.over && restored && me.capable ? { state: m.state } : {}) });
    this.toOthers(ws, { type: "__a", op: "state", state: m.state, rev: nrev });
    await this.touch();
    // The closing snapshot normally precedes gameover. Notify on the first
    // accepted finish; game.over rejects both kinds of ending replay above.
    if (m.state.over)
      this.notifySeat(1 - me.seat, "Game over — open SpellCoco for the recap \u{1F3C6}").catch(() => {});
    else if (typeof m.state.turnIndex === "number")
      this.notifySeat(m.state.turnIndex, `${me.name || "Your opponent"} played — your move!`).catch(() => {});
  }

  // The game ended — mark the stored game finished and keep the final ranked
  // recap, so a player who rejoins later sees the ending (not a live board).
  async onGameOver(ws, m) {
    const me = this.info(ws);
    if (!seated(me)) { this.send(ws, { type: "__a", op: "reject", reason: "no-seat", q: m.q, gid: m.gid, state: null }); return; }
    if (!validGameId(m.gid) || !Array.isArray(m.players) || m.players.length !== 2 || !m.players.every(validPlayer)) {
      this.send(ws, { type: "__a", op: "reject", reason: "bad-state", q: m.q, gid: m.gid, state: null }); return;
    }
    const game = await this.state.storage.get("game");
    const rev = await this.rev();
    const reject = (reason) => this.send(ws, { type: "__a", op: "reject", reason, q: m.q, gid: m.gid, state: game || null, rev });
    if (!game) return reject("no-game");
    // Legacy clients omit gid; the active seat/turn checks still apply to them.
    if (game.id && m.gid && game.id !== m.gid) return reject("wrong-match");
    if (game.over) return reject("game-over");
    if (game.turnIndex !== me.seat) return reject("not-your-turn");
    if (await this.stale(me.seat, m.base)) return reject("stale");
    // Ordered/current clients finish only through the full closing snapshot.
    // A recap arriving first (or after a rejected move) cannot install scores.
    // Truly recap-only cached clients retain their fallback; a known closing
    // attempt requires acceptance, including v89's otherwise untagged recap.
    const attempts = await this.state.storage.get("closingAttempts");
    if (m.closing || m.stream != null || (attempts && attempts.gid === (game.id || null) && attempts.seats.includes(me.seat))) return reject("ending-pending");
    if (game && typeof game === "object") {
      game.over = true;
      const prior = m.players.map(p => game.players.find(q => seatIndex(p.id) && q.id === p.id));
      carrySolutions(m.players, prior, me.capable);
      game.finalPlayers = m.players.slice(0, 2);
      if (!validState(game)) { this.send(ws, { type: "__a", op: "reject", reason: "bad-state", q: m.q, gid: m.gid, state: null }); return; }
      await this.state.storage.put("game", game);
    }
    // Bind legacy endings to the stored match too; cached clients ignore gid/q.
    m.gid = game.id || m.gid;
    m.rev = await this.bump(me.seat);
    this.toOthers(ws, m);
    await this.touch();
    this.notifySeat(1 - me.seat, "Game over — open SpellCoco for the recap \u{1F3C6}").catch(() => {});
  }

  async onNewGame(ws, m) {
    const me = this.info(ws);
    if (!seated(me)) { this.send(ws, { type: "__a", op: "reject", reason: "no-seat", q: m.q, state: null }); return; }
    if (!validState(m.state)) { this.send(ws, { type: "__a", op: "reject", reason: "bad-state", q: m.q, state: null }); return; }
    // v71: a rematch pushed from a board that predates the opponent's own rematch
    // (both tapped Rematch while apart) would wipe theirs — same stale rule as moves.
    const game = await this.state.storage.get("game");
    if (game && await this.stale(me.seat, m.base)) { this.send(ws, { type: "__a", op: "reject", reason: "stale", q: m.q, state: game, rev: await this.rev() }); return; }
    // A lost start ack may retry even after completion. Return the room's state
    // so a refreshed client cannot reopen its locally restored start either.
    if (game && game.id && m.state.id === game.id) { this.send(ws, { type: "__a", op: "moveok", q: m.q, state: game, rev: await this.rev() }); return; }
    if (m.state.over) { this.send(ws, { type: "__a", op: "reject", reason: "bad-state", q: m.q, state: null }); return; }
    if (game && !game.over) {
      this.send(ws, { type: "__a", op: "reject", reason: "match-active", q: m.q, state: game, rev: await this.rev() }); return;
    }
    // A completed identity stays retired even on a fresh stream/socket. Cached
    // clients may omit base/stream, so ordering alone cannot catch this replay.
    if (m.state.id && await this.state.storage.get("finished." + m.state.id)) {
      this.send(ws, { type: "__a", op: "reject", reason: "stale", q: m.q, state: game || null, rev: await this.rev() }); return;
    }
    // A different match also needs an ordered operation: an older start must
    // not return after a subsequent rematch has finished on the same seat.
    if (game && await this.staleMove(ws, m, await this.rev(), true)) { this.send(ws, { type: "__a", op: "reject", reason: "stale", q: m.q, state: game, rev: await this.rev() }); return; }
    carrySolutions(m.state.players, null, me.capable);
    if (m.state.finalPlayers) carrySolutions(m.state.finalPlayers, null, me.capable);
    if (!validState(m.state)) return this.send(ws, { type: "__a", op: "reject", reason: "bad-state", q: m.q, state: null });
    // Archive only authoritative finished results, BEFORE replacing the room.
    // A refreshed client can then verify an unacked ending by replaying it.
    if (game && game.over && game.id) {
      const finished = await this.state.storage.get("finished") || [];
      if (!finished.includes(game.id)) finished.push(game.id);
      if (finished.length > 20) await this.state.storage.delete("finished." + finished.shift());
      await this.state.storage.put("finished", finished);
      await this.state.storage.put("finished." + game.id, { id: game.id, players: game.finalPlayers || game.players });
    }
    await this.state.storage.put("game", m.state);
    if (!m.state.id) await this.state.storage.put("closingAttempts", null); // pre-v71 rematches have no distinct match id
    if (m.config && typeof m.config === "object") await this.state.storage.put("config", m.config);
    const nrev = await this.bump(me.seat);
    await this.state.storage.put("moveHead", { seat: me.seat, gid: m.state.id || null, stream: m.stream || null, q: m.q ?? null, rev: nrev });
    this.rememberMove(ws, me.seat, m.q, nrev);
    if (m.q != null) this.send(ws, { type: "__a", op: "moveok", q: m.q, rev: nrev });
    this.toOthers(ws, { type: "__a", op: "newgame", state: m.state, config: m.config || null, rev: nrev });
    await this.touch();
    this.notifySeat(1 - me.seat, `${me.name || "Your opponent"} started a new game — come play!`).catch(() => {});
  }

  // Coco Attack: the attacker (non-active player) spends treats to mark the
  // opponent's turn. Applied server-side (bypassing the turn check) so it works
  // even when the victim is offline; the victim's client starts the timer when
  // it's their turn. Ignored if a mark/timer is already up or treats are short.
  async onCoco(ws, m) {
    const me = this.info(ws);
    if (!seated(me)) return;
    const game = await this.state.storage.get("game");
    if (!game || typeof game !== "object" || !Array.isArray(game.players) || game.players.length < 2 || game.over) return;
    if (typeof game.turnIndex === "number" && game.turnIndex === me.seat) return;   // attacker must be the non-active seat
    const cfg = await this.state.storage.get("config") || null;
    if (cfg && cfg.cocoAttackEnabled === false) return;
    const want = parseInt(cfg && cfg.cocoAttackCost, 10);
    const cost = Math.max(1, Math.min(99, Number.isFinite(want) ? want : (parseInt(m.cost, 10) || 4)));
    const victim = 1 - me.seat;
    const atk = game.players[me.seat];
    if (!atk || (atk.gems || 0) < cost) return;
    if (game.cocoPendingFor != null || game.cocoTimerActive) return;
    atk.gems -= cost;
    game.cocoPendingFor = victim;
    await this.state.storage.put("game", game);
    const msg = { type: "__a", op: "state", state: game, rev: await this.bump(-1) };   // v71: foreign to BOTH seats — a selection sync in flight must not erase the mark
    this.send(ws, msg);
    this.toOthers(ws, msg);
    await this.touch();
  }

  // A device registers for turn alerts. One record per device/endpoint,
  // bound to the seat NAME the socket holds. Capped at 8 records a room.
  async onPush(ws, m) {
    const me = this.info(ws);
    if (!seated(me) || !me.name) return;
    if (!m.sub || typeof m.sub.endpoint !== "string" || !/^https:\/\//.test(m.sub.endpoint)) return;
    const dev = typeof m.dev === "string" && m.dev ? m.dev.slice(0, 40) : null;
    let subs = await this.state.storage.get("push") || [];
    subs = subs.filter((s) => s && s.sub && s.sub.endpoint !== m.sub.endpoint && !(dev && s.dev === dev));
    subs.push({ name: me.name, dev, sub: { endpoint: m.sub.endpoint.slice(0, 1024), keys: (m.sub.keys && typeof m.sub.keys === "object") ? m.sub.keys : {} },
      url: (typeof m.url === "string" && /^https:\/\//.test(m.url)) ? m.url.slice(0, 300) : null });
    while (subs.length > 8) subs.shift();
    await this.state.storage.put("push", subs);
    this.send(ws, { type: "__a", op: "pushok" });
    await this.touch();
  }
  async onPushOff(ws, m) {
    const ep = m && typeof m.endpoint === "string" ? m.endpoint : null;
    const dev = m && typeof m.dev === "string" ? m.dev : null;
    if (!ep && !dev) return;
    const subs = await this.state.storage.get("push") || [];
    const keep = subs.filter((s) => s && !(ep && s.sub && s.sub.endpoint === ep) && !(dev && s.dev === dev));
    if (keep.length !== subs.length) await this.state.storage.put("push", keep);
  }

  // Push "your move" to a seat's registered devices — unless that player has a
  // live socket in the room right now (never ping someone mid-game).
  async notifySeat(targetSeat, body) {
    try {
      if (!this.env || !this.env.VAPID_JWK) return;
      if (targetSeat == null || targetSeat < 0) return;
      const now = Date.now();
      for (const s of this.sockets()) {
        const info = this.info(s);
        if (info && info.seat === targetSeat && this.lastSeen(s, info) > now - LIVE_MS) return;
      }
      const seats = await this.state.storage.get("seats") || [];
      const name = seats[targetSeat] && seats[targetSeat].name;
      if (!name) return;
      const subs = await this.state.storage.get("push") || [];
      const mine = subs.filter((s) => s && s.name === name);
      if (!mine.length) return;
      const gone = [];
      for (const rec of mine) {
        const r = await sendWebPush(this.env, rec.sub, JSON.stringify({ title: "SpellCoco \u{1F43E}", body, url: rec.url || "https://westsmith.github.io/SpellCoco/" }));
        if (r === "gone") gone.push(rec);
      }
      if (gone.length) await this.state.storage.put("push", subs.filter((s) => !gone.includes(s)));
    } catch (e) {}
  }

  // ---- idle-room expiry ----
  async touch() {
    try {
      const now = Date.now();
      // Throttled to hourly: Coco-timer ticks push a move every second.
      if (this._touched && now - this._touched < 36e5) return;
      this._touched = now;
      await this.state.storage.put("lastWrite", now);
      const cur = await this.state.storage.getAlarm();
      const want = now + IDLE_WIPE_MS;
      if (cur == null || want - cur > 864e5) await this.state.storage.setAlarm(want);
    } catch {}
  }
  async alarm() {
    try {
      const now = Date.now();
      const live = this.sockets().some((s) => this.lastSeen(s, this.info(s)) > now - LIVE_MS);
      if (live) { await this.state.storage.setAlarm(now + 7 * 864e5); return; }
      const last = (await this.state.storage.get("lastWrite")) || 0;
      if (Date.now() - last < IDLE_WIPE_MS) { await this.state.storage.setAlarm(last + IDLE_WIPE_MS); return; }
      await this.state.storage.deleteAll();   // also clears the alarm
    } catch (e) { console.error("alarm failed", e && e.message); }
  }

  send(ws, obj) { try { if (ws.readyState === OPEN) ws.send(JSON.stringify(project(obj))); } catch {} }
  toOthers(ws, obj) { for (const s of this.sockets()) if (s !== ws && seated(this.info(s))) this.send(s, obj); }
}

// ---- Web Push (RFC 8291 aes128gcm + VAPID) ----
const te = (s) => new TextEncoder().encode(s);
function b64uEnc(buf) {
  let s = ""; const a = new Uint8Array(buf);
  for (let i = 0; i < a.length; i++) s += String.fromCharCode(a[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function b64uDec(str) {
  let s = String(str || "").replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  const b = atob(s); const a = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i);
  return a;
}
function cat(...parts) {
  let n = 0; for (const p of parts) n += p.length;
  const out = new Uint8Array(n); let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
async function hkdf(salt, ikm, info, len) {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, len * 8));
}
export async function encryptPush(sub, payload, testKeys) {
  const clientPub = b64uDec(sub.keys.p256dh);
  const auth = b64uDec(sub.keys.auth);
  const eph = testKeys ? testKeys.pair : await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const ephPub = new Uint8Array(await crypto.subtle.exportKey("raw", eph.publicKey));
  const peer = await crypto.subtle.importKey("raw", clientPub, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: peer }, eph.privateKey, 256));
  const ikm = await hkdf(auth, ecdh, cat(te("WebPush: info\0"), clientPub, ephPub), 32);
  const salt = testKeys ? testKeys.salt : crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, te("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, te("Content-Encoding: nonce\0"), 12);
  const plain = cat(te(payload), new Uint8Array([2]));
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, plain));
  const rs = new Uint8Array(4); new DataView(rs.buffer).setUint32(0, 4096);
  return cat(salt, rs, new Uint8Array([ephPub.length]), ephPub, ct);
}
async function vapidAuth(env, endpoint) {
  const jwk = JSON.parse(env.VAPID_JWK);
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const aud = new URL(endpoint).origin;
  const head = b64uEnc(te(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const body = b64uEnc(te(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1e3) + 12 * 3600, sub: "mailto:thestudent@gmail.com" })));
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, te(head + "." + body));
  const pub = b64uEnc(cat(new Uint8Array([4]), b64uDec(jwk.x), b64uDec(jwk.y)));
  return `vapid t=${head}.${body}.${b64uEnc(sig)}, k=${pub}`;
}
async function sendWebPush(env, sub, payload) {
  try {
    if (!sub || !sub.endpoint || !sub.keys || !sub.keys.p256dh || !sub.keys.auth) return "bad";
    const body = await encryptPush(sub, payload);
    const res = await fetch(sub.endpoint, { method: "POST", headers: { Authorization: await vapidAuth(env, sub.endpoint), "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: "86400", Urgency: "normal" }, body });
    if (res.status === 404 || res.status === 410) return "gone";
    return res.ok || res.status === 201 ? "ok" : "fail:" + res.status;
  } catch (e) { return "err"; }
}
