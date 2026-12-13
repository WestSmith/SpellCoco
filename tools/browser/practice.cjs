const {assert,screen,load,shot,audit,run,frames}=require('./helpers.cjs');

const tile=(p,id)=>p.locator('#practice-grid .tile').nth(id);
const word=p=>p.locator('#practice-word').textContent();
const focused=p=>p.evaluate(()=>document.activeElement.id);
const snapshot=p=>p.evaluate(()=>({
    saves:Object.entries(localStorage).filter(([k])=>k.startsWith('spellcoco.')).sort(),
    session:Object.entries(sessionStorage).sort(), state:game?.serialize(), config:CONFIG, stats:STATS,
    words:localCustomWords, room:NET.code, connected:NET.connected
}));

// Aim where the letters were when the gesture began. Re-reading each
// centre while moving would follow any layout shifts and mask missed tiles.
const centres=(p,ids)=>p.locator('#practice-grid .tile').evaluateAll((tiles,ids)=>ids.map(id=>{
    const {x,y,width,height}=tiles[id].getBoundingClientRect();
    return {x:x+width/2,y:y+height/2};
}),ids);
async function drag(p,ids) {
    const targets=await centres(p,ids);
    for (const [n,{x,y}] of targets.entries()) {
        await p.mouse.move(x,y,{steps:n ? 8 : 1});
        if (!n) await p.mouse.down();
        assert.deepEqual(await centres(p,ids),targets,'Practice tiles moved during a drag');
    }
    await p.mouse.up();
}
async function touchDrag(p,ids) {
    const session=await p.context().newCDPSession(p);
    try {
        const targets=await centres(p,ids);
        for(const [index,{x,y}] of targets.entries()){
            await session.send('Input.dispatchTouchEvent',{type:index?'touchMove':'touchStart',
                touchPoints:[{x,y,id:1}]});
            assert.deepEqual(await centres(p,ids),targets,'Practice tiles moved during a touch drag');
        }
        await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    } finally {await session.detach();}
}
async function check(browser,width,height,large=false) {
    const p=await screen(browser,width,height);
    await load(p);
    if (large) await p.evaluate(()=>document.documentElement.style.fontSize='200%');
    const open=async()=>{
        await p.click('#open-practice');
        await p.waitForFunction(()=>document.activeElement.closest('#practice-grid')?.id==='practice-grid');
        assert.equal(await tile(p,6).evaluate(t=>t===document.activeElement),true);
        assert.equal(await p.evaluate(()=>document.getElementById('modal-start').inert),true);
    };
    const before=await snapshot(p);
    await open();
    const name='practice-'+width+(large?'-large':'');
    const layout=async()=>p.evaluate(()=>{
        const sheet=document.querySelector('.practice-sheet'), t=document.querySelector('#practice-grid .tile');
        const box=t.getBoundingClientRect();
        return {tile:Math.round(box.width),boardTop:Math.round(box.y),
            overflowX:sheet.scrollWidth-sheet.clientWidth, overflowY:sheet.scrollHeight-sheet.clientHeight,
            bottom:Math.round(document.querySelector('#practice-submit').getBoundingClientRect().bottom)};
    });
    const start=await layout();
    console.log(name,height,start);
    assert(start.tile>=44);assert.equal(start.overflowX,0);
    if (!large) {assert.equal(start.overflowY,0);assert(start.bottom<=height);}
    await shot(p,name);
    if (width===1280 && process.env.AXE) assert.equal((await audit(p)).length,0);
    await p.keyboard.press('Escape');assert.equal(await focused(p),'open-practice');
    await open();await p.click('#practice-skip');assert.equal(await focused(p),'open-practice');
    await open();
    if (width===1280) {
        await p.keyboard.press('Space');assert.equal(await word(p),'P');
        await p.keyboard.press('ArrowRight');await p.keyboard.press('Enter');
        await p.keyboard.press('ArrowDown');await p.keyboard.press('ArrowRight');
        await p.keyboard.press('Space');assert.equal(await word(p),'PUT');
        await p.keyboard.press('Backspace');assert.equal(await word(p),'PU');
        await p.keyboard.press('ArrowLeft');await p.keyboard.press('ArrowLeft');await p.keyboard.press('Enter');
        await p.keyboard.press('ArrowRight');await p.keyboard.press('Enter');assert.equal(await word(p),'PURR');
        await p.keyboard.press('Tab');await p.keyboard.press('Tab');assert.equal(await focused(p),'practice-submit');
        await p.keyboard.press('Enter');assert.equal(await p.locator('#practice-submit').textContent(),'Done');
        await p.keyboard.press('Enter');assert.equal(await focused(p),'open-practice');
        await open();
    }
    if (width<600) {
        await tile(p,6).tap();assert.equal(await word(p),'P');
        await tile(p,6).tap();assert.equal(await word(p),'Your word');
    }
    await tile(p,6).evaluate(t=>t.click());
    await tile(p,24).click();assert.equal(await word(p),'P');
    assert.match(await p.locator('#practice-cue').textContent(),/closer/);
    await p.click('#practice-clear');
    await drag(p,[6,7,13]);assert.equal(await word(p),'PUT');
    assert.equal(await p.locator('#practice-submit').isDisabled(),true);
    if (!large) assert.equal((await layout()).boardTop,start.boardTop);
    await shot(p,name+'-backtrack');
    if (width<600) await tile(p,13).tap();else await tile(p,13).click();
    assert.equal(await word(p),'PU');
    const crystal=()=>tile(p,11).locator('.tile-gem svg path').evaluate(e=>{
        const {width,height}=e.getBoundingClientRect(),style=getComputedStyle(e);
        return [style.fill,style.stroke,width>6&&height>6];
    });
    assert.deepEqual(await crystal(),['rgb(125, 62, 184)','rgb(48, 20, 89)',true]);
    await drag(p,[11,12]);assert.equal(await word(p),'PURR');
    assert.deepEqual(await crystal(),['rgb(255, 195, 125)','rgb(103, 55, 5)',true]);
    assert.match(await p.locator('#practice-score').textContent(),/12 points .* 1\s+treat/);
    if (!large) assert.equal((await layout()).boardTop,start.boardTop);
    await shot(p,name+'-purr');
    await p.click('#practice-submit');assert.match(await p.locator('#practice-cue').textContent(),/Shuffle/);
    await shot(p,name+'-done');
    await p.click('#practice-pet');assert.match(await p.locator('#practice-status').textContent(),/purrs/);
    await p.click('#practice-submit');assert.equal(await focused(p),'open-practice');
    assert.deepEqual(await snapshot(p),before);
    await open();
    if (width<600&&browser.browserType().name()==='chromium') await touchDrag(p,[6,7,11,12]); else await drag(p,[6,7,11,12]);
    assert.equal(await word(p),'PURR');
    await p.keyboard.press('Escape');assert.equal(await focused(p),'open-practice');
    assert.deepEqual(await snapshot(p),before);
    await p.close();
}
run(async browser=>{
    const sizes=[[1280,800],[375,667],[320,568],[390,844],[667,375],[568,320],
        [375,667,true],[320,568,true],[390,844,true],[568,320,true],[667,375,true]];
    await Promise.all(sizes.map(size=>check(browser,...size)));
    assert.equal(frames.length,0);
},process.env.CHROME?{channel:'chrome'}:{});
