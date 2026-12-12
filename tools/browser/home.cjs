const {url,assert,screen,load,shot,run,audit}=require('./helpers.cjs');
async function layout(b,w,h,text=100){
    const p=await screen(b,w,h,{hasTouch:true,isMobile:w<840});
    await load(p);if(text!==100)await p.addStyleTag({content:`html{font-size:${text}%}`});
    async function capture(name) {
        const overflow=await p.evaluate(()=>[...document.querySelectorAll('.modal:not(.hidden) .modal-content, .modal:not(.hidden) button, .modal:not(.hidden) .setting-row')].filter(e=>e.scrollWidth>e.clientWidth+2&&e.clientWidth>0).map(e=>[e.id||e.className,e.scrollWidth-e.clientWidth]));
        assert.deepEqual(overflow,[],w+' '+name);
        await shot(p,`${name}-${w}-${text}`);
    }
    await capture('welcome');
    await p.click('#play-coco');await capture('solo');
    await p.click('#mood-sleepy');await p.click('#home-back');
    await p.click('#play-friend');await capture('friend');
    await p.click('#pass-play');await capture('pass');
    await p.click('#customize');await capture('setup');
    await p.click('#mode-local');await p.click('#seat1-Keith');await p.click('#seat2-Shawn');
    await p.click('#pin-setup');await p.click('#home-back');await capture('usual');
    await p.click('#usual');await p.waitForFunction(()=>game&&!game.over&&!document.querySelector('.round-overlay'));
    assert.deepEqual(await p.evaluate(()=>game.players.map(x=>x.name).sort()),['Keith','Shawn']);
    const save=()=>p.evaluate(()=>localStorage.getItem('spellcoco.save'));
    const initial=await save();assert(initial);
    await p.evaluate(()=>{const ids=findBestWord(game.tiles).ids;ids.forEach(i=>game.handleTileClick(i))});
    await capture('active');
    if(!await p.locator('#dict-check-input').isVisible())await p.locator('.dict-checker summary').click();
    const input=p.locator('#dict-check-input');await input.focus();await input.fill('PURR');
    if(w<840)await p.setViewportSize({width:w,height:Math.max(260,h-275)});
    await input.press('Enter');await input.scrollIntoViewIfNeeded();await capture('dictionary');
    await p.locator('#grid .tile').last().scrollIntoViewIfNeeded();
    const tile=await p.locator('#grid .tile').last().boundingBox();assert(tile.y+tile.height<=Math.max(260,h-275)+1||w>=840);
    await p.setViewportSize({width:w,height:h});await p.reload();await p.waitForFunction(()=>dictFileLoaded);
    await capture('resume');
    if(process.env.AXE&&w===375)await audit(p);
    await p.click('#usual');assert(await p.locator('#modal-replace').isVisible());
    await p.keyboard.press('Escape');assert.equal(await save(),initial);
    await p.click('#resume-banner .btn-submit');await p.waitForFunction(()=>game?.tiles.length===25);
    assert.equal(await p.evaluate(()=>game.id),JSON.parse(initial).state.id);
    await p.close();
}
async function invite(b){
    const host=await screen(b,375,667), guest=await screen(b,375,667);
    await load(host);await host.click('#play-friend');await host.click('#invite-friend');
    await host.waitForFunction(()=>NET.connected);await host.fill('#online-guest-name','Ari');await host.press('#online-guest-name','Tab');
    await host.waitForFunction(()=>NET.myName==='Ari');
    const link=await host.evaluate(()=>buildShareLink());
    assert(link.startsWith(url+'?game='));
    await load(guest,link);
    await guest.waitForFunction(()=>document.getElementById('join-status').innerText.includes('Ari'));
    await shot(guest,'invite');await shot(host,'host');
    if(process.env.AXE)await audit(guest);
    await guest.fill('#join-guest-name','Bea');await guest.press('#join-guest-name','Enter');
    await host.waitForFunction(()=>NET.oppName==='Bea');await guest.waitForFunction(()=>NET.connected&&NET.myName==='Bea');
    await host.click('#modal-start .btn-start');
    for(const page of [host,guest])await page.waitForFunction(()=>game&&NET.rev>=1);
    const info=page=>page.evaluate(()=>[game.id,game.turnIndex,game.players.map(p=>p.name),boardCode(game.tiles)]);
    assert.deepEqual(await info(host),await info(guest));assert.deepEqual((await info(host))[2],['Ari','Bea']);
    await guest.reload();await guest.waitForFunction(()=>game&&NET.connected);assert.deepEqual(await info(host),await info(guest));
    // Return home while the other player moves. The status-only peek must
    // lift this room out of the waiting list without joining or mutating it.
    const turn=(await info(host))[1],active=[host,guest][turn],waiting=[guest,host][turn];
    await load(waiting);
    await active.evaluate(()=>{findBestWord(game.tiles).ids.forEach(id=>game.handleTileClick(id));game.submitWord()});
    await active.waitForFunction(()=>NET.rev>1);
    await waiting.reload();
    await waiting.waitForSelector('#my-games .mg-mine');
    await shot(waiting,'your-turn');
    if(process.env.AXE)await audit(waiting);
    const remove=await waiting.locator('#my-games .mg-mine .mg-x').boundingBox();
    assert(remove.width>=44&&remove.height>=44);
    await waiting.click('#my-games .mg-mine .mg-join');
    await waiting.waitForFunction(()=>game&&game.myTurn&&NET.connected);
    assert.deepEqual(await info(host),await info(guest));
    await host.close();await guest.close();
}
run(async b=>{
    if(!process.env.INVITE_ONLY)await Promise.all([[375,667],[320,568],[1280,800],[740,360],[390,844,155]].map(args=>layout(b,...args)));
    await invite(b);
});
