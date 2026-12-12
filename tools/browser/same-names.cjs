// Two independent households choose the same two built-in profiles and
// explicitly keep both the pair album and the original totals. Loopback only.
const {run,screen,load,assert,shot,frames}=require('./helpers.cjs');
const {play}=require('./matches.cjs');
const each=(pages,fn)=>Promise.all(pages.map(fn));
async function household(b,base){
    const pages=await Promise.all([screen(b),screen(b,375,667)]);
    const [host,other]=pages;
    await each(pages,async p=>{
        await load(p);
        await p.evaluate(n=>{
            STATS={games:n,wins:{Keith:n,Shawn:0},draws:0,wc:{}};
            lsSet('spellcoco.stats',STATS);
        },base);
        await p.click('#open-setup');
    });
    await host.click('#mode-host');
    await host.waitForFunction(()=>NET.connected&&NET.myName==='Shawn');
    await other.click('#mode-join');
    await other.click('#join-Keith');
    await other.fill('#join-code',await host.evaluate(()=>NET.code));
    await other.press('#join-code','Enter');
    await host.waitForFunction(()=>NET.oppName==='Keith');
    await other.waitForFunction(()=>NET.oppName==='Shawn');
    await each(pages,async p=>{
        await p.click('#pair-lobby');
        await p.click('#pair-other');
        await p.waitForSelector('#pair-history');
        assert(!await p.isChecked('#pair-history'));
        assert(!await p.isChecked('#pair-classic'));
        await p.check('#pair-classic');
    });
    if(base)await shot(other,'regular-pair');
    await each(pages,p=>p.check('#pair-history'));
    await each(pages,p=>p.waitForFunction(()=>Partners.linked()?.classic));
    const ids=await each(pages,p=>p.evaluate(()=>Partners.linked().id));
    assert.equal(ids[0],ids[1]);
    await each(pages,p=>p.click('#pair-close'));
    await host.click('#modal-start .btn-start');
    await each(pages,p=>p.waitForFunction(()=>game&&Records.regular(game.id)));
    return {id:ids[0],pages,base};
}
async function finish({pages,base,id}){
    for(let n=0;n<10;n++){
        const me=await pages[0].evaluate(()=>game.myTurn?0:1);
        await play(pages[me],'same names',pages[1-me]);
        await each(pages,p=>p.waitForFunction(count=>game.turns.length===count&&!NET.pendingMove,n+1));
    }
    await each(pages,p=>p.waitForFunction(n=>STATS.games===n+1&&Records.pair(game.id)?.rows.length===1,base));
    const rows=await each(pages,p=>p.evaluate(()=>Records.scores(Records.pair(game.id))));
    assert.deepEqual(rows[0],rows[1]);
    for(const p of pages)assert.deepEqual(await p.evaluate(()=>Records.pairs().map(r=>r.id)),[id]);
    return rows[0][0][0];
}
const snapshots=pages=>each(pages,p=>p.evaluate(()=>['stats','history.v1','bindings.v1'].map(k=>localStorage.getItem('spellcoco.'+k))));
run(async b=>{
    const original=await household(b,17);
    const one=await finish(original),before=await snapshots(original.pages);
    const second=await household(b,0);
    assert.notEqual(original.id,second.id);
    const two=await finish(second);
    assert.notEqual(one,two);
    assert.deepEqual(await snapshots(original.pages),before);
    assert(!frames.some(m=>m.type==='stats'||m.type==='customs'));
    console.log('Four profiles, two rooms, matching names. Original totals 17 → 18, second pair 0 → 1. No cross-pair changes.');
});
