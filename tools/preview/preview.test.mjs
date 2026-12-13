// Integration tests for the optional localhost harness. No requests leave loopback.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { WebSocket } from 'ws';

const root = resolve(import.meta.dirname, '../..');

async function launch({ servers, data }) {
  const child = spawn(process.execPath, ['tools/preview.mjs', '--port', '0',
    '--legacy-root', '.', '--legacy-port', '0', '--data', data], { cwd: root });
  let log = '';
  const stopped = once(child, 'exit');
  const stop = async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
    await stopped;
  };
  servers.push(stop);
  child.stderr.on('data', buf => { log += buf; });
  for await (const buf of child.stdout) {
    log += buf;
    const urls = [...log.matchAll(/http:\/\/127\.0\.0\.1:\d+\//g)].map(m => m[0]);
    if (urls.length === 2) return { urls, stop };
  }
  throw new Error('Preview exited unexpectedly. ' + log);
}

function fixture(t) {
  const data = mkdtempSync(join(tmpdir(), 'spellcoco-relay-check-'));
  const servers = [];
  t.after(async () => {
    // The worker can still be writing its last-seen time after sending welcome.
    await Promise.all(servers.map(stop => stop()));
    rmSync(data, { recursive: true, force: true });
  });
  return { data, servers };
}

test('both origins serve isolated game assets and reject cross-origin peers', { timeout: 12000 }, async t => {
  const { urls } = await launch(fixture(t));
  assert.notEqual(urls[0], urls[1]);
  for (const url of urls) {
    const page = await fetch(url + '?game=ABCD');
    const html = await page.text();
    assert.equal(page.status, 200);
    const wsOrigin = url.slice(0, -1).replace('http:', 'ws:');
    assert.ok(page.headers.get('content-security-policy').includes("connect-src 'self' " + wsOrigin + ";"));
    assert.ok(html.includes(wsOrigin));
    assert.doesNotMatch(html, /\.workers\.dev|https:\/\/|Notification\.requestPermission|\.pushManager\.subscribe/);
    assert.match(html, /function pushSupported\(\)\{return false\}/);
    assert.match(html, /fonts\/fonts\.css/);
    assert.ok((await fetch(url + 'fonts/fonts.css')).ok);
    const clip = await fetch(url + 'coco-purr.wav');
    assert.equal(clip.headers.get('content-type'), 'audio/wav');
    assert.deepEqual(Buffer.from(await clip.arrayBuffer()), readFileSync(join(root, 'coco-purr.wav')));
    assert.equal((await fetch(url + 'other.wav')).status, 404);
    const backup = await fetch(url + 'backup.html');
    assert.equal(backup.status, 200);
    assert.match(backup.headers.get('content-security-policy'), /connect-src 'none'/);
    assert.doesNotMatch(await backup.text(), /https?:|unsafe-inline/);
    for (const asset of ['backup.js', 'backup.css']) assert.ok((await fetch(url + asset)).ok);
    for (const block of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) new Function(block[1]);
    const sw = await (await fetch(url + 'sw.js')).text();
    assert.match(sw, /addEventListener\('install'/);
    assert.match(sw, /addEventListener\('fetch'/);
    assert.doesNotMatch(sw, /showNotification|notificationclick/);
    assert.equal((await fetch(url, { method: 'POST' })).status, 405);
    assert.equal((await fetch(url, { headers: { Origin: 'null' } })).status, 403);
    for (const path of ['.git/config', 'worker/src/index.js', 'tools/preview.mjs',
      'README.md', 'room-ABCD.json', 'diagnostics.html', 'tests/client.test.mjs', '%2Fetc%2Fpasswd']) {
      assert.equal((await fetch(url + path)).status, 404, path);
    }
    const stranger = new WebSocket(wsOrigin + '/r/ABCD', { origin: 'null' });
    await assert.rejects(once(stranger, 'open'));
  }
});

const send = (ws, op, payload = {}) => ws.send(JSON.stringify({ type: '__a', op, ...payload }));
function receive(ws, op) {
  return new Promise(resolve => {
    function listen(buf) {
      const msg = JSON.parse(buf);
      if (msg.op !== op) return;
      ws.off('message', listen);
      resolve(msg);
    }
    ws.on('message', listen);
  });
}

async function joinRoom(url, name, code = 'ABCD') {
  const ws = new WebSocket(url.replace('http:', 'ws:') + 'r/' + code, { origin: new URL(url).origin });
  await once(ws, 'open');
  const welcome = receive(ws, 'welcome');
  send(ws, 'hello', { name, dev: 'tab' + name });
  return { ws, welcome: await welcome };
}

test('two clients share one Room, retries are checked and accepted moves survive restart', { timeout: 12000 }, async t => {
  const run = fixture(t);
  const { urls, stop } = await launch(run);
  const a = await joinRoom(urls[0], 'Sam'), b = await joinRoom(urls[1], 'Ana');
  assert.equal(a.welcome.seat, 0);
  assert.equal(b.welcome.seat, 1);
  const state = {
    id: 'MATCH001', round: 1, turnIndex: 0, startIndex: 0, sel: [], over: false,
    cocoTimerActive: false, timeLeft: 0,
    players: ['Sam', 'Ana'].map(name => ({ name, score: 0, gems: 3 })),
    tiles: Array.from({ length: 25 }, () => ({ char: 'A', gem: false, mult: null }))
  };
  send(a.ws, 'push', { sub: { endpoint: 'https://127.0.0.1/disabled' } });
  const stream = 'a'.repeat(24);
  const started = Promise.all([receive(a.ws, 'moveok'), receive(b.ws, 'newgame')]);
  send(a.ws, 'newgame', { state, stream, q: 1, base: 0 });
  const [ack, start] = await started;
  assert.equal(ack.rev, 1);
  assert.deepEqual(start.state, state);
  state.turnIndex = 1;
  state.players[0].score = 6;
  const move = { state, stream, q: 2, base: 1 };
  const played = Promise.all([receive(a.ws, 'moveok'), receive(b.ws, 'state')]);
  send(a.ws, 'move', move);
  const [moved, other] = await played;
  assert.equal(moved.rev, 2);
  assert.deepEqual(other.state, state);
  const rejected = receive(a.ws, 'reject');
  send(a.ws, 'move', move);
  assert.equal((await rejected).reason, 'stale');
  await stop();
  const stored = JSON.parse(readFileSync(join(run.data, 'room-ABCD.json'), 'utf8')).entries;
  assert.equal(stored.push, undefined);
  assert.deepEqual(stored.game, state);
  const reloaded = await launch(run);
  const returning = await joinRoom(reloaded.urls[1], 'Ana');
  assert.equal(returning.welcome.seat, 1);
  assert.equal(returning.welcome.rev, 2);
  assert.deepEqual(returning.welcome.state, state);
  const separate = await joinRoom(reloaded.urls[1], 'Ana', 'NEW1');
  assert.equal(separate.welcome.seat, 0);
  assert.equal(separate.welcome.state, null);
});
