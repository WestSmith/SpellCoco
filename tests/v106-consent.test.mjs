import test from 'node:test';
import assert from 'node:assert/strict';
import { room, socket, state } from './helpers.mjs';

// Call the actual worker handler with hibernation-style socket attachments.
// Storage, seats, words and match results are disposable test data.
const names = ['Ari', 'Bo'];
const hello = (seat, bond) => ({ type:'__a', op:'hello', name:names[seat], dev:'tab' + seat, bond });
const send = (h, ws, msg) => h.r.onMessage(ws, JSON.stringify(msg));
const frames = ws => ws.messages.filter(m=>m.type==='bond');
const last = ws => frames(ws).at(-1);
const packet = (key, op, fields={}) => ({type:'bond', key, op, ...fields});
const want = (h, ws, key, mask) => send(h, ws, packet(key, 'want', {mask}));
const proof = 'ab'.repeat(32);
const rows = [['match901', 87, 89]];
const words = ['TUMBLES','PLAYS'];
const extras = {dev:'discard', stats:{wc:{Ari:{TUMBLES:7}}}, customs:['UNSENT'], room:'PRIVATE'};
function clear(h) { h.sockets.forEach(s=>{s.messages.length=0;}); }
async function connected(caps=[1,1]) {
  const h = room();
  h.db.set('seats', []);
  h.sockets.splice(0,2,socket(null,''),socket(null,''));
  [h.a,h.b] = h.sockets;
  await send(h,h.a,hello(0,caps[0]));
  assert.equal(frames(h.a).length,0);
  await send(h,h.b,hello(1,caps[1]));
  h.key = last(h.a)?.key;
  return h;
}
async function granted(mask=3) {
  const h = await connected();
  await want(h,h.a,h.key,mask);
  await want(h,h.b,h.key,mask);
  clear(h);
  return h;
}

test('cached and mixed clients never exchange broad records or dictionaries, even with plausible names', async () => {
  for (const caps of [[undefined,undefined],[1,undefined],[undefined,1],[true,1],[1,'1'],[1,1]]) {
    const h = await connected(caps);
    const both = caps.every(c=>c===1);
    for (const s of h.sockets) assert.equal(frames(s).length, Number(both));
    const stored = structuredClone([...h.db]);
    clear(h);
    for (const from of h.sockets) for (const m of [
      {type:'stats',stats:extras.stats}, {type:'customs',words}, {type:'addword',w:'UNSENT'},
      {type:'wordok',w:'UNSENT'}, packet(h.key,'results',{rows}), packet(h.key,'words',{words,last:true}),
      packet(h.key,'hello',{proof,classic:0,restore:true})
    ]) await send(h,from,m);
    assert.deepEqual(h.a.messages,[]); assert.deepEqual(h.b.messages,[]);
    assert.deepEqual([...h.db],stored);
  }
});

test('one word requires an exact, one-time response, including on a mixed connection', async () => {
  for (const caps of [[undefined,undefined],[1,undefined],[1,1]]) {
    const h = await connected(caps), {a,b} = h;
    const stored = structuredClone([...h.db]); clear(h);
    for (const type of ['wordok','wordno']) {
      await send(h,a,{type:'wordreq',w:'PLAYS',...extras});
      assert.deepEqual(b.messages.pop(),{type:'wordreq',w:'PLAYS'});
      await send(h,a,{type,w:'PLAYS'});
      await send(h,b,{type,w:'OTHER'});
      await send(h,b,{type,w:'PLAYS',...extras});
      await send(h,b,{type,w:'PLAYS'});
      assert.deepEqual(a.messages.splice(0),[{type,w:'PLAYS'}]);
      assert.deepEqual(b.messages,[]);
    }
    await send(h,b,{type:'wordreq',w:'PLAYS'});
    await send(h,b,hello(1,caps[1])); clear(h);
    await send(h,a,{type:'wordok',w:'PLAYS'});
    assert.deepEqual(b.messages,[]);
    assert.deepEqual([...h.db],stored);
  }
});

test('gameplay side packets carry only the supported fields and effect shapes', async () => {
  const h = await connected(), {a,b} = h;
  clear(h);
  const effect = { type:'fx', toast:'POINT → +9 pts', event:'score:testmatch:123', sfx:'longWord',
    celebrate:'Long word!', bubble:'A fine play.', bubbleDelay:2000, coco:true, overlay:{t:'Round 4',s:'1 remaining'} };
  await send(h,a,{...effect,...extras,overlay:{...effect.overlay,...extras}});
  assert.deepEqual(b.messages.pop(),effect);
  for (const m of [{type:'side',host:'Ari'}, {type:'side',guest:'Bo'}, {type:'undook'}, {type:'undono'},
    {type:'undoreq',from:'A',to:'B'}, {type:'livesel',ids:[1,7],r:2,t:1}]) {
    await send(h,a,{...m,...extras});
    assert.deepEqual(b.messages.pop(),m);
  }
  for (const m of [{type:'fx',toast:extras,bubble:words,overlay:{t:rows},...extras},
    {type:'fx',sfx:'unknown',event:'x'}, {type:'wordreq',w:words}, {type:'side',guest:rows}]) await send(h,a,m);
  assert.deepEqual(b.messages,[]);
});

test('history and dictionary grants are separate, bilateral and private to two capable sockets', async () => {
  const h = await connected(), {a,b,key} = h;
  assert.match(key,/^[0-9a-f]{24}$/);
  const check = (mine,peer) => {
    assert.deepEqual(last(a),packet(key,'status',{mine,peer}));
    assert.deepEqual(last(b),packet(key,'status',{mine:peer,peer:mine}));
  };
  check(0,0);
  const stored = structuredClone([...h.db]);
  await want(h,a,key,1); check(1,0);
  await want(h,b,key,2); check(1,2);
  const history = packet(key,'hello',{proof,restore:false,classic:1});
  const scores = packet(key,'results',{rows});
  const dictionary = packet(key,'words',{words,last:true});
  clear(h);
  for (const m of [history,scores,dictionary]) for (const s of [a,b]) await send(h,s,m);
  assert.deepEqual(a.messages,[]); assert.deepEqual(b.messages,[]);
  await want(h,b,key,3); check(1,3); clear(h);
  for (const m of [history,scores,dictionary]) await send(h,a,{...m,...extras});
  assert.deepEqual(b.messages,[history,scores]);
  await want(h,a,key,3); check(3,3); clear(h);
  await send(h,b,{...dictionary,...extras});
  assert.deepEqual(a.messages,[dictionary]);
  assert.deepEqual([...h.db],stored);
  for (const s of [a,b]) assert.doesNotMatch(JSON.stringify(h.r.info(s)),/TUMBLES|match901|discard|abababab/);
  // Losing the in-memory Room instance retains socket-bound state only.
  h.r = new h.r.constructor(h.r.state,{});
  await send(h,a,scores);
  assert.deepEqual(b.messages,[scores]);
});

test('withdrawing even one permission rotates both keys and invalidates queued packets', async () => {
  const h = await granted(), {a,b,key} = h;
  await want(h,a,key,2);
  const fresh = last(a).key;
  assert.notEqual(fresh,key);
  assert.deepEqual(last(a),packet(fresh,'status',{mine:2,peer:3}));
  assert.deepEqual(last(b),packet(fresh,'status',{mine:3,peer:2}));
  clear(h);
  for (const s of [a,b]) {
    await want(h,s,key,3);
    await send(h,s,packet(key,'words',{words,last:true}));
    await send(h,s,packet(fresh,'results',{rows}));
  }
  assert.deepEqual(a.messages,[]); assert.deepEqual(b.messages,[]);
  const allowed = packet(fresh,'words',{words,last:false});
  await send(h,a,allowed); assert.deepEqual(b.messages,[allowed]);
  await want(h,b,fresh,0);
  assert.notEqual(last(b).key,fresh); assert.equal(last(a).peer,0);
});

test('invalid flags, proofs, words, scores, IDs, batches and invented server frames are dropped', async () => {
  const h = await granted(), {a,b,key} = h;
  for (const mask of [-1,1.5,4,true,'1',null]) await want(h,a,key,mask);
  for (const data of [{proof:'A'.repeat(64)},{proof:'ab'}, {restore:1}, {classic:-1}, {classic:3}, {classic:true}])
    await send(h,a,packet(key,'hello',{proof,restore:true,classic:0,...data}));
  for (const bad of [null,{},Array(65).fill(rows[0]),[['ABC',1,2]],[[null,1,2]], [['A'.repeat(25),1,2]],
    [['TEST',1,'2']],[['TEST',-1,1]],[['TEST',1,1000000]],[['TEST',1,2.5]],[['TEST',1,2,extras]]])
    await send(h,a,packet(key,'results',{rows:bad}));
  for (const bad of [null, 'TUMBLE', ['A'], ['lower'], ['A'.repeat(16)], ['TEST',extras], Array(129).fill('AB')])
    await send(h,a,packet(key,'words',{words:bad,last:true}));
  await send(h,a,packet(key,'words',{words,last:1}));
  for (const op of ['closed','status','unknown']) await send(h,a,packet(key,op,{mine:3,peer:3}));
  assert.deepEqual(a.messages,[]); assert.deepEqual(b.messages,[]);
  for (const m of [
    packet(key,'hello',{proof,restore:true,classic:2}),
    packet(key,'results',{rows:Array(64).fill(['A'.repeat(24),0,999999])}),
    packet(key,'words',{words:Array(128).fill('Z'.repeat(15)),last:false}),
    packet(key,'words',{words:[],last:true})
  ]) {
    await send(h,a,m);
    assert.deepEqual(b.messages.pop(),m);
  }
});

test('peeks and refused visitors receive no private packets and cannot reset a seated pair', async () => {
  const h = await granted(), {a,b,key} = h;
  const watcher = socket(null,''), visitor = socket(null,'');
  h.sockets.push(watcher,visitor);
  await send(h,watcher,{type:'__a',op:'peek',status:true});
  assert.equal(watcher.messages.at(-1).op,'roster');
  await send(h,visitor,{type:'__a',op:'hello',name:'Visitor',bond:1});
  assert.equal(visitor.messages.at(-1).full,true);
  await send(h,visitor,{...hello(1,1),dev:'other'});
  assert.equal(visitor.messages.at(-1).busy,true);
  clear(h);
  const scores = packet(key,'results',{rows});
  for (const s of [watcher,visitor]) {await want(h,s,key,3); await send(h,s,scores);}
  await send(h,a,scores);
  assert.deepEqual(b.messages,[scores]);
  for (const s of [watcher,visitor,a]) assert.deepEqual(s.messages,[]);
});

test('re-hello, capability loss and replacement close prior grants, even on the same name and device', async () => {
  const h = await granted(), {a,b,key} = h;
  await send(h,a,hello(0,1));
  assert.deepEqual(frames(b)[0],{type:'bond',op:'closed'});
  const fresh = last(b).key;
  assert.notEqual(fresh,key); assert.equal(last(b).mine,0); assert.equal(last(a).peer,0);
  await want(h,a,fresh,3); await want(h,b,fresh,3);
  const next = socket(null,''); h.sockets.push(next); clear(h);
  await send(h,next,hello(0,1));
  assert.equal(a.readyState,3);
  assert.deepEqual(frames(b)[0],{type:'bond',op:'closed'});
  const replacement = last(next).key;
  assert.notEqual(replacement,fresh);
  await want(h,next,replacement,3); await want(h,b,replacement,3); clear(h);
  await h.r.webSocketClose(a); // delayed close for the retired tab
  await send(h,a,packet(fresh,'results',{rows}));
  await send(h,b,packet(fresh,'results',{rows}));
  assert.deepEqual(b.messages,[]); assert.deepEqual(next.messages,[]);
  const allowed = packet(replacement,'results',{rows});
  await send(h,b,allowed);
  assert.deepEqual(next.messages,[allowed]);
  clear(h); await send(h,next,hello(0));
  assert.deepEqual(frames(b),[{type:'bond',op:'closed'}]);
  assert.deepEqual(frames(next),[]);
});

test('departure, inactive peers and ambiguous live seats fail closed', async () => {
  for (const cause of ['departure','stale','duplicate']) {
    const h = await granted(), {a,b,key} = h;
    if (cause==='departure') {
      h.sockets.pop(); // the local adapter removes a closed socket before calling drop
      await h.r.webSocketClose(b);
    }
    if (cause==='stale') b.serializeAttachment({...h.r.info(b),last:Date.now()-60000});
    if (cause==='duplicate') h.sockets.push(socket(1,'Extra'));
    await send(h,a,packet(key,'words',{words,last:true}));
    assert.deepEqual(frames(a),[{type:'bond',op:'closed'}]);
    assert.deepEqual(frames(b).filter(m=>m.op==='words'),[]);
    if (cause==='duplicate') assert.deepEqual(h.sockets.at(-1).messages,[]);
  }
});

test('a delayed move completion cannot write withdrawn permission back into a socket attachment', async () => {
  const h = await granted(), {a,b,key} = h;
  const moving = h.r.onMove(a,{q:10,state:state(1)});
  await want(h,a,key,0);
  const fresh = last(a).key;
  await moving;
  assert.equal(h.r.info(a).bond.key,fresh);
  assert.equal(h.r.info(a).bond.mask,0);
  assert.equal(h.r.info(a).move.q,10);
  clear(h);
  await send(h,a,packet(key,'results',{rows}));
  await send(h,b,packet(fresh,'words',{words,last:true}));
  assert.deepEqual(a.messages,[]); assert.deepEqual(b.messages,[]);
});

test('a delayed hello cannot opt a socket back in after a newer hello declined support', async () => {
  const h = await granted(), {a,b} = h;
  const get = h.r.state.storage.get;
  let release, blocked;
  const pause = new Promise(resolve=>{release=resolve;});
  const waiting = new Promise(resolve=>{blocked=resolve;});
  h.r.state.storage.get = async k => {
    if (k==='game') {
      h.r.state.storage.get=get;
      blocked();
      await pause;
    }
    return get(k);
  };
  const earlier = send(h,a,hello(0,1));
  await waiting;
  await send(h,a,hello(0)); clear(h);
  release(); await earlier;
  assert.deepEqual(frames(a),[]); assert.deepEqual(frames(b),[]);
});

test('a natural late close cannot revoke a replacement pair and auto-response pings count as activity', async () => {
  const h = await granted(), {a,b} = h;
  b.readyState=3;
  const next = socket(null,''); h.sockets.splice(1,1,next);
  await send(h,next,hello(1,1));
  const fresh = last(next).key;
  await want(h,a,fresh,3); await want(h,next,fresh,3); clear(h);
  await h.r.webSocketClose(b);
  next.serializeAttachment({...h.r.info(next),last:Date.now()-60000});
  h.r.state.getWebSocketAutoResponseTimestamp = s => s===next ? new Date() : null;
  const m = packet(fresh,'results',{rows});
  await send(h,a,m);
  assert.deepEqual(next.messages,[m]); assert.deepEqual(a.messages,[]);
});
