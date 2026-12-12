const {run,screen,start,load,staged,assert,shot,audit}=require('./helpers.cjs');
const getFocus=p=>p.evaluate(()=>document.activeElement.id||document.activeElement.dataset.id||document.activeElement.tagName);
const target=(p,i)=>p.locator('#grid .tile').nth(i);
async function reachable(p,i){
    const rect=await p.evaluate(()=>{
        const a=document.activeElement,r=a.getBoundingClientRect();
        return [a.dataset.id,r.top,r.bottom,r.left,r.right,innerWidth,innerHeight];
    });
    const [id,t,b,l,r,w,h]=rect;
    assert.equal(Number(id),i);
    assert(t>=-1&&l>=-1&&b<=h+1&&r<=w+1,'off screen '+rect.join(' '));
}
async function board(b,w,h,scale=100){
    const p=await screen(b,w,h);
    await load(p);await start(p);await staged(p);
    await p.evaluate(size=>document.documentElement.style.fontSize=size+'%',scale);
    await p.waitForFunction(()=>!document.querySelector('.round-overlay'));
    const key=k=>p.keyboard.press(k);
    await target(p,0).focus();
    for(const [k,id] of [['ArrowDown',5],['ArrowDown',10],['ArrowDown',15],['ArrowDown',20],['End',24],['Home',20]]){
        await key(k);await reachable(p,id);
    }
    await p.focus('#btn-swap');await key('Enter');
    assert.equal(await p.evaluate(()=>game.pendingSwap),true);
    await reachable(p,20);
    await key('Escape');assert.equal(await p.evaluate(()=>game.pendingSwap),false);
    await key('Space');await p.focus('#btn-clear');await key('Enter');
    assert.deepEqual(await p.evaluate(()=>game.selection),[]);
    await reachable(p,20);
    await target(p,13).focus();
    for(const k of ['Space','ArrowRight','ArrowDown','Enter','ArrowDown','Space'])await key(k);
    assert.deepEqual(await p.evaluate(()=>game.selection),[13,19,24]);
    assert.equal(await p.evaluate(()=>game.calculateCurrentScore().score),10);
    if(w===375){await p.focus('#btn-submit');await key('Enter')}
    else await key('Control+Enter');
    assert.equal(await p.evaluate(()=>game.players[0].score),10);
    assert.notEqual(await getFocus(p),'BODY');
    await p.waitForFunction(()=>!document.querySelector('.round-overlay'));
    // Render a real multi-line score event with every optional line present.
    await p.evaluate(()=>{
        cocoSayReset();FX.overlayUntil=FX.loungeUntil=0;
        cocoSay('HEFTIER → +47 pts',false,'keyboard');
        cocoSay('Long word! +15 bonus included',false,'keyboard');
        cocoSay('Best possible: 55 pts',false,'keyboard');
        cocoSay('With a swap: 78 pts was possible',false,'keyboard');
        _cocoPump();
    });
    await p.waitForSelector('#coco-bubble');
    await p.focus('#coco-bubble');await shot(p,'bubble-'+w+'-'+scale);
    const box=await p.locator('#coco-bubble').boundingBox();
    assert(box.y>=0&&box.y+box.height<=h+1,JSON.stringify(box));
    assert.match(await p.locator('#coco-bubble').getAttribute('aria-label'),/HEFTIER/);
    assert.equal(await p.evaluate(()=>COCO_SAY.hideTimer),null);
    await p.evaluate(()=>{COCO_SAY.openAt=Date.now()-30000;cocoSpeak('Another moment.');_cocoPump()});
    assert.equal(await getFocus(p),'coco-bubble');
    assert.match(await p.innerText('#coco-bubble'),/HEFTIER/);
    await key('Escape');
    assert.equal(await p.evaluate(()=>!!document.activeElement.closest('#grid')),true);
    console.log(w,h,scale,'Focus, keyboard submission, speech and dismissal passed.');
    await p.close();
}
async function resized(b){
    const p=await screen(b,320,568);
    await load(p);await p.evaluate(()=>document.documentElement.style.fontSize='200%');
    for(const id of ['#open-album','#open-setup','#pair-lobby']){
        await p.click(id);
        const selector=id==='#open-album'?'#modal-album':id==='#open-setup'?'#modal-start':'#modal-partners';
        const diff=await p.locator(selector+' .modal-content').evaluate(e=>e.scrollWidth-e.clientWidth);
        assert(diff<=1,id+' overflows by '+diff);
        if(id!=='#open-setup'){
            await shot(p,id.slice(1)+'-large');if(process.env.AXE)assert.equal((await audit(p)).length,0);
            await p.keyboard.press('Escape');
        }
    }
    console.log('Large type · no horizontal scroll on history, setup and consent');
}
run(async b=>{
    const results=await Promise.allSettled([board(b,320,568),board(b,375,667,155),board(b,568,320),board(b,1280,800,200),resized(b)]);
    for(const r of results)if(r.status==='rejected')console.error(r.reason);
    assert(results.every(r=>r.status==='fulfilled'));
},process.env.CHROME?{channel:'chrome'}:{});
