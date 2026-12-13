const {run,screen,load,assert,shot,audit,frames,url}=require('./helpers.cjs');
const {play,aligned}=require('./matches.cjs');
const check=async p=>{if(process.env.AXE)assert.equal((await audit(p)).length,0)};
const grantFrames=op=>frames.filter(m=>m.type==='bond'&&m.op===op);
const both=(pages,fn)=>Promise.all(pages.map(fn));
const waitBoth=(pages,f)=>both(pages,p=>p.waitForFunction(f));
const close=pages=>both(pages,p=>p.click('#pair-close'));
async function visit(p,link,secret){
    await load(p,link);
    if(secret)await p.evaluate(secret=>{
        STATS={games:17,wins:{Keith:8,Shawn:7},draws:2,wc:{Keith:{SECRETWORD:5}}};
        lsSet('spellcoco.stats',STATS);
        addCustomWord(secret);
    },secret);
}
async function invite(host,guest,first){
    await visit(host,url,first?'NOTFORBEA':null);
    await host.click('#play-friend');await host.click('#invite-friend');
    await host.waitForFunction(()=>NET.connected);
    await host.fill('#online-guest-name','Ari');await host.press('#online-guest-name','Tab');
    await host.waitForFunction(()=>NET.myName==='Ari');
    const link=await host.evaluate(()=>buildShareLink());
    await visit(guest,link,first?'NOTFORARI':null);
    await guest.waitForFunction(()=>document.querySelector('#join-status').innerText.includes('Ari'));
    await guest.fill('#join-guest-name','Bea');await guest.press('#join-guest-name','Enter');
    await host.waitForFunction(()=>NET.oppName==='Bea');
    await guest.waitForFunction(()=>NET.connected&&NET.myName==='Bea');
    const pages=[host,guest];
    await both(pages,p=>p.click('#pair-lobby'));
    await both(pages,p=>p.waitForSelector('#pair-history',{state:'visible'}));
    return pages;
}
async function form(pages,id){
    if(id)await both(pages,p=>p.selectOption('#pair-select',id));
    const n=grantFrames('hello').length;
    await pages[0].check('#pair-history');
    await pages[1].waitForFunction(()=>document.getElementById('pair-state').textContent.includes('wants to keep'));
    assert.equal(grantFrames('hello').length,n);
    await pages[1].check('#pair-history');
    await waitBoth(pages,()=>!!Partners.linked());
    const pair=await both(pages,p=>p.evaluate(()=>Partners.linked()));
    assert.equal(pair[0].id,pair[1].id);
    assert.equal(pair[0].secret,pair[1].other);
    assert.equal(pair[0].mine,1-pair[1].mine);
    if(id)assert.equal(pair[0].id,id);
    await close(pages);
    await pages[0].click('#modal-start .btn-start');
    const data=await aligned(pages,0);
    await waitBoth(pages,()=>!!Records.pair(game.id));
    assert.deepEqual(await both(pages,p=>p.evaluate(()=>Records.pair(game.id).id)),[pair[0].id,pair[0].id]);
    return [pair[0].id,data];
}
async function round(pages,state){
    for(let i=1;i<=10;i++){
        const seat=state.seat;
        await play(pages[seat],'paired',pages[1-seat]);state=await aligned(pages,i);
        if(i===3){
            await pages[1].reload();
            await waitBoth(pages,()=>!!game&&NET.connected&&!Partners.linked());
            assert.deepEqual(await aligned(pages,i),state);
            assert.deepEqual(await both(pages,p=>p.evaluate(()=>Array.from(remoteWords))),[[],[]]);
            console.log('Reload · live sharing ended, agreed match still paired');
        }
    }
    await waitBoth(pages,()=>Records.pair(game.id)?.rows.length===1);
    const rows=await both(pages,p=>p.evaluate(()=>Records.scores(Records.pair(game.id))));
    assert.deepEqual(rows[0],rows[1]);
    assert.equal(rows[0][0][0],state.id);
    for(const p of pages){
        assert.equal(await p.evaluate(()=>STATS.games),17);
        assert.equal(await p.evaluate(()=>Records.pair(game.id).rows.length),1);
        assert.equal(await p.evaluate(()=>!!Records.pair(game.id).rows[0].pick),true);
        await p.evaluate(()=>{for(let i=0;i<5;i++)recordStatsOnce([...game.players].sort((a,b)=>b.score-a.score),game.id)});
        assert.equal(await p.evaluate(()=>Records.pair(game.id).rows.length),1);
        assert(!/Keith|Shawn/.test(await p.locator('#pair-recap').innerText()));
    }
    return state;
}
async function sharing(b){
    const host=await screen(b,1280,800),guest=await screen(b,375,667);
    const pages=await invite(host,guest,true);
    await shot(guest,'pair-consent');await check(guest);
    await guest.check('#pair-words');
    await host.waitForFunction(()=>document.getElementById('pair-state').textContent.includes('wants to share'));
    assert.equal(grantFrames('words').length,0);
    await host.check('#pair-words');
    await host.waitForFunction(()=>isValidWord('NOTFORARI'));
    await guest.waitForFunction(()=>isValidWord('NOTFORBEA'));
    assert.equal(grantFrames('words').length,2);assert.equal(grantFrames('hello').length,0);
    await host.uncheck('#pair-words');
    await waitBoth(pages,()=>!remoteWords.size);
    assert.equal(await host.evaluate(()=>isValidWord('NOTFORARI')),false);
    await guest.uncheck('#pair-words');
    await waitBoth(pages,()=>!document.querySelector('#pair-words').checked);
    const [id,start]=await form(pages);
    console.log('Independent opt-ins and immediate dictionary withdrawal passed.');
    const end=await round(pages,start);
    await guest.click('#pair-after');await guest.waitForSelector('#modal-album');
    await shot(guest,'pair-album');await check(guest);
    await guest.click('.album-pick');await guest.click('#pick-close');
    await guest.waitForFunction(()=>document.activeElement.classList.contains('album-pick'));
    await guest.click('#album-close');
    // Distinct, previously offline scorecards must form a union when both
    // devices choose the same pair again. No words go with the scores.
    for(const [i,p] of pages.entries())await p.evaluate(({id,i})=>{
        Records.absorb(id,[[i?'second0002':'second0001',100+i,101-i]]);
    },{id,i});
    await invite(host,guest,false);
    const prev=frames.length;
    await form(pages,id);
    await waitBoth(pages,()=>Partners.linked()?.rows.length===3);
    const records=await both(pages,p=>p.evaluate(()=>Records.scores(Partners.linked()).sort()));
    assert.deepEqual(records[0],records[1]);
    assert.equal(records[0].filter(([i])=>i===end.id).length,1);
    for(const m of frames.slice(prev).filter(m=>m.type==='bond')){
        assert(!/Keith|Shawn|SECRETWORD|NOTFOR|Ari|Bea|stats|room|pick|\\.gover\\./.test(JSON.stringify(m)));
        if(m.op==='results')for(const r of m.rows)assert.equal(r.length,3);
    }
    assert(!frames.some(m=>['stats','customs','addword'].includes(m.type)));
    // A name collision on a third profile doesn't prove possession of a pair.
    const impostor=await screen(b,390,844);
    const other=await invite(host,impostor,false);
    await host.selectOption('#pair-select',id);
    const count=grantFrames('results').length;
    await both(other,p=>p.check('#pair-history'));
    await waitBoth(other,()=>document.querySelector('#pair-state').textContent.includes('same saved pair'));
    assert.equal(grantFrames('results').length,count);
    assert.equal(await impostor.evaluate(()=>Records.pairs().length),0);
    console.log('Fresh session · original pair verified, two independent scores combined, wrong pair rejected.');
}
async function local(b){
    const p=await screen(b,375,667);
    await visit(p,url,'ONLYMINE');
    await p.click('#open-setup');await p.click('#pair-lobby');
    await p.check('#pair-classic');await p.check('#pair-remember');
    await p.check('#pair-a');assert.equal(await p.isDisabled('#pair-apply'),true);
    await p.check('#pair-b');
    await shot(p,'pair-local');await check(p);
    await p.click('#pair-apply');await p.click('#pair-close');
    await p.click('#modal-start .btn-start');
    await p.waitForFunction(()=>game&&Records.regular(game.id));
    const old=await p.evaluate(()=>Records.pair(game.id).id);
    await p.reload();await p.waitForSelector('#resume-banner');
    await p.evaluate(()=>resumeSavedGame());
    assert.equal(await p.evaluate(()=>Records.pair(game.id).id),old);
    for(let n=0;n<10;n++)await play(p,'pass & play');
    await p.waitForFunction(()=>game.over);
    assert.equal(await p.evaluate(()=>STATS.games),18);
    assert.equal(await p.evaluate(()=>Records.book().baseline.games),17);
    assert.equal(await p.evaluate(()=>Records.pair(game.id).rows.length),1);
    await p.click('#finish-home');await p.click('#open-album');
    const records=await p.evaluate(()=>{
        const pair=Records.totals(Records.get(document.querySelector('#album-select').value));
        return {
            shown:[...document.querySelectorAll('.album-standings .album-count')].map(n=>n.textContent),
            actual:[STATS.wins.Keith+' – '+STATS.wins.Shawn,pair.a+' – '+pair.b]
        };
    });
    assert.deepEqual(records.shown,records.actual,'Keep the all-time record and the selected pair distinct');
    await shot(p,'album-regular');await check(p);await p.click('#album-close');
    await p.click('#play-friend');await p.click('#pass-play');
    await p.fill('#seat1-guest-name','Keith');await p.fill('#seat2-guest-name','Shawn');
    await p.click('#modal-start .btn-start');await p.waitForFunction(()=>game&&game.players.length===2);
    assert.equal(await p.evaluate(()=>!!Records.pair(game.id)),false);
    await p.evaluate(()=>game.endGame());
    assert.equal(await p.evaluate(()=>STATS.games),18);
    assert.equal(await p.locator('#pair-score').isVisible(),false);
    await p.click('#pair-after');assert.equal(await p.isVisible('#pair-classic'),false);
    console.log('One-time local consent · resume, prior totals and same-name guest isolation passed.');
}
run(async b=>{
    const results=await Promise.allSettled([sharing(b),local(b)]);
    for(const r of results)if(r.status==='rejected')console.error(r.reason);
    assert(results.every(r=>r.status==='fulfilled'));
},process.env.CHROME?{channel:'chrome'}:{});
