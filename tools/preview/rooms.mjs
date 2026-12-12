import { existsSync, lstatSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';

// One private JSON file per local room. Commit each change before returning so
// a socket acknowledgement never outruns the corresponding disk write.
function storageFor(data, code) {
  const file = join(data, 'room-' + code + '.json');
  let db = { schema: 'spellcoco-preview/v1', entries: {}, alarm: null };
  if (existsSync(file)) {
    if (!lstatSync(file).isFile()) throw new Error('Room storage is not a regular file');
    const saved = JSON.parse(readFileSync(file, 'utf8'));
    if (saved.schema !== db.schema || !saved.entries || Array.isArray(saved.entries) || typeof saved.entries !== 'object')
      throw new Error('Unknown room format');
    db = saved;
  }
  const save = next => {
    const tmp = file + '.' + randomUUID() + '.tmp';
    writeFileSync(tmp, JSON.stringify(next), { mode: 0o600, flag: 'wx' });
    renameSync(tmp, file);
    db = next;
  };
  return {
    async get(k) { return Object.hasOwn(db.entries, k) ? structuredClone(db.entries[k]) : undefined; },
    async put(k, v) { save({ ...db, entries: { ...db.entries, [k]: structuredClone(v) } }); },
    async delete(k) {
      if (!Object.hasOwn(db.entries, k)) return false;
      const entries = { ...db.entries };
      delete entries[k];
      save({ ...db, entries });
      return true;
    },
    async deleteAll() { save({ ...db, entries: {}, alarm: null }); },
    async getAlarm() { return db.alarm; },
    async setAlarm(at) { save({ ...db, alarm: at }); }
  };
}

export async function makeRelay(root, data) {
  // The preview process never needs outbound requests or a push credential.
  globalThis.fetch = async () => { throw new Error('Outbound fetch disabled in the preview relay'); };
  globalThis.WebSocketRequestResponsePair = class {};
  const { Room } = await import(pathToFileURL(join(root, 'worker/src/index.js')).href);
  const rooms = new Map();
  function open(code) {
    const sockets = new Set();
    const room = new Room({
      storage: storageFor(data, code),
      getWebSockets: () => Array.from(sockets),
      // Forward pings to the worker's explicit handler, with no hibernation.
      setWebSocketAutoResponse() {},
      getWebSocketAutoResponseTimestamp() { return null; }
    }, {});
    room.notifySeat = room.onPush = room.onPushOff = async () => {};
    let chain = Promise.resolve();
    const enqueue = action => {
      chain = chain.then(action).catch(e => console.error('Local room event failed:', e.message));
    };
    return ws => {
      let attachment = { seat: null, name: null, last: Date.now() };
      ws.deserializeAttachment = () => structuredClone(attachment);
      ws.serializeAttachment = value => { attachment = structuredClone(value); };
      sockets.add(ws);
      ws.on('message', (bytes, binary) => {
        if (!binary) enqueue(() => room.webSocketMessage(ws, bytes.toString()));
      });
      ws.on('error', () => ws.terminate());
      ws.on('close', () => enqueue(async () => {
        sockets.delete(ws);
        await room.webSocketClose(ws);
        if (!sockets.size) rooms.delete(code);
      }));
    };
  }
  return (ws, code) => {
    try {
      if (!/^[A-Z0-9]{4,64}$/.test(code)) throw new Error('Invalid room code');
      if (!rooms.has(code)) rooms.set(code, open(code));
      rooms.get(code)(ws);
    } catch (error) {
      console.error('Could not load a test room:', error.message);
      ws.close(1011, 'Local room unavailable');
    }
  };
}
