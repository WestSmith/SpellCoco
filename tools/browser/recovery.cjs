// Real browser tabs and a loopback Room. Interrupt a user's paid swap before
// the frame reaches the server, then reload from the persistent outbox.
const {assert,url,screen,load,start,shot,run,errors}=require('./helpers.cjs');
const ready=p=>p.waitForFunction(()=>game?.tiles.length===25&&!document.querySelector('.round-overlay'));
const saved=p=>p.evaluate(()=>localStorage.getItem('spellcoco.save'));
const view=p=>p.evaluate(()=>({
    id:game.id,board:boardCode(game.tiles),turn:game.turnIndex,gems:game.currentPlayer.gems,
    refundable:!!document.querySelector('#btn-undo-swap').offsetParent,steps:game.turnLog.steps.map(s=>s.k)
}));
async function resume(p){
    await load(p);
    await p.click('#resume-banner .btn-submit');
    await ready(p);
}
async function swap(p,letter){
    await p.click('#btn-swap');await p.locator('#grid .tile').first().click();
    await p.waitForSelector('#swap-options .swap-tile');
    await p.waitForTimeout(450); // anti-double-tap interval
    await p.locator('#swap-options .swap-tile').filter({hasText:letter}).click();
}
const replacement=before=>before.board[0]==='Z'?'X':'Z';
const paid=(before,letter)=>({...before,board:letter+before.board.slice(1),gems:before.gems-3,steps:['swap'],refundable:true});
const refunded=before=>({...before,steps:['swap','undo']});

async function local(b){
    const p=await screen(b,375,667);
    await load(p);await start(p);
    const before=await view(p),target=replacement(before);
    await swap(p,target);
    for(let i=0;i<2;i++){await resume(p);assert.deepEqual(await view(p),paid(before,target))}
    await shot(p,'recovered-swap');
    await p.tap('#btn-undo-swap');await resume(p);
    assert.deepEqual(await view(p),refunded(before));
    assert.equal(await p.evaluate(()=>game.applyUndoSwap()),false);
    console.log('Two local reloads · one exact refund · third reload held');

    const second=await p.context().newPage();
    second.on('pageerror',e=>errors.push(e.message));second.setDefaultTimeout(8000);
    await resume(second);
    await swap(second,target);
    const newer=await saved(second);
    await p.tap('#btn-hint');
    assert.equal(await p.evaluate(()=>game._staleSave),true);
    assert.equal(await saved(p),newer);
    await p.evaluate(()=>game.endGame());
    assert.equal(await saved(p),newer);
    assert.match(await p.innerText('#pair-warning'),/not recorded/);
    await p.click('#btn-rematch');await p.waitForSelector('#modal-replace');
    await p.keyboard.press('Escape');
    assert.equal(await saved(p),newer);
    await second.click('#btn-undo-swap');await resume(second);
    assert.equal((await view(second)).gems,before.gems);
    assert.equal((await view(second)).board,before.board);
    await second.close();
    console.log('A stale tab could not replace or erase the newer turn or spend its refund');

    await p.evaluate(()=>localStorage.setItem('spellcoco.save','{unreadable'));
    await load(p);await p.click('#open-setup');await p.click('#modal-start .btn-start');
    await p.waitForSelector('#modal-replace');
    assert.match(await p.textContent('#replace-text'),/couldn’t be read/);
    await p.keyboard.press('Escape');assert.equal(await saved(p),'{unreadable');
    await p.click('#modal-start .btn-start');
    await p.evaluate(()=>localStorage.setItem('spellcoco.save','a newer copy'));
    await p.click('#replace-ok');assert.equal(await saved(p),'a newer copy');
    console.log('Unreadable saves protected, confirmation invalidated by a competing write');
    await p.close();
}

async function online(b){
    const a=await screen(b),z=await screen(b,390,844),pages=[a,z];
    await load(a);await a.click('#play-friend');await a.click('#invite-friend');
    await a.waitForFunction(()=>NET.connected);
    await a.fill('#online-guest-name','Ari');await a.press('#online-guest-name','Tab');
    await a.waitForFunction(()=>NET.myName==='Ari');
    const link=await a.evaluate(()=>buildShareLink());assert(link.startsWith(url+'?game='));
    await load(z,link);await z.waitForFunction(()=>document.querySelector('#join-status').innerText.includes('Ari'));
    await z.fill('#join-guest-name','Bea');await z.press('#join-guest-name','Enter');
    await a.waitForFunction(()=>NET.oppName==='Bea');await a.click('#modal-start .btn-start');
    async function sync(rev){
        await Promise.all(pages.map(p=>p.waitForFunction(n=>game&&NET.connected&&NET.rev>=n&&!NET.pendingMove&&!NET.pendingStart,rev)));
        await Promise.all(pages.map(ready));
        const both=await Promise.all(pages.map(view));
        const shared=both.map(({refundable,...s})=>s);
        assert.deepEqual(shared[0],shared[1]);
        assert.equal(both[1-both[0].turn].refundable,false);
        return both[both[0].turn];
    }
    const before=await sync(1),active=pages[before.turn],target=replacement(before);
    await active.evaluate(()=>{
        const ws=NET.ws,send=ws.send.bind(ws);
        ws.send=raw=>{
            const m=JSON.parse(raw);
            if(m.op==='move'&&m.state?.undoV1){
                sessionStorage.setItem('testDropped',m.state.id);
                ws.close();return;
            }
            send(raw);
        };
    });
    await swap(active,target);
    assert.equal(await active.evaluate(()=>sessionStorage.getItem('testDropped')),before.id);
    await load(active,link);
    assert.deepEqual(await sync(2),paid(before,target));
    await active.reload();assert.deepEqual(await sync(2),paid(before,target));
    await active.click('#btn-undo-swap');assert.deepEqual(await sync(3),refunded(before));
    await active.reload();assert.deepEqual(await sync(3),refunded(before));
    console.log('Lost swap frame recovered from outbox · refund once · same board and balances in both browsers');
}
run(b=>Promise.all([local(b),online(b)]),process.env.CHROME?{channel:'chrome'}:{});
