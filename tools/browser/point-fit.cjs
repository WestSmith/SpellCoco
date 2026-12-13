const {run,assert,shot,audit}=require('./helpers.cjs');
const duel=require('./duel.cjs');
const tile=id=>'#grid .tile[data-id="'+id+'"]';
const ready=async p=>p.evaluate(async()=>{
    await document.fonts.ready;
    for(let i=0;i<6;i++)await new Promise(requestAnimationFrame);
});
const fit=async p=>{
    await ready(p);
    const errors=await p.evaluate(()=>{
        const selectors=['#point-tools','#point-button','#point-label','#point-desc','#point-hint','#btn-coco',
            '#word-area','.room-people','#room-pointers','.player-name','.player-score','#grid .tile'];
        return selectors.filter(s=>[...document.querySelectorAll(s)].some(e=>{
            const r=e.getBoundingClientRect();
            return r.width&&(r.left<-1||r.right>innerWidth+1||e.scrollWidth>e.clientWidth+2);
        }));
    });
    assert.deepEqual(errors,[]);
};
run(async b=>{
    const {watch,player,both}=await duel(b,390,844);
    await watch.waitForSelector('#point-button');
    await both(p=>p.evaluate(()=>{
        cocoSayReset();
        document.querySelector('#ingame-room-code').textContent='PRACTICE-ONLY';
    }));
    const measure=p=>p.evaluate(()=>[game.turnIndex,game.selection.join(','),...game.players.map(p=>p.gems),NET.rev]);
    const before=await both(measure);
    await fit(watch);
    await shot(watch,'watching-phone',true);
    await watch.tap(tile(3));
    assert.match(await watch.innerText('#point-live'),/Only Keith/);
    await watch.tap('#point-button');
    assert(await watch.isVisible('#point-hint'));
    await watch.tap(tile(5));
    await both(p=>p.waitForSelector(tile(5)+' #tile-point'));
    assert.deepEqual(await both(measure),before);
    await shot(player,'marked-phone');
    await both(p=>p.waitForSelector('#tile-point',{state:'detached'}));
    // A handoff, covered tab or changed board cannot carry an old aim.
    await watch.tap('#point-button');
    await watch.evaluate(()=>window.dispatchEvent(new Event('blur')));
    assert(await watch.isHidden('#point-hint'));
    await watch.evaluate(()=>{game.currentPlayer.name='Alexandria Rae';quietUI()});
    for(const [width,height,size] of [[320,568,32],[390,844,24],[840,482,32],
        [1360,635,24],[1910,945,24],[1453,885,16]]){
        await watch.setViewportSize({width,height});
        const reader=await watch.addStyleTag({content:'html{font-size:'+size+'px!important}body *{font-weight:800!important}'});
        await watch.evaluate(()=>scrollTo(0,0));
        await fit(watch);
        await shot(watch,'watch-fit-'+width,true);
        await watch.tap('#point-button');await fit(watch);
        if(width===1360)await shot(watch,'choosing-large');
        await watch.keyboard.press('Escape');
        assert(await watch.isHidden('#point-hint'));
        await reader.evaluate(el=>el.remove());
    }
    await watch.click('#net-pill');await fit(watch);
    if(process.env.AXE)await audit(watch);
    await both(p=>p.context().close());
});
