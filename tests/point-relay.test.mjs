import test from 'node:test';
import assert from 'node:assert/strict';
import { copy, room, socket, state } from './helpers.mjs';

const point = { type:'point', id:0, gid:'match901', r:2, t:0, rev:7 };
const availability = enabled => ({ type:'pointing', enabled });
const send = (r, ws, packet) => r.onMessage(ws, JSON.stringify(packet));
function setup() {
  const h = room({ ...state(point.t, point.r), id:point.gid });
  h.db.set('rev', point.rev);
  const [player, watcher] = h.sockets;
  const visitor = socket(null, 'Visitor');
  h.sockets.push(visitor);
  return { ...h, player, watcher, visitor };
}

test('availability goes both ways and one tile goes only to the active seat, with no writes', async t => {
  const { r, db, sockets, player, watcher, visitor } = setup();
  const stored = copy(db), sessions = sockets.map(ws => r.info(ws));
  const put = t.mock.method(r.state.storage, 'put');
  const setInfo = t.mock.method(r, 'setInfo');
  await send(r, player, availability(true));
  await send(r, watcher, availability(false));
  await send(r, watcher, point);
  assert.deepEqual(player.messages, [availability(false), point]);
  assert.deepEqual(watcher.messages, [availability(true)]);
  assert.deepEqual(visitor.messages, []);
  assert.equal(put.mock.callCount(), 0);
  assert.equal(setInfo.mock.callCount(), 0);
  assert.deepEqual(db, stored);
  assert.deepEqual(sockets.map(ws => r.info(ws)), sessions);
});

test('pointing rejects extra fields, multiple tiles, missing fields and malformed values', async t => {
  const { r, sockets, watcher } = setup();
  const get = t.mock.method(r.state.storage, 'get');
  for (const enabled of [undefined, null, 0, 1, 'true', [], {}]) await send(r, watcher, availability(enabled));
  await send(r, watcher, { ...availability(true), words:['PLAY'] });
  for (const changes of [
    { id:-1 }, { id:25 }, { id:1.5 }, { id:'1' }, { id:null }, { id:[1, 2] },
    { gid:null }, { gid:'bad id' }, { r:0 }, { r:'2' }, { t:false }, { t:'0' },
    { rev:-1 }, { rev:'7' }, { rev:1.5 }, { rev:2 ** 53 },
    { ids:[1, 2] }, { word:'PLAY' }, { state:state() }, { enabled:true }, { q:1 }
  ]) await send(r, watcher, { ...point, ...changes });
  for (const field of Object.keys(point)) await send(r, watcher, { ...point, [field]:undefined });
  await send(r, watcher, { ...point, type:'__a', op:'point' });
  for (const ws of sockets) assert.deepEqual(ws.messages, []);
  assert.equal(get.mock.callCount(), 0);
});

test('only the watcher on this exact live match, round, turn and revision can point', async () => {
  // Independent attempts ensure the rate limit cannot mask a bad validation.
  for (const change of [
    { gid:'match902' }, { r:1 }, { r:3 }, { t:1 }, { rev:6 }, { rev:8 }
  ]) {
    const { r, watcher, player } = setup();
    await send(r, watcher, { ...point, ...change });
    assert.deepEqual(player.messages, []);
  }
  for (const change of [null, { id:undefined }, { over:true }, { turnIndex:1 }, { tiles:[] }]) {
    const { r, db, watcher, player } = setup();
    db.set('game', change && { ...db.get('game'), ...change });
    await send(r, watcher, point);
    assert.deepEqual(player.messages, []);
  }
  const { r, player, watcher } = setup();
  await send(r, player, point);
  await send(r, player, { ...point, t:1 });
  assert.deepEqual(watcher.messages, []);
});

test('neither packet can revive a stale seat, reach an absent peer or come from a visitor', async t => {
  const now = Date.now();
  t.mock.method(Date, 'now', () => now);
  for (const who of ['player', 'watcher']) for (const change of [
    { last:now - 45000 }, { retired:true }, { seat:null }, { closed:true }
  ]) {
    const h = setup(), ws = h[who];
    if (change.closed) ws.close();
    else h.r.setInfo(ws, { ...h.r.info(ws), ...change });
    for (const from of [h.watcher, h.visitor]) for (const msg of [availability(true), point])
      await send(h.r, from, msg);
    for (const s of h.sockets) assert.deepEqual(s.messages, []);
  }
  const { r, player, watcher, visitor } = setup();
  for (const msg of [availability(true), point]) await send(r, visitor, msg);
  assert.deepEqual(player.messages, []);
  assert.deepEqual(watcher.messages, []);
  r.setInfo(watcher, { ...r.info(watcher), last:now - 60000 });
  r.state.getWebSocketAutoResponseTimestamp = ws => ws === watcher ? new Date(now) : null;
  await send(r, watcher, point);
  assert.deepEqual(player.messages, [point]);
});

test('overlapping points are throttled before reads without delaying a move or the other seat', async t => {
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const { r, db, player, watcher } = setup();
  const get = t.mock.method(r.state.storage, 'get');
  await Promise.all(Array.from({ length:10 }, (_, id) => send(r, watcher, { ...point, id })));
  assert.deepEqual(player.messages, [point]);
  assert.equal(get.mock.calls.filter(c => c.arguments[0] === 'game').length, 1);
  now += 999;
  const last = { ...point, id:24 };
  await send(r, watcher, last);
  assert.deepEqual(player.messages, [point]);
  now++;
  await send(r, watcher, last);
  assert.deepEqual(player.messages, [point, last]);
  const next = { ...db.get('game'), turnIndex:1 };
  await send(r, player, { type:'__a', op:'move', state:next, q:1, base:7 });
  assert.deepEqual(player.messages.at(-1), { type:'__a', op:'moveok', q:1, rev:8 });
  assert.equal(watcher.messages.at(-1).op, 'state');
  const reverse = { ...point, t:1, rev:8 };
  await send(r, player, reverse);
  assert.deepEqual(watcher.messages.at(-1), reverse);
  assert.deepEqual(db.get('game'), next);
  assert.equal(db.get('rev'), 8);
});

test('a failed read, a new revision or a socket change during validation silently drops the point', async () => {
  for (const action of ['read error', 'revision', 'replace', 'player', 'watcher']) {
    const h = setup(), { r, sockets, player, watcher } = h;
    if (action === 'read error') r.state.storage.get = async () => { throw new Error('storage unavailable'); };
    const pending = r.webSocketMessage(watcher, JSON.stringify(point));
    if (action === 'revision') h.db.set('rev', point.rev + 1);
    if (action === 'replace') sockets[0] = socket(0, 'Replacement');
    if (action === 'player' || action === 'watcher') r.setInfo(h[action], { ...r.info(h[action]), epoch:1 });
    await pending;
    for (const ws of [player, ...sockets]) assert.deepEqual(ws.messages, []);
  }
});
