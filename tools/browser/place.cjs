// Real, reversible keyboard and pointer journeys on the live board. Includes a
// regression for a visible-looking score preview with no rendered text box.
const {run,screen,load,start,staged,assert,shot,audit}=require('./helpers.cjs');
const settle=p=>p.evaluate(async()=>{
    await document.fonts.ready;
    await new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(ok))));
});
async function resize(p,width,height,scale) {
    await p.setViewportSize({width,height});
    await p.evaluate(s=>{
        const e=document.getElementById('type-test');
        e.textContent=s===100?'':'html{font-size:'+s+'%!important}body,body *{font-weight:900!important}';
    },scale);
    await settle(p);
}
async function checkPoints(p,fit=false){
    const info=await p.evaluate(()=>{
        const line=document.querySelector('#score-preview'), range=document.createRange();
        range.selectNodeContents(line);
        const r=range.getBoundingClientRect();
        return [line.innerText,r.width>0&&r.height>0,line.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))];
    });
    assert.match(info[0],/10 points/);
    assert(info[1], 'The point value has no layout box.');
    if(fit)assert(info[2], 'The point value was covered.');
}
async function returned(p,i){
    await settle(p);
    const result=await p.evaluate(()=>{
        const e=document.activeElement,r=e.getBoundingClientRect();
        return [Number(e.dataset.id),game.selection,game.calculateCurrentScore().word,
            e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))];
    });
    assert.deepEqual(result,[i,[13,19,24],'PAW',true]);
    await checkPoints(p);
}
async function journey(b,w,h,scale,touch=false) {
    const p=await screen(b,w,h,{hasTouch:touch,isMobile:touch});
    const key=k=>p.keyboard.press(k);
    const launch=s=>touch?p.tap(s):p.click(s);
    await load(p);await start(p);await staged(p);
    await p.waitForFunction(()=>!document.querySelector('.round-overlay'));
    await p.evaluate(()=>{
        const style=document.createElement('style');style.id='type-test';document.head.append(style);
        game.players[0].score=1048;game.players[1].score=963;
        game.players[0].gems=10;game.players[1].gems=9;
        game.updateUI();
        for(const i of [13,19,24])game.handleTileClick(i);
    });
    await resize(p,w,h,scale);
    const orig=await p.evaluate(()=>JSON.stringify(game.serialize()));
    const layout=await p.getAttribute('#app','data-closer');
    assert(['usual','stack','scores','word'].includes(layout));
    await checkPoints(p,w===682);
    const name='keep-'+w+'-'+scale;
    await shot(p,name);
    if(w===682){
        assert.equal(layout,'word');
        if(process.env.AXE)await audit(p);
    }
    if(layout==='word'){
        await launch('#jump-scores');
        await p.waitForFunction(()=>document.activeElement.matches('#player-list .player-card.active'));
        await shot(p,name+'-scores');
        assert.deepEqual(await p.locator('.player-score').allTextContents(),['1048 points','963 points']);
        await launch('#scores-back');
        await returned(p,24);
    }
    const shortcut=await p.isVisible('#jump-dict');
    if(w===1280)assert(!shortcut,'Do not show the open dictionary twice.');
    if(layout==='stack'){
        assert(!shortcut,'Only one way into the phone dictionary');
        const summary=p.locator('.dict-checker summary');
        assert(await summary.isVisible());
        if(await p.locator('#dict-check-input').isVisible())await launch('.dict-checker summary');
        await launch('.dict-checker summary');
    }else if(shortcut)await launch('#jump-dict');
    else {
        assert(await p.isVisible('#dict-check-input'));
        await launch('#dict-check-input');
    }
    await p.waitForFunction(()=>document.activeElement.id==='dict-check-input');
    await p.keyboard.type('PURR');await key('Enter');
    await p.waitForFunction(()=>document.querySelector('#dict-check-result').textContent.includes('PURR'));
    await settle(p);
    const verdict=await p.evaluate(()=>{
        const answer=document.querySelector('#dict-check-result'),r=answer.querySelector('.dict-result-yes').getBoundingClientRect();
        const box=answer.closest('.grid-panel,.side-panel').getBoundingClientRect();
        const field=document.querySelector('#dict-check-input');
        return {
            field:field.scrollWidth-field.clientWidth,
            missing:Math.max(0,r.bottom-Math.min(innerHeight,box.height?box.bottom:Infinity),Math.max(0,box.top)-r.top)
        };
    });
    assert(verdict.field<=1,name+' lost letters '+JSON.stringify(verdict));
    assert(verdict.missing<=1,name+' clipped the verdict '+JSON.stringify(verdict));
    await shot(p,name+'-dictionary');
    if(shortcut||layout==='stack')await launch('#jump-back');
    else {
        assert(!await p.isVisible('#jump-back'),'The whole board and field share a screen.');
        await key('Escape');
    }
    await returned(p,24);
    await key('ArrowLeft');await key('d');
    const input=p.locator('#dict-check-input');
    await input.evaluate(e=>e.setSelectionRange(1,3,'backward'));
    for(const [width,height,font] of [[1440,900,100],[375,667,150],[682,326,200],[w,h,scale]]){
        await resize(p,width,height,font);
        assert.deepEqual(await input.evaluate(e=>[e===document.activeElement,e.value.toUpperCase(),
            e.selectionStart,e.selectionEnd,e.selectionDirection]),[true,'PURR',1,3,'backward']);
        await checkPoints(p);
    }
    await p.keyboard.down('Escape');await p.keyboard.down('Escape');await p.keyboard.up('Escape');
    await returned(p,23);
    await shot(p,name+'-back');
    assert.equal(await p.evaluate(()=>JSON.stringify(game.serialize())),orig,'Looking up a word must not change the turn');
    await key('Control+Enter');
    await p.waitForFunction(()=>game.players[0].score===1058&&game.turnIndex===1);
    assert.equal(await p.evaluate(()=>game.turns.length),1);
    console.log(name,layout,'· two returns, backward input selection, held Escape, one score');
    await p.context().close();
}
run(async b=>{
    for(const parms of [[682,326,200],[960,467,200],[1280,800,100],[375,667,150,true],[384,180,200],[320,568,200,true]])
        await journey(b,...parms);
});
