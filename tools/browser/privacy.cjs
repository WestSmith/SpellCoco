// Run against tools/preview.mjs --legacy-root <v102 archive>.
// PORT and LEGACY_PORT select the two loopback clients of the same relay.
// All room codes, game state and WebSocket traffic stay in the test process
// and disposable preview. The two dictionaries and old stats are synthetic.
const {assert, screen, load, run, errors} = require('./helpers.cjs');
const current=require('node:fs').readFileSync(require('node:path').join(__dirname,'../../index.html'),'utf8')
    .match(/const APP_VERSION='v([\d.]+)'/)[1];
const port=Number(process.env.PORT||4173);
const legacyPort=Number(process.env.LEGACY_PORT||port+1);
const broad=m=>['customs','stats','addword','bond'].includes(m.type);
const privateMarkers=({word,receipt,pet})=>[word,receipt,pet];
const contains=(packet,secret)=>privateMarkers(secret).some(s=>JSON.stringify(packet).includes(s));

async function player(browser, version, i) {
    const page=await screen(browser), old=version===102;
    const origin='http://127.0.0.1:'+(old?legacyPort:port);
    const wsOrigin=origin.replace('http:', 'ws:');
    const name=i?'Bea':'Ari';
    const secret={word:i?'ZXQBEAPRIVATE':'ZXQARIPRIVATE',pet:i?'ZXQBEAPET':'ZXQARIPET',
        receipt:'spellcoco.gover.FAKE.'+(i?'Beacon':'Arctic')};
    const stats={games:11+i,draws:1,wins:{Keith:6+i,Shawn:4},bestWord:null,longestWord:null,
        wc:{Keith:{[secret.pet]:55}},recordedGames:[secret.receipt]};
    const sent=[], received=[], wire={};
    page.on('websocket', ws=>{
        if (new URL(ws.url()).origin!==wsOrigin) errors.push('Unexpected relay origin');
        ws.on('framesent', e=>{
            const m=JSON.parse(e.payload);
            if(m.type==='__a' && m.op==='hello')wire.socket=ws;
            sent.push(m);
        });
        ws.on('framereceived', e=>received.push(JSON.parse(e.payload)));
    });
    await page.addInitScript(({origin,stats,secret})=>{
        if (location.origin!==origin || localStorage.getItem('spellcoco.stats')!==null) return;
        localStorage.setItem('spellcoco.stats',JSON.stringify(stats));
        localStorage.setItem('spellcoco.customWords',JSON.stringify([secret.word]));
    },{origin,stats,secret});
    await load(page, origin+'/');
    assert.deepEqual(await page.evaluate(()=>[APP_VERSION,ASYNC_URL,pushSupported()]),['v'+version,wsOrigin,false]);
    assert(await page.evaluate(w=>isValidWord(w),secret.word));
    return {page,old,name,origin,secret,stats,sent,received,wire};
}

async function start([host,guest]) {
    const a=host.page, b=guest.page;
    if(host.old) await a.click('#mode-host');
    else {
        await a.click('#play-friend');
        await a.click('#invite-friend');
    }
    await a.waitForFunction(()=>NET.connected);
    if(host.old) await a.click('#side-Guest');
    await a.fill('#online-guest-name',host.name);
    await a.press('#online-guest-name','Tab');
    await a.waitForFunction(name=>NET.myName===name,host.name);
    const invite=new URL(await a.evaluate(()=>buildShareLink()));
    assert.equal(invite.origin,host.origin);
    assert(invite.searchParams.has('game'));
    invite.port=new URL(guest.origin).port;
    await load(b,invite.href);
    await b.waitForFunction(text=>document.getElementById('join-status').innerText.includes(text),
        guest.old?'already in':host.name);
    if(guest.old) await b.click('#join-Guest');
    await b.fill('#join-guest-name',guest.name);
    await b.press('#join-guest-name',guest.old?'Tab':'Enter');
    if(guest.old) await b.click('#online-join-panel .dict-checker-btn');
    await b.waitForFunction(name=>NET.connected && NET.myName===name,guest.name);
    await a.waitForFunction(name=>NET.oppName===name,guest.name);
    await a.click('#modal-start .btn-start');
}

async function rejoin(players,i,n,state) {
    const p=players[i],previous=p.wire.socket;
    const link=new URL(await p.page.evaluate(()=>buildShareLink()));
    assert.equal(link.origin,p.origin);
    assert(link.searchParams.has('game'));
    if(i===0)await load(p.page,link.href);
    else await p.page.reload();
    await p.page.waitForFunction(()=>dictFileLoaded && game && NET.connected);
    assert.notEqual(p.wire.socket,previous);
    assert.deepEqual(await aligned(players,n),state);
}

async function aligned(players,n) {
    const [a,b]=await Promise.all(players.map(async ({page},i)=>{
        await page.waitForFunction(n=>game && NET.connected && NET.rev>=1 && !NET.pendingMove &&
            !NET.pendingStart && game.turns.length===n && game.over===(n===10),n);
        assert.equal(await page.evaluate(()=>NET.myIndex),i);
        return page.evaluate(()=>({
            id:game.id,rev:NET.rev,round:game.round,seat:game.turnIndex,board:boardCode(game.tiles),
            players:game.players.map(p=>[p.name,p.score,p.gems,p.totalGems,p.gemBonus||0]),
            turns:game.turns
        }));
    }));
    assert.deepEqual(a,b);
    assert.deepEqual(a.players.map(p=>p[0]),players.map(p=>p.name));
    return a;
}

async function play(player,other,propose) {
    const a=player.page,b=other.page;
    await a.waitForFunction(()=>game.myTurn && !document.querySelector('.round-overlay'));
    const move=await a.evaluate(ask=>{
        if(!ask)return findBestWord(game.tiles);
        // Offer an unknown, adjacent three-tile path from the actual deal.
        for(const {id:i} of game.tiles)for(const j of NEIGHBORS[i])for(const k of NEIGHBORS[j]){
            if(k===i)continue;
            const ids=[i,j,k],word=ids.map(id=>game.tiles[id].char).join('');
            if(!isValidWord(word))return {word,ids};
        }
    },propose);
    assert(move,'No suitable move on this deal');
    const {word,ids}=move;
    for(const id of ids)await a.locator('#grid .tile').nth(id).click();
    await b.waitForFunction(ids=>game.selection.join()===ids.join(),ids);
    if(propose) {
        for(const allow of [false,true]){
            assert(!await a.evaluate(w=>isValidWord(w),word));
            assert(!await b.evaluate(w=>isValidWord(w),word));
            await a.click('#score-preview .add-word-btn');
            await b.waitForSelector('#modal-wordreq');
            assert.equal(await b.textContent('#wordreq-text .definable'),word);
            const reply=allow?'wordok':'wordno';
            const [event]=await Promise.all([
                player.wire.socket.waitForEvent('framereceived',{timeout:7000,predicate:e=>JSON.parse(e.payload).type===reply}),
                b.click('#modal-wordreq '+(allow?'.btn-submit':'.btn-clear'))
            ]);
            assert.deepEqual(JSON.parse(event.payload),{type:reply,w:word});
        }
        await Promise.all([a,b].map(p=>p.waitForFunction(w=>isValidWord(w),word)));
    }
    const score=await a.evaluate(()=>game.calculateCurrentScore());
    assert.deepEqual([score.word,score.isValid],[word,true]);
    if(!propose)assert.equal(score.score,move.score);
    await a.click('#btn-submit');
    return {word,ids,score:score.score};
}

function wireCheck(p,other,from=0) {
    assert(!p.received.some(broad),'Legacy private packet or pairing grant reached a guest');
    assert(!p.received.some(m=>contains(m,other.secret)),'Personal marker reached the other client');
    assert(!p.sent.some(m=>contains(m,p.secret)&&!broad(m)),'Private marker in ordinary gameplay');
    assert(!p.sent.some(m=>m.type==='bond'||m.type==='addword'));
    if(!p.old)assert(!p.sent.some(broad),'Modern guest transmitted private data');
    const attempts=p.sent.slice(from);
    const stats=attempts.filter(m=>m.type==='stats' && m.stats.wc?.Keith?.[p.secret.pet]===55 &&
        m.stats.recordedGames?.includes(p.secret.receipt));
    const lists=attempts.filter(m=>m.type==='customs' && m.words.includes(p.secret.word));
    if(p.old)assert(stats.length && lists.length,'Expected both kinds of v102 packet to reach the test relay');
    return [stats.length,lists.length];
}

async function checkRecords(p,other,added) {
    await p.page.waitForSelector('#modal-gameover');
    const saved=await p.page.evaluate(secret=>({
        stats:JSON.parse(localStorage.getItem('spellcoco.stats')),
        words:JSON.parse(localStorage.getItem('spellcoco.customWords')),
        valid:isValidWord(secret.word),all:JSON.stringify(localStorage),
        pairs:JSON.parse(localStorage.getItem('spellcoco.history.v1'))?.pairs,
        matches:JSON.parse(localStorage.getItem('spellcoco.bindings.v1'))?.matches
    }),other.secret);
    assert(!saved.valid && !contains(saved.all,other.secret));
    assert.deepEqual(saved.words,[p.secret.word,...added]);
    for(const key of ['games','wins','draws','bestWord','longestWord'])assert.deepEqual(saved.stats[key],p.stats[key]);
    assert.deepEqual(saved.pairs||[],[]);
    assert.deepEqual(saved.matches||[],[]);
    if(!p.old){
        assert.deepEqual(saved.stats,p.stats,'Guest score or favourite entered household history');
        assert(!await p.page.isVisible('#pair-score'));
        assert.doesNotMatch(await p.page.innerText('#modal-gameover'),/all-time|Keith|Shawn/i);
        await p.page.click('#pair-after');
        await p.page.waitForSelector('#modal-partners');
        assert.match(await p.page.innerText('#pair-intro'),/both players/i);
        for(const id of ['pair-settings','pair-history','pair-words'])assert(!await p.page.isVisible('#'+id));
        await p.page.click('#pair-close');
    }
}

async function match(browser,versions) {
    const label=versions.join(' → ');
    const players=await Promise.all(versions.map((version,i)=>player(browser,version,i)));
    let phase='join';
    try {
        await start(players);
        let state=await aligned(players,0);
        const added=[],since=[0,0];
        for(let n=1;n<=10;n++){
            phase='turn '+n;
            const i=state.seat,move=await play(players[i],players[1-i],n<=2);
            if(n<=2)added.push(move.word);
            state=await aligned(players,n);
            const step=state.turns.at(-1).steps.at(-1);
            assert.deepEqual([step.word,step.ids,step.score],[move.word,move.ids,move.score]);
            // Check initial sync and each reconnect independently. Each cached
            // client sends both kinds of private frame even when the peer rejoins.
            if([3,6,10].includes(n)){
                for(const [seat,p] of players.entries()){
                    wireCheck(p,players[1-seat],since[seat]);
                    since[seat]=p.sent.length;
                }
                if(n<10){
                    phase='reconnect after turn '+n;
                    await rejoin(players,n===3?1:0,n,state);
                }
            }
        }
        phase='privacy audit';
        const dropped=[0,0];
        for(const [i,p] of players.entries()){
            await checkRecords(p,players[1-i],added);
            const counts=wireCheck(p,players[1-i]);
            counts.forEach((value,k)=>dropped[k]+=value);
            const votes=p.received.filter(m=>/^word(req|ok|no)$/.test(m.type));
            assert.deepEqual(votes.map(m=>m.type).sort(),['wordno','wordok','wordreq','wordreq']);
        }
        console.log(label,'· five rounds, both rejoins, refused then approved both ways · blocked',
            dropped[0],'records and',dropped[1],'lists · no pair created');
    } catch(error) {
        console.error(label,phase,errors);
        throw error;
    } finally {
        await Promise.all(players.map(p=>p.page.context().close()));
    }
}

run(async browser=>{
    const results=await Promise.allSettled([[current,102],[102,current],[102,102]].map(v=>match(browser,v)));
    for(const result of results)if(result.status==='rejected')throw result.reason;
}, process.env.CHROME ? {channel:'chrome'} : {});
