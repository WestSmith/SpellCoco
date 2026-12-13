// Two occupied seats on the local relay, a real board, no production data.
const {run,assert,shot,frames,audit}=require('./helpers.cjs');
const duel=require('./duel.cjs');
const tile=id=>'#grid .tile[data-id="'+id+'"]';
const points=()=>frames.filter(m=>m.type==='point');
const state=p=>p.evaluate(()=>({
    selection:[...game.selection],board:boardCode(game.tiles),turn:game.turnIndex,
    scores:game.players.map(p=>[p.score,p.gems]),revision:NET.rev,log:game.turns.length
}));
const ready=p=>p.waitForSelector('#point-button',{state:'visible'});
const noMark=p=>p.waitForSelector('#tile-point',{state:'detached'});
const tagged=async(p,id)=>{
    await p.waitForSelector(tile(id)+' #tile-point');
    assert.equal(await p.locator('#tile-point').count(),1);
    assert.equal(await p.locator('#grid > .tile').count(),25);
};
run(async b=>{
    const {watch,player,both}=await duel(b);
    await ready(watch);
    await both(p=>p.evaluate(()=>{
        cocoSayReset();
        // Keep even disposable join codes out of the comparison images.
        document.querySelector('#ingame-room-code').textContent='PRACTICE-ONLY';
    }));
    assert(await watch.isHidden('#btn-shuffle'));
    assert(await watch.isHidden('#btn-swap'));
    assert(await watch.isHidden('#btn-hint'));
    assert(await player.isVisible('#btn-shuffle'));
    const before=await both(state),start=frames.length;
    await shot(watch,'waiting');
    await watch.click(tile(5));
    assert.match(await watch.innerText('#point-live'),/Only Keith/);
    assert.equal(points().length,0);
    assert.deepEqual(await both(state),before);
    assert(!frames.slice(start).some(m=>m.type==='livesel'||m.op==='move'));
    await watch.focus('#point-button');await watch.keyboard.press('Enter');
    assert(await watch.locator('#grid .tile:focus').count());
    await watch.keyboard.press('Escape');
    assert(await watch.locator('#point-button:focus').count());
    assert.equal(points().length,0);
    // A suggestion can arrive while the player is spelling.
    await player.click(tile(6));await player.click(tile(7));
    await watch.waitForFunction(()=>game.selection.join(',')==='6,7');
    const partial=await both(state);
    await player.focus(tile(7));
    await watch.click('#point-button');
    await shot(watch,'choosing-a-tile');
    await watch.click(tile(12));
    await both(p=>tagged(p,12));
    assert.equal(points().length,1);
    assert.deepEqual(Object.keys(points()[0]).sort(),['gid','id','r','rev','t','type']);
    assert.deepEqual(await both(state),partial);
    assert(await player.locator(tile(7)+':focus').count());
    assert.match(await player.innerText('#point-live'),/Shawn pointed to T, row 3, column 3/);
    await shot(player,'suggestion-in-play');await shot(watch,'shared-paw');
    await player.click(tile(12));
    await watch.waitForFunction(()=>game.selection.join(',')==='6,7,12');
    await both(p=>tagged(p,12));
    assert.equal(await watch.innerText('#score-preview'),'✓ Valid here');
    await shot(watch,'valid-shared');
    const partialCount=points().length;
    await both(noMark);
    assert.equal(points().length,partialCount);
    await player.evaluate(m=>{
        for(const bad of [{rev:m.rev-1},{gid:'OtherBoard'},{id:25},{t:1-m.t},{r:m.r+1},{extra:'ignored'}]){
            asyncOnData({...m,...bad});
            if(document.getElementById('tile-point'))throw new Error('stale pointer displayed');
        }
    },points()[0]);
    // Opt-out disarms the other seat. Neither user loses access to the game.
    await watch.click('#point-button');
    await player.click('#net-pill');await player.waitForSelector('#room-pointers');
    await shot(player,'pointer-choice');
    if(process.env.AXE)await audit(player);
    await player.uncheck('#point-preference');
    await watch.waitForSelector('#point-button',{state:'hidden'});
    assert(!(await watch.locator('#app.pointing').count()));
    await watch.click(tile(17));
    assert.equal(points().length,1);
    await player.evaluate(m=>asyncOnData(m),points()[0]);
    assert.equal(await player.locator('#tile-point').count(),0);
    await player.check('#point-preference');await player.keyboard.press('Escape');
    await ready(watch);
    // Keyboard activation with no pointer, followed by a real turn change.
    await watch.focus('#point-button');await watch.keyboard.press('Space');
    await watch.focus(tile(17));await watch.keyboard.press('Space');
    await both(p=>tagged(p,17));
    assert.equal(points().length,2);
    await player.click('#btn-submit');
    await both(p=>p.waitForFunction(()=>game.turns.length===1&&!NET.pendingMove));
    await both(noMark);await ready(player);
    assert(await watch.isVisible('#btn-submit')&&await watch.isHidden('#point-tools'));
    await both(p=>p.waitForFunction(()=>!document.querySelector('.round-overlay')));
    await player.click('#point-button');await player.click(tile(8));
    await both(p=>tagged(p,8));
    assert.equal(points().length,3);
    await watch.context().close();
    await player.waitForFunction(()=>NET.oppPresent===false);
    assert(await player.isHidden('#point-button'));
    assert.equal(await player.locator('#tile-point').count(),0);
    await player.context().close();
});
