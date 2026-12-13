// Run against tools/preview.mjs with PORT=<preview port> node tools/browser/matches.cjs.
// Naturally dealt matches only. The solver picks a path, then a person could
// make every move below with the same buttons. No fixture, clock or RNG edits.
const engine=process.env.ENGINE||'chromium';
const driver=require('playwright')[engine];
const { assert, url, screen, load, shot, run, audit, frames } = require('./helpers.cjs');
const options = engine==='chromium'&&process.env.CHROME ? {channel:'chrome'} : {};

async function welcome(page) {
    await load(page);
    assert.equal(await page.evaluate(()=>ASYNC_URL), new URL(url).origin.replace('http:', 'ws:'),
        'Use the loopback preview, which replaces the network relay');
    assert.equal(await page.evaluate(()=>CONFIG.rounds), 5);
}

// Do not rely on the displayed score or the recap to agree by construction.
async function position(page) {
    return page.evaluate(()=>({
        id:game.id, rev:NET.rev, round:game.round, opener:game.startIndex, seat:game.turnIndex,
        board:boardCode(game.tiles), turns:game.turns, over:game.over,
        players:game.players.map(p=>({
            name:p.name, score:p.score, treats:p.gems, earned:p.totalGems, bonus:p.gemBonus||0,
            words:p.wordsPlayed.map(w=>({word:w.word, round:w.round, score:w.score, gems:w.gemCount,
                best:game.over?w.best:w.best?.score??w.bestScore??null, swap:game.over?w.swapBest:w.swapBest?.score??w.swapScore??null}))
        }))
    }));
}

async function aligned(pages, count) {
    await Promise.all(pages.map(p=>p.waitForFunction(n=>game && NET.connected && NET.rev>=1 &&
        !NET.pendingMove && !NET.pendingStart && game.turns.length===n && game.over===(n===10), count)));
    const [a,b]=await Promise.all(pages.map(position));
    assert.deepEqual(b,a);
    assert.deepEqual(a.players.map(p=>p.name), ['Ari','Bea']);
    assert.deepEqual(await Promise.all(pages.map(p=>p.evaluate(()=>NET.myIndex))), [0,1]);
    return a;
}

async function play(page, label, other) {
    await page.waitForFunction(()=>game?.myTurn && !game.over && !document.querySelector('.round-overlay'));
    assert.equal(await page.locator('#pick-offer').isVisible(),false);
    const choose=()=>page.evaluate(()=>{
        const last=game.lastTurn;
        const linked=w=>last && w.ids.some(i=>last.start[3*i]!==game.tiles[i].char);
        return findWordCandidates(game.tiles).sort((a,b)=>b.ids.length-a.ids.length ||
            Number(linked(b))-Number(linked(a)) || b.score-a.score)[0];
    });
    let move=await choose();
    while (!move && await page.isEnabled('#btn-shuffle')) {
        await page.click('#btn-shuffle');
        await page.click('#modal-shuffle-confirm .btn-submit');
        move=await choose();
    }
    assert(move, 'No word available on this deal');
    const touch=await page.evaluate(()=>navigator.maxTouchPoints>0);
    for(const id of move.ids) {
        const tile=page.locator('#grid .tile').nth(id);
        if(touch) await tile.tap();
        else await tile.click();
    }
    const actual=await page.evaluate(()=>{
        const r=game.calculateCurrentScore();
        return [game.round,game.currentPlayer.name,r.word,r.score,r.isValid];
    });
    assert.deepEqual(actual.slice(2),[move.word,move.score,true]);
    assert.equal(await page.isEnabled('#btn-submit'), true);
    if(other) await other.waitForFunction(ids=>game.selection.join()===ids.join(),move.ids);
    console.log(label,...actual.slice(0,4));
    await page.click('#btn-submit');
    return move;
}

function observe(page) {
    const wire={};
    page.on('websocket', ws=>{
        wire.socket=ws;
        ws.on('framereceived', ({payload})=>{
            const m=JSON.parse(payload);
            if (m.op==='state') wire.lastState=m;
        });
    });
    return wire;
}

async function duplicate(pages, wires, state) {
    const sender=state.turns.at(-1).by, receiver=1-sender;
    const sent=frames.findLast(m=>m.op==='move' && m.state.id===state.id && m.state.turns.length===state.turns.length);
    const received=wires[receiver].lastState;
    const visible=await pages[sender].evaluate(m=>livePacket(m).state,sent);
    assert.deepEqual(await pages[receiver].evaluate(m=>livePacket(m).state,received),visible);
    for(const p of received.state.players)for(const w of p.wordsPlayed){
        if(!state.over){
            assert(!w.best||w.best.word===w.word&&!w.best.ids);
            assert(!w.swapBest);
        }else{
            const source=frames.find(m=>m.op==='move'&&m.state.id===state.id&&
                m.state.players[p.id].wordsPlayed.some(t=>t.round===w.round));
            const original=source?.state.players[p.id].wordsPlayed.find(t=>t.round===w.round);
            assert(original);
            assert.deepEqual(w.best,original.best);
            assert.deepEqual(w.swapBest,original.swapBest);
        }
    }
    assert.equal(received.rev,state.rev);
    const stats=p=>p.evaluate(()=>JSON.parse(localStorage.getItem('spellcoco.stats')));
    const before=await Promise.all(pages.map(stats));
    // Retry the real outbound move through the local Room. Then deliver a
    // second copy of its original broadcast through the receiving socket.
    const [reply]=await Promise.all([
        wires[sender].socket.waitForEvent('framereceived',{timeout:7000,predicate:e=>{
            const m=JSON.parse(e.payload);return m.q===sent.q && m.op==='reject';
        }}),
        pages[sender].evaluate(m=>NET.send(m),sent)
    ]);
    const rejected=JSON.parse(reply.payload);
    assert.equal(rejected.rev,state.rev);
    assert(state.over ? rejected.reason==='game-over' : ['stale','not-your-turn'].includes(rejected.reason));
    await pages[receiver].evaluate(m=>NET.ws.dispatchEvent(new MessageEvent('message',{data:JSON.stringify(m)})),received);
    assert.deepEqual(await aligned(pages,state.turns.length),state);
    assert.deepEqual(await Promise.all(pages.map(stats)),before);
    console.log('Duplicate after turn',state.turns.length,rejected.reason,'· state and records unchanged');
}

// Independent expectation based solely on the completed logs. An altered
// reply board, e.g. after Coco swapped, cannot prove a refill connection.
function expectedPick(turns) {
    const pairs=[];
    for(let i=1;i<turns.length;i++) {
        const a=turns[i-1], b=turns[i], first=a.steps.at(-1), reply=b.steps.at(-1);
        if(first.k!=='word' || reply.k!=='word' || b.steps.length!==1 || b.start!==a.end) continue;
        const before=a.steps.slice(0,-1).findLast(s=>s.b)?.b || a.start;
        const given=reply.ids.filter(id=>first.ids.includes(id) && before[id*3]!==b.start[id*3]);
        if(given.length) pairs.push({first,reply,given,by:b.by,round:b.round});
    }
    return pairs.sort((a,b)=>b.reply.score-a.reply.score || b.given.length-a.given.length)[0];
}

async function review(page, state, label) {
    await page.waitForSelector('#modal-gameover');
    const recap=page.locator('#recap-section');
    const ranked=[...state.players].sort((a,b)=>b.score-a.score);
    const scores=page.locator('#finish-scores');
    assert.deepEqual(await scores.locator('.finish-side > strong').allTextContents(), ranked.map(p=>p.name));
    assert.deepEqual(await scores.locator('.finish-total').allTextContents(), ranked.map(p=>p.score+' pts'));
    assert.deepEqual(await scores.locator('.finish-math').allTextContents(), ranked.map(p=>
        (p.score-p.bonus)+' in words + '+p.bonus+(p.bonus===1?' treat':' treats')));
    assert(await scores.evaluate(el=>{
        const sheet=el.closest('.final-sheet').getBoundingClientRect();
        const scores=el.getBoundingClientRect(), action=document.getElementById('btn-rematch').getBoundingClientRect();
        return scores.top>=sheet.top && scores.bottom<=Math.min(sheet.bottom,action.top,innerHeight);
    }),'Both scores must be visible before the first action');
    assert(await recap.evaluate(el=>el.scrollHeight<=el.clientHeight+1),'Only the results sheet scrolls');
    assert.deepEqual(await recap.locator('.recap-name').allTextContents(), ranked.map(p=>p.name));
    assert.deepEqual(await recap.locator('.recap-total').allTextContents(), ranked.map(p=>p.score+' pts'));
    assert.equal(await recap.locator('.recap-round').count(), 10);
    assert.equal(await recap.locator('.history-replay').count(), 10);
    for(const [i,p] of ranked.entries()) {
        assert.equal(p.bonus,p.treats);
        assert.equal(p.score,p.words.reduce((sum,w)=>sum+w.score,p.bonus));
        assert.equal(p.earned,p.words.reduce((sum,w)=>sum+w.gems,0));
        const card=recap.locator('.recap-player').nth(i);
        const shown=await card.locator('.recap-word-name').allTextContents();
        assert.deepEqual(shown.map(w=>w.replace(/^⭐ /,'')),p.words.map(w=>w.word));
    }
    await shot(page,label+'-recap');
    if(process.env.AXE) assert.deepEqual(await audit(page),[]);
    const final=state.turns.at(-1), word=final.steps.at(-1);
    await page.click('#btn-replay-final');
    assert.equal(await page.textContent('#replay-sub'),'Round 5');
    assert((await page.textContent('#replay-heading')).includes(state.players[final.by].name));
    assert.equal(await page.evaluate(()=>REPLAY.playing),false);
    const captions=[];
    while(await page.isEnabled('#replay-next')) {
        assert(captions.length<60);
        await page.click('#replay-next');
        captions.push(await page.textContent('#replay-caption'));
    }
    if(word.k==='word') assert(captions.some(c=>c.includes(word.word+' for '+word.score+' point')));
    assert.equal(await page.evaluate(()=>REPLAY.frames[REPLAY.i].b),state.board);
    assert.equal(await page.evaluate(()=>document.activeElement.id),'replay-play');
    await page.keyboard.press('Escape');
    await page.waitForSelector('#modal-replay',{state:'hidden'});
    await page.waitForFunction(()=>document.activeElement.id==='btn-replay-final');
    const pair=expectedPick(state.turns);
    assert.equal(await page.isVisible('#pick-offer'), !!pair);
    if(pair) {
        const {first,reply,given,by,round}=pair;
        assert.equal(await page.textContent('#pick-pair'),first.word+' → '+reply.word);
        await page.click('#pick-offer');
        await page.click('#pick-first');
        assert.equal(await page.textContent('#pick-word'),first.word);
        await page.click('#pick-refill');
        assert.equal(await page.locator('#pick-board .supplied').count(),given.length);
        await page.click('#pick-reply');
        assert.equal(await page.textContent('#pick-word'),reply.word);
        assert((await page.textContent('#pick-points')).startsWith(reply.score+' point'));
        await page.click('#pick-prev');
        await page.click('#pick-next');
        assert.equal(await page.evaluate(()=>document.activeElement.id),'pick-play');
        await shot(page,label+'-pick');
        const best=state.players[by].words.find(w=>w.round===round).best;
        assert.equal(await page.isEnabled('#pick-compare'),!!best?.ids);
        if(best?.ids) {
            await page.click('#pick-compare');
            assert.equal(await page.textContent('#pick-word'),best.word);
        }
        await page.keyboard.press('Escape');
        await page.waitForSelector('#modal-pick',{state:'hidden'});
        await page.waitForFunction(()=>document.activeElement.id==='pick-offer');
    }
    assert.deepEqual(await position(page),state);
    console.log(label,'5 rounds ·',ranked.map(p=>p.name+' '+p.score).join(' / '),'· replay and recap ·',
        pair ? pair.first.word+' → '+pair.reply.word : 'no qualifying pair');
}

async function online(first, second) {
    const host=await screen(first), guest=await screen(second,390,844);
    const pages=[host,guest], wires=pages.map(observe);
    await welcome(host);
    await host.click('#play-friend');
    await host.click('#invite-friend');
    await host.waitForFunction(()=>NET.connected);
    await host.fill('#online-guest-name','Ari');
    await host.press('#online-guest-name','Tab');
    await host.waitForFunction(()=>NET.myName==='Ari');
    const link=await host.evaluate(()=>buildShareLink());
    assert(link.startsWith(url+'?game='));
    await load(guest,link);
    await guest.waitForFunction(()=>document.getElementById('join-status').innerText.includes('Ari'));
    await guest.fill('#join-guest-name','Bea');
    await guest.press('#join-guest-name','Enter');
    await host.waitForFunction(()=>NET.oppName==='Bea');
    await guest.waitForFunction(()=>NET.connected && NET.myName==='Bea');
    await host.click('#modal-start .btn-start');
    let state=await aligned(pages,0);
    for(let n=1;n<=10;n++) {
        const i=state.seat;
        assert.equal(i,(state.opener+n-1)%2);
        assert.equal(state.round,Math.ceil(n/2));
        const move=await play(pages[i],'Online',pages[1-i]);
        state=await aligned(pages,n);
        const submitted=state.turns.at(-1).steps.at(-1);
        assert.deepEqual([submitted.word,submitted.ids,submitted.score],[move.word,move.ids,move.score]);
        if(n===4 || n===10) await duplicate(pages,wires,state);
        if(n===5) {
            await guest.reload();
            await guest.waitForFunction(()=>dictFileLoaded && game && NET.connected);
            assert.deepEqual(await aligned(pages,n),state);
            console.log('Rejoined after turn 5 · board, scores and history intact');
        }
    }
    for(const [i,p] of pages.entries()) {
        await p.evaluate(id=>{window.testMatch=id},state.id);
        assert.deepEqual(await p.evaluate(()=>[STATS.games,Records.pairs().length,!!lsGet('spellcoco.gover.'+NET.code+'.'+window.testMatch,null)]),[0,0,true]);
        await review(p,state,i?'guest':'host');
    }
    await guest.click('#btn-rematch');
    const fresh=await aligned(pages,0);
    assert.notEqual(fresh.id,state.id);
    assert.deepEqual(fresh.players.map(p=>p.score),[0,0]);
    for(const p of pages) {
        assert.equal(await p.isVisible('#modal-gameover'),false);
        assert.deepEqual(await p.evaluate(()=>[STATS.games,Records.pairs().length,!!lsGet('spellcoco.gover.'+NET.code+'.'+window.testMatch,null)]),[0,0,true]);
    }
    console.log('Online rematch · new shared game, one receipt per device');
}

async function solo(browser) {
    const page=await screen(browser,375,667);
    await welcome(page);
    await page.click('#play-coco');
    await page.fill('#solo-guest-name','Lee');
    await page.click('#mood-zoomies');
    await page.click('#modal-start .btn-start');
    await page.waitForFunction(()=>game && game.players.some(p=>p.isCoco));
    for(let round=1;round<=5;round++) {
        await page.waitForFunction(n=>game.myTurn && game.round===n,round,{timeout:45000});
        await play(page,'Solo');
    }
    await page.waitForFunction(()=>game.over,null,{timeout:45000});
    const state=await position(page);
    assert.equal(state.turns.length,10);
    assert.deepEqual(state.players.map(p=>p.name).sort(),['Coco','Lee']);
    assert.deepEqual(await page.evaluate(()=>[STATS.games,STATS.coco.games]),[0,1]);
    await review(page,state,'solo');
    await page.click('#btn-rematch');
    await page.waitForFunction(id=>game.id!==id && !game.over,state.id);
    assert.deepEqual(await page.evaluate(()=>[STATS.games,STATS.coco.games,...game.players.map(p=>p.score)]),[0,1,0,0]);
    console.log('Solo rematch · one game against Coco');
}

module.exports={play,aligned,review,position};
if(require.main===module)run(async first=>{
    const second=await driver.launch(options);
    try {
        const results=await Promise.allSettled([online(first,second),solo(first)]);
        for(const result of results) if(result.status==='rejected')console.error(result.reason);
        assert(results.every(r=>r.status==='fulfilled'),'A match failed');
    } finally {await second.close()}
},options);
