import test from 'node:test';
import assert from 'node:assert/strict';
import {client, plain, room, state} from './helpers.mjs';

const saveKey = 'spellcoco.save', guardKey = 'spellcoco.undo.v1';
const names = ['Ari', 'Bea'];
const online = 'NET.async=true;NET.mode=UI_MODE="host";NET.code=NET.gameCode="TEST";NET.seat=NET.myIndex=0;NET.myName="Ari";NET.rev=0;NET.caps={livesel:true};NET.ws={readyState:1,send:s=>sent.push(JSON.parse(s))};';
const swap = (c, letter='Z') => c.run(`game.swapTargetId=0;game.performSwap("${letter}")`);
const undo = c => c.run('game.applyUndoSwap()');
const visible = c => !c.els.get('btn-undo-swap').classList.contains('hidden');
const move = c => c.sent.filter(m=>m.op==='move').at(-1);
function board(treats=3) {
  const st = {...state(0,2), id:'undoTest01'};
  st.players.forEach((p,i)=>p.name=names[i]);
  st.players[0].gems = treats;
  [...'IAP'].forEach((ch,i)=>st.tiles[i].char=ch);
  st.tiles[0].gem=true; st.tiles[0].mult='TL'; st.tiles[23].mult='2W';
  return st;
}
function load(source, setup='') {
  const c=client();
  for(const [k,v] of source.saved)c.saved.set(k,v);
  c.run(setup || 'resumeSavedGame()');
  return c;
}
function check(c, letter, gems, canUndo) {
  assert.deepEqual(plain(c.run('[game.tiles[0].char,game.players[0].gems,!!game.lastSwap]')),[letter,gems,canUndo]);
  assert.equal(visible(c),canUndo);
}
function send(c,m){c.ctx.message=plain(m);c.run('asyncOnMessage(message)')}
function relay(st){
  const h=room(st);
  h.db.set('seats',names.map((name,i)=>({name,dev:['a','b'][i]})));
  return h;
}
async function welcome(c,h){
  await h.r.onHello(h.sockets[0],{name:names[0],dev:'a'});
  const msg=h.sockets[0].messages.at(-1);
  send(c,msg);
  return msg;
}
async function push(c,h,op=move(c)){
  await h.r.onMessage(h.sockets[0],JSON.stringify(op));
  const reply=h.sockets[0].messages.at(-1);
  if(c)send(c,reply);
  return reply;
}

test('v103: I → Z, two reloads, one full refund, a third reload and a faithful replay',()=>{
  const a=client();a.load(board());swap(a);check(a,'Z',0,true);
  const b=load(a);check(b,'Z',0,true);
  const c=load(b);check(c,'Z',0,true);
  c.run('game.handleTileClick(0);game.handleTileClick(1);game.requestUndoSwap()');
  check(c,'I',3,false);assert.equal(undo(c),false);
  assert.deepEqual(plain(c.run('[game.tiles[0].baseValue===LETTERS.I.val,game.tiles[0].hasGem,game.tiles[0].multiplier,game.selection]')),[true,true,'TL',[]]);
  const d=load(c);check(d,'I',3,false);assert.equal(undo(d),false);
  assert.deepEqual(plain(d.run('game.turnLog.steps.map(s=>s.k)')),['swap','undo']);
  assert.equal(d.run('game.turnLog.start===boardCode(game.tiles)'),true);
  assert.equal(d.run('game.currentPlayer.abilityLog[2].swaps+game.currentPlayer.abilityLog[2].gemsSpent'),0);
  assert.equal(d.saved.has(guardKey),false);
  assert.equal('undoV1' in JSON.parse(d.saved.get(saveKey)).state,false);
});

test('v103: custom price, second swap, Hint, added time and clock ticks each keep their own cost',()=>{
  const a=client(),st=board(10);st.cocoTimerActive=true;st.timeLeft=14;
  a.load(st,'CONFIG.costs.swap=2;CONFIG.costs.hint=3;buildTrie(["ZAP"]);');
  swap(a,'Q');swap(a);a.run('game.doHint();game.useAbility("time")');a.fire(a.run('game.timerInterval'));
  const b=load(a);check(b,'Z',2,true);assert.equal(b.run('game.timeLeft'),28);
  b.run('CONFIG.costs.swap=5');
  assert.equal(undo(b),true);check(b,'Q',4,false);
  assert.deepEqual(plain(b.run('game.currentPlayer.abilityLog[2]')),{swaps:1,hints:1,times:1,gemsSpent:6,shuffles:0,cocos:0,zoomies:0});
  const c=load(b);check(c,'Q',4,false);assert.equal(undo(c),false);
});

test('v103: reclaimed replay slots and a same-letter swap still have an exact inverse',()=>{
  const a=client();a.load(board(9));
  a.run('for(let i=0;i<39;i++)game.logStep({k:"hint"})');
  swap(a,'Q');swap(a,'Q');
  const b=load(a);check(b,'Q',3,true);assert.equal(undo(b),true);check(b,'Q',6,false);
  assert.equal(b.run('game.turnLog.steps.length'),39);
});

test('v103: a new local swap on an id-less legacy board acquires an identity without advancing gameplay RNG',()=>{
  const st=board();delete st.id;
  const a=client();a.load(st);assert.equal(a.run('game.id'),null);
  a.run('Math.random=()=>{throw Error("game RNG touched")};');swap(a);
  const b=load(a);check(b,'Z',0,true);assert.equal(b.run('game.id'),a.run('game.id'));
  assert.equal(undo(b),true);check(b,'I',3,false);
});

test('v103: solo keeps the human correction and never offers a swap from the AI replay',()=>{
  const st=board();st.players[1].isCoco=true;st.players[1].mood='cozy';
  const a=client();a.load(st,'CONFIG.solo={active:true,mood:"cozy"};');swap(a);
  const b=load(a);check(b,'Z',0,true);assert.equal(undo(b),true);
  const stale=JSON.parse(a.saved.get(saveKey));stale.state.players[0].isCoco=true;
  a.saved.set(saveKey,JSON.stringify(stale));
  const c=load(a);check(c,'Z',0,false);assert.equal(undo(c),false);
});

test('v103: stale local copies, a second tab and an old save without proof cannot refund',()=>{
  const a=client();a.load(board());swap(a);
  const saved=a.saved.get(saveKey),other=load(a);
  assert.equal(undo(a),true);
  other.ctx.localStorage=a.ctx.localStorage; // other tab sees consumption before activation
  assert.equal(undo(other),false);
  other.run('saveGameState()');
  check(load(a),'I',3,false);
  a.saved.set(saveKey,saved);check(load(a),'Z',0,false);
  const old=JSON.parse(saved);delete old.state.undoV1;
  a.saved.set(saveKey,JSON.stringify(old));check(load(a),'Z',0,false);
  const newest=client();newest.load(board(8));swap(newest);const earlier=newest.saved.get(saveKey);
  swap(newest,'Q');newest.saved.set(saveKey,earlier);check(load(newest),'Z',5,false);
});

test('v103: corrupted or mismatched refund data leaves the board readable without granting Undo',()=>{
  const original=client();original.load(board());swap(original);
  const before=original.saved.get(saveKey);
  const changes={
    match:s=>s.id='otherMatch', missingId:s=>delete s.id, round:s=>s.round++, turn:s=>s.turnIndex=1,
    opener:s=>s.startIndex=1, end:s=>s.over=true, attack:s=>s.cocoPendingFor=0,
    player:s=>s.players[0].name='Another', score:s=>s.players[0].score++,
    balance:s=>s.players[0].gems++, debit:s=>s.players[0].abilityLog[2].gemsSpent--,
    count:s=>s.players[0].abilityLog[2].swaps++, cost:s=>s.undoV1.cost++, negative:s=>s.undoV1.cost=-3,
    balancedWrongPrice:s=>Object.assign(s.undoV1,{cost:2,gems:2,spent:1}),
    token:s=>s.undoV1.token='stale', from:s=>s.undoV1.from='W', destination:s=>s.undoV1.to='B',
    tile:s=>s.undoV1.tileId=22, letter:s=>s.tiles[24].char='B', swapped:s=>s.tiles[0].char='K',
    multiplier:s=>s.tiles[23].mult='DL', treat:s=>s.tiles[23].gem=true, malformed:s=>s.tiles[8].char=null,
    before:s=>s.undoV1.before='X'+s.undoV1.before.slice(1), replay:s=>s.tl.steps[0].from='Q',
    missingLog:s=>delete s.tl, injected:s=>s.tl.steps.push({k:'not-an-action'}),
    expired:s=>s.tl.steps.push({k:'timeout'}), shuffled:s=>s.tl.steps.push({k:'shuffle',b:s.tl.steps[0].b}),
  };
  for(const [why,change] of Object.entries(changes)){
    const saved=JSON.parse(before);change(saved.state);original.saved.set(saveKey,JSON.stringify(saved));
    const c=load(original);
    assert.equal(c.run('!!game'),true,why);assert.equal(c.run('game.lastSwap'),null,why);
    assert.equal(visible(c),false,why);assert.equal(undo(c),false,why);
  }
});

for(const action of ['shuffle','zoomies','submit','turn','timeout']){
  test('v103: '+action+' expires the correction before the next recovery',()=>{
    const st=board(10);if(action==='timeout'){st.cocoTimerActive=true;st.timeLeft=1}
    const a=client();a.load(st,'buildTrie(["ZAP"]);');swap(a);
    if(action==='shuffle')a.run('confirmShuffle()');
    if(action==='zoomies')a.run('confirmZoomies()');
    if(action==='turn')a.run('game.endTurn()');
    if(action==='submit')a.run('game.handleTileClick(0);game.handleTileClick(1);game.handleTileClick(2);game.submitWord()');
    if(action==='timeout'){
      a.fire(a.run('game.timerInterval'));assert.equal(undo(a),false);assert.equal(undo(load(a)),false);a.fireDelay(800);
    }
    const b=load(a);
    assert.equal(b.run('game.lastSwap'),null);assert.equal(visible(b),false);assert.equal(undo(b),false);
    assert.equal(b.run('game.players[0].abilityLog[2].swaps'),1);
  });
}

test('v103: refunded amount and every board cell are checked again at activation',()=>{
  const a=client();a.load(board());swap(a);
  for(const change of ['game.tiles[24].hasGem=true','game.tiles[23].multiplier=null','game.currentPlayer.gems=2','game.lastSwap.cost=99']){
    const b=load(a);b.run(change);const before=b.run('game.currentPlayer.gems');
    assert.equal(undo(b),false);check(b,'Z',before,false);
  }
});

test('v103: unavailable storage preserves immediate in-memory Undo, without advancing the random draw',()=>{
  const c=client();c.load(board());
  c.run('console={...console,warn:()=>{}};localStorage.setItem=localStorage.getItem=localStorage.removeItem=()=>{throw Error("storage")};Math.random=()=>{throw Error("game RNG touched")};');
  swap(c);assert.equal(undo(c),true);check(c,'I',3,false);
});

for(const phase of ['unaccepted','lost ack','accepted']){
  test('v103: reconnect after '+phase+' restores only the active seat and commits one refund',async()=>{
    const st=board(),a=client(),h=relay(st);a.load(st,online);swap(a);
    if(phase!=='unaccepted')await push(phase==='accepted'?a:null,h,move(a));
    const b=load(a,online),paid=await welcome(b,h);check(b,'Z',0,true);
    if(phase!=='accepted')await push(b,h);
    check(b,'Z',0,true);
    const observer=client();observer.load(h.db.get('game'),online+'NET.seat=NET.myIndex=1;');
    check(observer,'Z',0,false);assert.equal(undo(observer),false);
    assert.equal(undo(b),true);const refund=move(b);assert.equal((await push(b,h,refund)).op,'moveok');
    assert.equal((await push(b,h,refund)).reason,'stale');
    send(b,paid);check(b,'I',3,false);
    const c=load(b,online);await welcome(c,h);check(c,'I',3,false);assert.equal(undo(c),false);
    assert.equal(h.db.get('game').players[0].gems,3);
    assert.deepEqual(h.db.get('game').tl.steps.map(s=>s.k),['swap','undo']);
  });
}

test('v103: a stale pending snapshot from another stream offers no refund during reconciliation',async()=>{
  const a=client(),st=board(8),h=relay(st);a.load(st,online);swap(a);
  const other=client();other.load(st,online);other.run('confirmShuffle()');await push(other,h);
  const b=load(a,online);await welcome(b,h);
  assert.equal(visible(b),false);assert.equal(undo(b),false);
  assert.equal((await push(b,h)).reason,'stale');
  assert.equal(b.run('game.currentPlayer.gems'),7);assert.equal(undo(b),false);
});

test('v103: stale pending data cannot overwrite an already refunded move on the same stream',async()=>{
  const a=client(),st=board(),h=relay(st);a.load(st,online);swap(a);
  const b=load(a,online);await push(a,h);assert.equal(undo(a),true);await push(a,h);
  await welcome(b,h);check(b,'I',3,false);
  assert.equal((await push(b,h)).reason,'stale');check(b,'I',3,false);
  assert.equal(undo(b),false);assert.equal(h.db.get('game').players[0].gems,3);
});

test('v103: the same paid online state can refresh in place, but a new attack closes it',async()=>{
  const a=client(),st=board(),h=relay(st);a.load(st,online);swap(a);await push(a,h);
  send(a,{op:'state',state:h.db.get('game'),rev:1});check(a,'Z',0,true);
  await h.r.onMessage(h.sockets[1],JSON.stringify({type:'__a',op:'coco'}));
  send(a,h.sockets[0].messages.at(-1));check(a,'Z',0,false);
  const b=load(a,online);await welcome(b,h);check(b,'Z',0,false);assert.equal(undo(b),false);
});
