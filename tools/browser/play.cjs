const {assert,screen,load,start,staged,shot,audit,run} = require('./helpers.cjs');
const at=(p,id)=>p.locator('#grid .tile').nth(id);
const sel=p=>p.evaluate(()=>game.selection);
const focus=p=>p.evaluate(()=>document.activeElement.id);
async function drag(p,ids) {
    for (const [n,id] of ids.entries()) {
        const {x,y,width,height}=await at(p,id).boundingBox();
        await p.mouse.move(x+width/2,y+height/2,{steps:n?6:1});
        if (!n) await p.mouse.down();
    }
    await p.mouse.up();
}
async function check(b,w,h) {
    const p=await screen(b,w,h);
    await load(p); await shot(p,'home-'+w);
    await p.keyboard.press('Tab');
    assert(await p.evaluate(()=>document.activeElement.closest('#modal-start')!==null && document.getElementById('app').inert));
    if (w===1280 && process.env.AXE) await audit(p);
    await start(p);await staged(p);
    const submit=()=>p.locator('#btn-submit').boundingBox();
    const first=await submit();
    if (w<600) {
        await at(p,13).tap();assert.deepEqual(await sel(p),[13]);
        await at(p,13).tap();assert.deepEqual(await sel(p),[]);
    }
    await at(p,13).click();
    assert.deepEqual(await sel(p),[13]);
    assert.equal(await p.locator('#score-preview').innerText(),'');
    await shot(p,'first-'+w);
    await p.evaluate(()=>scrollTo(0,0));assert.deepEqual(await submit(),first);
    await at(p,19).click();await at(p,24).click();
    assert.match(await p.locator('#score-preview').innerText(),/10 points/);
    await shot(p,'word-'+w);
    console.log(w,h,first,'tile',(await at(p,0).boundingBox()).width);
    await p.evaluate(()=>scrollTo(0,0));assert.deepEqual(await submit(),first);
    assert(first.y+first.height<=h);
    assert.deepEqual(await p.evaluate(()=>document.getAnimations().map(a=>a.animationName)),[]);
    if(w===1280&&process.env.AXE) await audit(p);
    await p.click('#btn-clear'); await drag(p,[13,19,24]);assert.deepEqual(await sel(p),[13,19,24]);
    await p.click('#btn-clear');
    await at(p,0).evaluate(t=>t.click());assert.deepEqual(await sel(p),[0]); // assistive activation
    await at(p,0).focus();await p.keyboard.press('ArrowRight');await p.keyboard.press('Space');
    assert.deepEqual(await sel(p),[0,1]);
    await p.keyboard.press('Backspace');assert.deepEqual(await sel(p),[0]);
    await p.keyboard.press('Escape');assert.deepEqual(await sel(p),[]);
    await p.click('#btn-shuffle');await p.keyboard.press('Shift+Tab');
    assert(await p.evaluate(()=>document.getElementById('modal-shuffle-confirm').contains(document.activeElement)));
    await p.keyboard.press('Escape');assert.equal(await focus(p),'btn-shuffle');
    await p.click('#btn-comfort');await p.check('#comfort-numbers');await p.check('#comfort-contrast');
    await p.selectOption('#comfort-speech','1.75');await p.uncheck('#comfort-sound');await shot(p,'comfort-'+w);
    await p.keyboard.press('Escape');assert.equal(await focus(p),'btn-comfort');
    await p.evaluate(()=>scrollTo(0,0));await drag(p,[13,19,24]);
    assert.equal(await at(p,13).getAttribute('data-path'),'1');
    await shot(p,'contrast-'+w);
    await p.click('#btn-submit');await p.waitForFunction(()=>!document.querySelector('.round-overlay'));
    await p.evaluate(()=>scrollTo(0,0));assert.deepEqual(await submit(),first);
    await p.click('#btn-replay');assert(await p.evaluate(()=>!REPLAY.playing));
    await p.keyboard.press('ArrowRight');assert.match(await p.locator('#replay-caption').textContent(),/^P…/);
    await p.keyboard.press('Escape');assert.equal(await focus(p),'btn-replay');
    // The score can arrive just after Replay closes. Use the visible
    // message, then open the scorecard beneath it with an ordinary tap.
    const message=p.locator('#coco-bubble:not(.hidden)');
    await message.waitFor({state:'visible'});
    assert.match(await message.getAttribute('aria-label'),/PAW \+10 pts/);
    if(w<600)await message.tap();
    else await message.click();
    assert(!await p.isVisible('#coco-bubble'),'One tap should uncover the scorecards');
    await p.locator('.player-card').first().click();await p.click('#history-body .definable');
    assert(await p.locator('#modal-define').isVisible());await p.keyboard.press('Escape');
    assert(await p.evaluate(()=>document.activeElement.classList.contains('definable')));
    await p.keyboard.press('Escape');assert(await p.evaluate(()=>document.activeElement.classList.contains('player-card')));
    await p.reload();await p.waitForFunction(()=>dictFileLoaded);assert(await p.evaluate(()=>document.body.classList.contains('number-path')&&Comfort.speech()===1.75&&!soundEnabled));
    await p.close();
}
run(b=>Promise.all([[1280,800],[375,667],[320,568],[390,844]].map(([w,h])=>check(b,w,h))),process.env.CHROME?{channel:'chrome'}:{});
