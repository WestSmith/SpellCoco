// Disposable profiles, actual service workers and independent copies of one test room.
// From the checkout: node tools/browser/rollback.cjs --baseline ../v102 --previous ../v105
//   --current . --work ../rehearsals   (requires Playwright Chromium and tools/preview's ws)
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { parseArgs } = require('node:util');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { tmpdir } = require('node:os');

const string = { type: 'string' };
const { values: args } = parseArgs({ options: { baseline: string, previous: string, current: string, work: string } });
if (!args.baseline || !args.previous) throw new Error('Supply --baseline and --previous checkout paths.');
const checkout = path.resolve(__dirname, '../..');
const output = path.resolve(args.work || tmpdir());
fs.mkdirSync(output, { recursive: true });
const run = fs.mkdtempSync(path.join(output, 'spellcoco-rollback-'));
const write = (file, data) => fs.writeFileSync(path.join(run, file), JSON.stringify(data, null, 2) + '\n', { mode: 0o600 });
const digest = data => createHash('sha256').update(JSON.stringify(data)).digest('hex');
const key = 'spellcoco.save', roomCode = 'ROLLBACKTEST44';
const encryptedCopy = path.join(run,'synthetic.spellcoco'), testPassword = 'disposable games only';
const report = { steps: [], requests: 0, sockets: 0, unexpected: [], errors: [] };
const enginesSeen = new Map();
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const reply = [5, 6, 7, 12, 13, 18, 17];
const comparison = [...reply.slice(0,-1), 19];
let origin, currentBuild, previousBuild, baselineBuild;
function record(stage, values) {
  report.steps.push({ stage, ...values });
  write('results.json', report);
  console.log(stage, JSON.stringify(values));
}

// Freeze the inputs so editing files elsewhere cannot change a run in progress.
function snapshot(label, source) {
  const root = path.join(run, label);
  fs.mkdirSync(root);
  for (const f of fs.readdirSync(source)) {
    if (f === 'index.html' || f === 'backup.html' || f === 'coco-purr.wav' ||
        /\.(css|js|json|png|svg|txt)$/.test(f) || f === 'fonts')
      fs.cpSync(path.join(source, f), path.join(root, f), { recursive: true });
  }
  fs.cpSync(path.join(source, 'worker/src'), path.join(root, 'worker/src'), { recursive: true });
  const read = f => fs.readFileSync(path.join(root, f), 'utf8');
  const version = read('index.html').match(/APP_VERSION\s*=\s*['"](v[\d.]+)['"]/)[1];
  const cache = read('sw.js').match(/const CACHE\s*=\s*['"]([^'"]+)['"]/)[1];
  const hash = createHash('sha256');
  for (const f of fs.readdirSync(root,{recursive:true}).sort()) {
    const source = path.join(root,f);
    if (fs.statSync(source).isFile()) hash.update(f+'\0').update(fs.readFileSync(source));
  }
  const sha256 = hash.digest('hex');
  record(label, {version, cache, sha256});
  return { root, version, cache, number: Number(version.slice(1)) };
}

async function serve(client, relay, rooms, action) {
  const child = spawn(process.execPath, [path.join(checkout, 'tools/preview.mjs'),
    '--root', client.root, '--relay-root', relay.root, '--data', rooms,
    '--port', origin ? new URL(origin).port : '0'], { cwd: checkout });
  const stopped = once(child, 'exit');
  let log = '';
  child.stderr.on('data', chunk => { log += chunk; });
  try {
    const url = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Loopback startup timed out. ' + log)), 10000);
      child.once('exit', () => { clearTimeout(timer); reject(new Error(log)); });
      child.stdout.on('data', chunk => {
        log += chunk;
        const url = log.match(/Game: (http:\/\/127\.0\.0\.1:\d+\/)/)?.[1];
        if (url) { clearTimeout(timer); resolve(url); }
      });
    });
    origin ||= url;
    assert.equal(url, origin);
    await action();
  } finally {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
    await stopped;
  }
}

const browserOptions = { viewport: {width: 1280, height: 820}, reducedMotion: 'reduce', serviceWorkers: 'allow' };
async function observe(context, storage = {}, wire) {
  context.setDefaultTimeout(12000);
  context.on('request', req => {
    report.requests++;
    if (!req.url().startsWith(origin) && !/^(blob|data):/.test(req.url())) report.unexpected.push(req.url());
  });
  const watch = p => {
    p.on('pageerror', e => report.errors.push(e.message));
    p.on('websocket', ws => {
      report.sockets++;
      if (!ws.url().startsWith(origin.replace('http:', 'ws:'))) report.unexpected.push(ws.url());
      for (const side of ['sent', 'received']) ws.on('frame' + side, e => {
        const m = JSON.parse(e.payload);
        if (m.op === 'push' || m.op === 'pushoff') report.unexpected.push(m.op);
        if (wire && ['stats','customs'].includes(m.type)) wire[side]++;
      });
    });
  };
  context.pages().forEach(watch);
  context.on('page', watch);
  if (Object.keys(storage).length) await context.addInitScript(({origin, storage}) => {
    // A recovery never overwrites existing storage, even in this disposable test.
    if (location.origin + '/' !== origin || localStorage.length) return;
    for (const [k,v] of Object.entries(storage)) localStorage.setItem(k, v);
  }, {origin, storage});
}

async function shell(profile, build, stage, action, { offline = false, restore } = {}) {
  // Each stage gets a fresh browser process. Cold checks also run with the server stopped.
  const ctx = await chromium.launchPersistentContext(profile, { ...browserOptions, offline, headless: true });
  try {
    const encrypted = restore && build.number>=106;
    await observe(ctx, encrypted ? {} : restore);
    const p = ctx.pages()[0] || await ctx.newPage();
    if (encrypted) {
      await p.goto(origin+'backup.html');
      assert.deepEqual(await readStorage(p),{});
      await p.setInputFiles('#backup-file',encryptedCopy);
      await p.fill('#restore-password',testPassword);
      await p.click('#inspect-backup');
      await p.waitForSelector('#restore-preview');
      assert.deepEqual(await readStorage(p),{},'Checking a file must not change storage');
      await p.click('#restore-confirm');
      await p.waitForSelector('#restore-done');
      assert.deepEqual(await readStorage(p),restore,'Restore must preserve every original value byte for byte');
    }
    const response = await p.goto(origin);
    if (offline) assert(response.fromServiceWorker(), 'Cold navigation must come from the service worker');
    await p.waitForFunction(() => dictFileLoaded && trieBuilt);
    assert.equal(await p.evaluate(() => APP_VERSION), build.version);
    if (!offline) await p.evaluate(async () => { const r = await navigator.serviceWorker.ready; await r.update(); });
    const cache = await p.evaluate(async ({cache,version}) => {
      const limit=Date.now()+12000;
      do {
        const reg = await navigator.serviceWorker.getRegistration();
        const keys = (await caches.keys()).filter(k => k.startsWith('spellcoco-'));
        if (reg?.active?.state === 'activated' && !reg.installing && !reg.waiting &&
            navigator.serviceWorker.controller && keys.length === 1 && keys[0] === cache) {
          const c = await caches.open(cache);
          const doc = await c.match('./'), dict = await c.match('dictionary.txt');
          if (doc && dict && (await doc.text()).includes("APP_VERSION='" + version + "'")
              && await c.match('engine.js?v=' + version)) {
            return { cache, engines: (await c.keys()).filter(r=>r.url.includes('/engine.js?')).map(r=>new URL(r.url).searchParams.get('v')).sort(),
              dictionaryBytes:(await dict.arrayBuffer()).byteLength };
          }
        }
        await new Promise(resolve => setTimeout(resolve,75));
      } while (Date.now() < limit);
      throw new Error('Cache did not settle on '+cache+' in '+JSON.stringify(await caches.keys()));
    }, { cache:build.cache, version:build.version });
    assert(cache.dictionaryBytes > 1000000);
    const retained = new Set(enginesSeen.get(profile) || []);
    retained.add(build.version);
    for (const version of retained) assert(cache.engines.includes(version),'Missing cached engine '+version);
    enginesSeen.set(profile,retained);
    const favourite = await p.evaluate(()=>!!localStorage.getItem('spellcoco.favourites.v1'));
    if (favourite && build.number>=105) await revisit(p);
    const album = await p.evaluate(()=>!!localStorage.getItem('spellcoco.history.v1'));
    if (album && build.number>=106) await revisitAlbum(p);
    const result = await action(p);
    record(stage, { client:build.version, offline, ...cache, ...result,
      ...(encrypted?{recoveredKeys:Object.keys(restore).length,recovery:'encrypted file, checked before confirmation'}:{}),
      ...(album?{album:build.number>=106?'replayed from History':'preserved without viewer'}:{}),
      ...(favourite?{favourite:build.number>=105?'replayed with comparison':'preserved without viewer'}:{}) });
    return result;
  } finally { await ctx.close(); }
}

const readStorage = p => p.evaluate(() => Object.fromEntries(Object.keys(localStorage)
  .filter(k => k.startsWith('spellcoco.')).map(k => [k, localStorage.getItem(k)])));
const state = p => p.evaluate(() => ({
  id:game.id, round:game.round, turn:game.turnIndex, first:game.startIndex, board:boardCode(game.tiles),
  names:game.players.map(x=>x.name),
  scores:game.players.map(x=>x.score), treats:game.players.map(x=>x.gems),
  turns:game.turns.map(t=>t.steps.filter(s=>s.k==='word').map(s=>[s.word,s.score,s.gems,s.ids])),
  settings:[CONFIG.rounds,CONFIG.longWordMode,CONFIG.startGems,CONFIG.costs.hint],
  undo:!!game.lastSwap
}));
function summary(s) {
  return { round:s.round, scores:s.scores, treats:s.treats, undo:s.undo, replays:s.turns.length, board:digest(s.board).slice(0,12) };
}
async function resume(p) {
  await p.click('#resume-banner .btn-submit');
  await p.waitForFunction(() => game?.tiles.length === 25 && !game.over);
  assert(await p.evaluate(() => isValidWord('XYPURRX') && !soundEnabled));
  await p.click('#btn-replay');
  assert(await p.locator('#modal-replay').isVisible());
  assert.equal(await p.locator('#replay-grid .tile').count(),25);
  // Actually step to the submitted word, even on clients that skip subframes.
  const replayed = await p.evaluate(() => {
    const word=game.lastTurn.steps.find(step=>step.k==='word');
    while (REPLAY.i<REPLAY.frames.length-1 && !REPLAY.frames[REPLAY.i].cap.includes(word.word+' for ')) replayStep(1);
    return { caption:document.getElementById('replay-caption').textContent,
      expected:word.word+' for '+word.score+' point',
      path:REPLAY.frames[REPLAY.i].sel, ids:word.ids, end:REPLAY.frames.at(-1).b===game.lastTurn.end };
  });
  assert(replayed.caption.includes(replayed.expected));
  assert.deepEqual(replayed.path,replayed.ids);
  assert(replayed.end);
  await p.click('#modal-replay .replay-close');
  return state(p);
}
async function spell(p, ids, expected) {
  for (const id of ids) await p.locator('#grid .tile').nth(id).click();
  const score = await p.evaluate(() => {
    const r = game.calculateCurrentScore();
    return [r.word, r.score, r.gemCount, r.isValid];
  });
  assert.deepEqual(score, [...expected, true]);
}
async function swap(p) {
  await p.click('#btn-swap');
  await p.locator('#grid .tile').first().click();
  await pause(400); // the original Swap picker ignores the gesture that opened it
  await p.locator('#swap-options .swap-tile').filter({hasText:'B'}).first().click();
  await p.waitForFunction(() => game.tiles[0].char === 'B' && game.lastSwap && !NET.pendingMove);
}
async function scoreReply(p) {
  await spell(p, comparison, ['QUIZZED',89,1]);
  await p.click('#btn-clear');
  await spell(p, reply, ['QUIZZER',87,2]);
  // Use the same draw for every call during this submission. A change to
  // speech timing should not invalidate comparison of the resulting boards.
  await p.evaluate(()=>{
    const submit=game.submitWord;
    game.submitWord=function(...args){
      const old=Math.random;
      try { Math.random=()=>.615;return submit.apply(this,args); }
      finally { Math.random=old;this.submitWord=submit; }
    };
  });
  await p.click('#btn-submit');
  await p.waitForFunction(() => game.round === 5 && !NET.pendingMove);
  const s = await state(p);
  assert.deepEqual(s.scores,[10,87]);
  assert.deepEqual(s.treats,[6,4]);
  assert.equal(s.undo,false);
  assert.deepEqual(s.turns,[ [['PAW',10,1,[13,19,24]]], [['QUIZZER',87,2,reply]] ]);
  return s;
}

// Finish a different copy of the baseline match. Carry over a real favourite
// and, from v106, the separate pair's album. The active game stays mid-turn.
async function finishedStory(source) {
  const browser = await chromium.launch({headless:true});
  try {
    const ctx = await browser.newContext(browserOptions);
    await observe(ctx,source);
    const p=await ctx.newPage();
    await p.goto(origin);
    await p.waitForFunction(()=>dictFileLoaded);
    await resume(p);
    if (currentBuild.number>=106) {
      assert(await p.evaluate(()=>{
        game.id='ALBUMTEST01';
        const pair=Records.newPair('local',game.players.map(x=>x.name));
        return Records.create(pair) && Records.bind(game,pair,0);
      }));
    }
    await spell(p,reply,['QUIZZER',87,2]);
    await p.click('#btn-submit');
    // Neither word uses a tile that changed in the previous turn.
    for (const ids of [[0,1],[22,23]]) {
      for (const i of ids) await p.locator('#grid .tile').nth(i).click();
      await p.click('#btn-submit');
    }
    await p.click('#pick-offer');
    await p.click('#pick-save');
    const data=await p.evaluate(()=>Stories.saved()[0]);
    assert.deepEqual([data.first.word,data.reply.word,data.reply.score,data.reply.best.score],['PAW','QUIZZER',87,89]);
    const archive = {};
    if (currentBuild.number>=106) {
      const stored = await readStorage(p);
      for (const k of ['spellcoco.history.v1','spellcoco.bindings.v1']) archive[k]=stored[k];
      const entry = JSON.parse(archive['spellcoco.history.v1']).pairs[0].rows[0];
      assert.deepEqual([entry.id,entry.pick.reply.word,entry.pick.reply.score],['ALBUMTEST01','QUIZZER',87]);
    }
    return {data,archive};
  } finally { await browser.close(); }
}

async function revisitAlbum(p) {
  await p.click('#open-album');
  await p.click('.album-games summary');
  await p.locator('.album-row button').filter({hasText:'QUIZZER'}).first().click();
  await p.click('#pick-reply');
  assert.equal(await p.locator('#pick-word').innerText(),'QUIZZER');
  assert.match(await p.locator('#pick-points').innerText(),/87 points.*2 treats/);
  await p.click('#pick-close');
  await p.click('#album-close');
}

async function revisit(p) {
  await p.click('#open-favourites');
  await p.locator('#saved-list button').filter({hasText:'QUIZZER'}).first().click();
  await p.click('#pick-reply');
  assert.equal(await p.locator('#pick-word').innerText(),'QUIZZER');
  assert.match(await p.locator('#pick-points').innerText(),/87 points.*2 treats/);
  await p.click('#pick-compare');
  assert.equal(await p.locator('#pick-word').innerText(),'QUIZZED');
  assert.match(await p.locator('#pick-points').innerText(),/89 points.*1 treat/);
  await p.click('#pick-close');
  await p.click('#modal-favourites [data-close]');
}

// This is the brief's staged board, entirely synthetic. Only the refill draw
// and the replacement treat are controlled. Both scores use the shipped game.
async function seed(p) {
  await p.evaluate(() => {
    STATS = { games:17, draws:1, wins:{Keith:9, Shawn:7}, bestWord:null, longestWord:null,
      coco:{games:3,draws:1,wins:{Coco:1,Ari:1}}, wc:{Demo:{SAMPLE:8}} };
    lsSet('spellcoco.stats', STATS);
    addCustomWord('XYPURRX');
    document.querySelector('#sound-toggle').checked=false;
    document.querySelector('#cfg-cloud-assist').checked=false;
    document.querySelector('#cfg-start-gems').value='5';
    document.querySelector('#cfg-hint-cost').value='3';
  });
  await p.click('#modal-start .btn-start');
  await p.evaluate(() => {
    const s=game.serialize();
    s.tl=null;s.round=4;s.turnIndex=s.startIndex=0;
    s.players[0].name='Ari';s.players[1].name='Bea';
    s.tiles=Array.from('TOLDSQUINTHOZPCSNREAFLENW',(char,i)=>({
      char, gem:[1,3,5,8,11,14,17,20,24].includes(i), mult:i===6?'DL':i===12?'2W':null
    }));
    game=Game.fromState(s);game.activate();
    const refill=game.refillBoard, replenish=game.replenishGems;
    game.refillBoard=function(ids) {
      const old=Math.random, next=Array.from('ZDO',ch=>(LETTER_BAG.indexOf(ch)+.25)/LETTER_BAG.length);
      try { Math.random=()=>next.shift();return refill.call(this,ids); } finally { Math.random=old; }
    };
    game.replenishGems=function() {
      const old=Math.random,candidates=this.tiles.filter(t=>!t.hasGem);
      let i=candidates.length-1;
      const index=candidates.findIndex(t=>t.id===9);
      try { Math.random=()=>i--===index?0:.999999;return replenish.call(this); } finally { Math.random=old; }
    };
  });
  await spell(p,[13,19,24],['PAW',10,1]);
  await p.click('#btn-submit');
  const s = await state(p);
  assert.deepEqual(s.names,['Ari','Bea']);
  assert.deepEqual(s.settings,[5,'keith',5,3]);
  assert.deepEqual(s.scores,[10,0]);
  assert.deepEqual(s.treats,[6,5]);
  assert.deepEqual(await p.evaluate(()=>game.tiles.filter(t=>t.hasGem).map(t=>t.id)),[1,3,5,8,9,11,14,17,20]);
  assert.equal(await p.evaluate(()=>game.tiles.map(t=>t.char).join('')),'TOLDSQUINTHOZZCSNREDFLENO');
  return s;
}

function checkPreserved(before, after) {
  for (const k of Object.keys(before)) {
    if ([key,'spellcoco.undo.v1','spellcoco.stats'].includes(k)) continue;
    assert.deepEqual(JSON.parse(after[k]),JSON.parse(before[k]),k);
  }
  const stats = JSON.parse(after['spellcoco.stats']);
  assert.deepEqual([stats.games,stats.draws,stats.wins.Keith,stats.wins.Shawn,stats.coco.games,stats.wc.Demo.SAMPLE],
    [17,1,9,7,3,8]);
  assert.deepEqual(JSON.parse(after['spellcoco.customWords']),['XYPURRX']);
}

// Both browsers use disposable guest seats. Old clients may send their fake
// words and totals. Count those frames without storing full message payloads.
async function room(stage, client, relay, expected, { initial, action } = {}) {
  const browser = await chromium.launch({headless:true});
  const wire = {sent:0, received:0};
  try {
    const seats = [];
    for (const [i,name] of ['Ari','Bea'].entries()) {
      const ctx = await browser.newContext(browserOptions);
      await observe(ctx, {
        ['spellcoco.id.'+roomCode]:JSON.stringify(name),
        'spellcoco.customWords':JSON.stringify([i?'XYZDEMO':'ZYXDEMO']),
        'spellcoco.stats':JSON.stringify({games:0,draws:0,wins:{Keith:0,Shawn:0},wc:{Demo:{SAMPLE:5}}})
      }, wire);
      const p = await ctx.newPage();
      await p.goto(origin+'?game='+roomCode);
      await p.waitForFunction(index=>dictFileLoaded && NET.connected && NET.myIndex===index,i);
      assert.equal(await p.evaluate(()=>APP_VERSION),client.version);
      seats.push(p);
    }
    const [a,b] = seats;
    if (initial) await a.evaluate(({state,config})=>{
      // Start a separate match from a copy of the old test save using the
      // actual client protocol. The server handles validation and revisions.
      asyncLoadGame({...state,id:'ROOMTEST01'},config);
      NET.sendStart();
    },initial);
    await Promise.all(seats.map(p=>p.waitForFunction(()=>game?.tiles.length===25 && NET.rev>=1 && !NET.pendingStart)));
    const rev=await b.evaluate(()=>NET.rev);
    const same = async s => {
      assert.deepEqual(await state(b),s);
      assert.deepEqual(await state(a),{...s,undo:false});
      assert.equal(await a.evaluate(()=>NET.rev),await b.evaluate(()=>NET.rev));
    };
    await same({...expected,id:'ROOMTEST01',undo:expected.undo&&client.number>=103});
    if (action==='swap') await swap(b);
    if (action==='submit') await scoreReply(b);
    if (action==='refund') {
      await b.click('#btn-undo-swap');
      await b.waitForFunction(()=>!NET.pendingMove && !game.lastSwap);
      assert.equal(await b.evaluate(()=>game.applyUndoSwap()),false);
    }
    if (action) {
      const next=await b.evaluate(()=>NET.rev);
      assert(next>rev);
      await a.waitForFunction(n=>NET.rev===n,next);
    }
    const s = await state(b);
    await same(s);
    if(client.number>=106) assert.equal(wire.sent,0,'No guest should send broad stats or words');
    if(relay.number>=106) assert.equal(wire.received,0,'The updated relay must block cached broad messages');
    record(stage,{client:client.version,relay:relay.version,revision:await b.evaluate(()=>NET.rev),legacyFrames:wire,...summary(s)});
    return s;
  } finally { await browser.close(); }
}

async function rehearsal() {
  baselineBuild = snapshot('baseline',args.baseline);
  previousBuild = snapshot('previous',args.previous);
  currentBuild = snapshot('current',args.current || checkout);
  assert.equal(baselineBuild.number,102);
  assert(currentBuild.number>previousBuild.number && previousBuild.number>baselineBuild.number);
  const profile = path.join(run,'upgraded-profile'), rooms = path.join(run,'upgraded-rooms');
  let legacy, oldStorage, upgraded, newStorage, live, firstResult;
  await serve(baselineBuild,baselineBuild,rooms,async()=>{
    await shell(profile,baselineBuild,'create legacy game',async p=>{
      legacy=await seed(p);
      oldStorage=await readStorage(p);
      write('original-local.json',oldStorage);
      return summary(legacy);
    });
    await room('legacy room',baselineBuild,baselineBuild,legacy,{initial:JSON.parse(oldStorage[key])});
  });
  fs.cpSync(rooms,path.join(run,'original-rooms'),{recursive:true});
  await shell(profile,baselineBuild,'cold baseline',async p=>{
    assert.deepEqual(await resume(p),legacy);
    return summary(legacy);
  },{offline:true});

  await serve(currentBuild,currentBuild,rooms,async()=>{
    const favourite=currentBuild.number>=105 ? await finishedStory(oldStorage) : null;
    await shell(profile,currentBuild,'upgrade and pay for Swap',async p=>{
      if (favourite) {
        await p.evaluate(({archive,data})=>{
          for (const [k,v] of Object.entries(archive)) localStorage.setItem(k,v);
          Stories.open(data);
        },favourite);
        await p.click('#pick-save');
        await p.click('#pick-close');
        await revisit(p);
      }
      assert.deepEqual(await resume(p),legacy);
      await p.click('#btn-comfort');
      await p.check('#comfort-numbers');
      await p.check('#comfort-contrast');
      await p.selectOption('#comfort-speech','1.75');
      await p.keyboard.press('Escape');
      await swap(p);
      upgraded=await state(p);
      assert.deepEqual(upgraded,{...legacy,board:'B'+legacy.board.slice(1),treats:[6,2],undo:true});
      newStorage=await readStorage(p);
      checkPreserved(oldStorage,newStorage);
      assert(newStorage['spellcoco.comfort.v1'] && newStorage['spellcoco.usual.v1']);
      assert.equal(JSON.parse(newStorage[key]).state.undoV1.token,JSON.parse(newStorage['spellcoco.undo.v1']));
      write('upgraded-local.json',newStorage);
      return {...summary(upgraded),addedKeys:Object.keys(newStorage).filter(k=>!(k in oldStorage))};
    });
    live=await room('upgrade and pay in room',currentBuild,currentBuild,legacy,{action:'swap'});
    assert.deepEqual(live,{...upgraded,id:'ROOMTEST01'});
  });
  const readRoom = dir => JSON.parse(fs.readFileSync(path.join(dir,'room-'+roomCode+'.json'),'utf8')).entries;
  const originalRoom=readRoom(rooms);
  assert(originalRoom.game.undoV1);
  if (currentBuild.number>=106) {
    await shell(profile,currentBuild,'cold offline encrypted backup',async p=>{
      await p.click('#open-album');
      const navigation=p.waitForResponse(origin+'backup.html');
      await p.click('#backup-link');
      assert((await navigation).fromServiceWorker(),'Backup page must open offline');
      await p.fill('#backup-password',testPassword);
      await p.fill('#backup-confirm',testPassword);
      const pending = p.waitForEvent('download');
      await p.click('#backup-export');
      await (await pending).saveAs(encryptedCopy);
      const file = fs.readFileSync(encryptedCopy);
      assert(!file.includes('XYPURRX') && !file.includes('QUIZZER'));
      assert.deepEqual(await readStorage(p),newStorage);
      return {keys:Object.keys(newStorage).length,bytes:file.length};
    },{offline:true});
  }

  for (const target of [previousBuild,baselineBuild]) {
    const branch=target.version;
    const gameDir=path.join(run,branch+'-profile'), dataDir=path.join(run,branch+'-rooms');
    fs.cpSync(profile,gameDir,{recursive:true});
    enginesSeen.set(gameDir,new Set(enginesSeen.get(profile)));
    fs.cpSync(rooms,dataDir,{recursive:true});
    const expected={...upgraded,undo:target.number>=103};
    let submitted, submittedRoom;
    // First change just the shell. The current relay still serves the same stored game.
    await serve(target,currentBuild,dataDir,async()=>{
      await shell(gameDir,target,'client rollback '+branch,async p=>{
        checkPreserved(newStorage,await readStorage(p));
        assert.deepEqual(await resume(p),expected);
        return summary(expected);
      });
      await room('old client, current relay '+branch,target,currentBuild,live);
    });
    await shell(gameDir,target,'cold rollback and score '+branch,async p=>{
      assert.deepEqual(await resume(p),expected);
      submitted=await scoreReply(p);
      const after=await readStorage(p);
      checkPreserved(newStorage,after);
      write(branch+'-after-local.json',after);
      return {...summary(submitted),comparison:[89,1],oldGuardStillPresent:!!after['spellcoco.undo.v1']};
    },{offline:true});

    // Then test just the old relay with fresh current clients before moving
    // both pieces back and writing a genuine word through the older release.
    await serve(currentBuild,target,dataDir,async()=>{
      await room('current client, old relay '+branch,currentBuild,target,live);
    });
    const untouched=readRoom(dataDir);
    for (const k of ['game','config','rev','fr','moveHead']) assert.deepEqual(untouched[k],originalRoom[k],k);
    await serve(target,target,dataDir,async()=>{
      submittedRoom=await room('full rollback and score '+branch,target,target,live,{action:'submit'});
    });
    assert.deepEqual(submittedRoom,{...submitted,id:'ROOMTEST01'});
    firstResult ||= submitted;
    assert.deepEqual(submitted,firstResult,'Both checkpoints must deal exactly the same board on the same draw');
    const accepted=readRoom(dataDir);
    assert.deepEqual(accepted.game.players.map(p=>p.score),[10,87]);
    assert(accepted.rev>originalRoom.rev);

    await serve(currentBuild,currentBuild,dataDir,async()=>{
      await shell(gameDir,currentBuild,'re-upgrade from '+branch,async p=>{
        assert.deepEqual(await resume(p),submitted);
        assert(await p.evaluate(()=>Comfort.speech()===1.75 && document.body.classList.contains('number-path')));
        assert.equal(await p.locator('#btn-undo-swap').isVisible(),false);
        checkPreserved(newStorage,await readStorage(p));
        return summary(submitted);
      });
      await room('re-upgrade room from '+branch,currentBuild,currentBuild,submittedRoom);
    });
    await shell(gameDir,currentBuild,'cold re-upgrade from '+branch,async p=>{
      assert.deepEqual(await resume(p),submitted);
      checkPreserved(newStorage,await readStorage(p));
      return summary(submitted);
    },{offline:true});
  }

  // A separate recovery from a private file (or raw browser keys before
  // v106) and an independent room directory copy.
  // The source copies stay unchanged and no browser storage is ever cleared.
  const recoveredRooms=path.join(run,'recovered-rooms');
  const fresh=path.join(run,'recovered-profile');
  fs.cpSync(rooms,recoveredRooms,{recursive:true});
  await serve(currentBuild,currentBuild,recoveredRooms,async()=>{
    const restore=JSON.parse(fs.readFileSync(path.join(run,'upgraded-local.json'),'utf8'));
    await shell(fresh,currentBuild,'recover to empty profile and refund',async p=>{
      assert.deepEqual(await resume(p),upgraded);
      checkPreserved(newStorage,await readStorage(p));
      await p.click('#btn-undo-swap');
      const refunded=await state(p);
      assert.deepEqual(refunded,legacy);
      assert.equal(await p.evaluate(()=>game.applyUndoSwap()),false);
      return summary(refunded);
    },{restore});
    const refunded=await room('recover room copy and refund',currentBuild,currentBuild,live,{action:'refund'});
    assert.deepEqual(refunded,{...legacy,id:'ROOMTEST01'});
  });
  await shell(fresh,currentBuild,'cold recovery after refund',async p=>{
    assert.deepEqual(await resume(p),legacy);
    checkPreserved(newStorage,await readStorage(p));
    return summary(legacy);
  },{offline:true});
  assert.deepEqual(readRoom(rooms),originalRoom);
  assert.deepEqual(report.unexpected,[]);
  assert.deepEqual(report.errors,[]);
  report.status='passed';
  report.limits=[
    'Synthetic test data only. Old clients and relays together may exchange their synthetic words and records.',
    'v102 cannot offer a pending recovery refund. A v102 write replaces the save without the newer refund receipt.',
    'Loopback Room handlers and headless Chromium do not reproduce Cloudflare scheduling, Apple Home Screen lifecycles or real push delivery.'
  ];
  write('results.json',report);
  console.log('PASS',report.steps.length,'checks,',report.requests,'local requests,',report.sockets,'local sockets. Evidence in',run);
}
rehearsal().catch(e=>{
  report.status='failed';report.error=e.stack;
  write('results.json',report);
  console.error(e,'Evidence in',run);
  process.exitCode=1;
});
