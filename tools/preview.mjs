#!/usr/bin/env node
// Local only. All client versions share one test relay, never one web origin.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { createRequire } from 'node:module';
import { makeRelay } from './preview/rooms.mjs';
import { listen } from './preview/http.mjs';
import { purrTag } from './preview/purr.mjs';

const usage = `node tools/preview.mjs [--port 4173] [--root .] [--data <directory>]
                       [--legacy-root <snapshot> [--legacy-port 4174]]
                       [--relay-root <snapshot>] [--purr <mono.wav> [--loop-purr]]

Paths resolve from the current directory. The default game is alongside this tool.
The optional second client has a separate web origin and uses the same local rooms.
Without --data, each run gets a new temporary directory. See tools/preview/README.md.`;
const string = { type: 'string' };
const { values } = parseArgs({ options: {
  root: string, data: string, port: string, 'legacy-root': string, 'legacy-port': string,
  'relay-root': string, purr: string, 'loop-purr': { type:'boolean' }, help: { type: 'boolean', short: 'h' }
}});
if (values.help) { console.log(usage); process.exit(0); }

function portNumber(value) {
  if (!/^\d+$/.test(value) || (+value !== 0 && (+value < 1024 || +value > 65535)))
    throw new Error('Choose a port from 1024 to 65535, or 0 to let the OS choose.');
  return +value;
}

async function start() {
  const requirePreview = createRequire(new URL('./preview/package.json', import.meta.url));
  let WebSocketServer;
  try { ({WebSocketServer} = requirePreview('ws')); }
  catch { throw new Error('From the repository run npm ci --prefix tools/preview --ignore-scripts --no-audit --no-fund'); }
  const project = resolve(import.meta.dirname, '..');
  const root = realpathSync(values.root || project);
  const port = portNumber(values.port ?? '4173');
  const clients = [{ name: 'Game', root, port }];
  if (values.purr) {
    const input = statSync(values.purr);
    if (!input.isFile() || input.size > 768044) throw new Error('Use only a short trimmed purr.');
    clients[0].sample = purrTag(readFileSync(values.purr), values['loop-purr']);
  }
  if (values['legacy-root']) {
    const legacyPort = portNumber(values['legacy-port'] ?? (port && port + 1));
    if (port && legacyPort === port) throw new Error('The two clients need different ports.');
    clients.push({ name: 'Second client', root: realpathSync(values['legacy-root']), port: legacyPort });
  } else if (values['legacy-port']) throw new Error('Choose --legacy-root to use --legacy-port.');
  for (const client of clients) {
    if (!existsSync(join(client.root, 'index.html'))) throw new Error('Missing index.html in ' + client.root);
  }
  const data = values.data ? resolve(values.data) : mkdtempSync(join(tmpdir(), 'spellcoco-preview-'));
  mkdirSync(data, { recursive: true, mode: 0o700 });
  const relay = await makeRelay(realpathSync(values['relay-root'] || root), realpathSync(data));
  const servers = [];
  for (const client of clients) {
    servers.push(await listen({ ...client, project, WebSocketServer, relay }));
  }
  console.log('Local preview only. Turn alerts and external definitions are disabled.');
  console.log('Test rooms:', data);
  servers.forEach(({ origin }, i) => console.log(clients[i].name + ': ' + origin + '/'));
  const stop = () => { for (const server of servers) server.stop(); };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}
start().catch(error => { console.error('Cannot start preview:', error.message); process.exit(1); });
