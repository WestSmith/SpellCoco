// Check both the meaning of the Home shortcut and the controls' visible bounds.
// Run on the local preview with isolated storage (see README).
const {screen,load,start,staged,shot,run,assert,audit}=require('./helpers.cjs');

const geometry=async (p,label,selector)=>{
    const issues=await p.evaluate(selector=>{
        const issues=[];
        for(const el of document.querySelectorAll(selector)){
            if(!el.offsetWidth||el.closest('details:not([open])>:not(summary)'))continue;
            const box=el.getBoundingClientRect(),what=el.id||el.className||el.tagName;
            if(el.scrollWidth>el.clientWidth+2&&el.type!=='file'&&el.type!=='text')
                issues.push([what,'horizontal overflow',el.scrollWidth-el.clientWidth]);
            if(box.left<-1||box.right>innerWidth+1)issues.push([what,'outside viewport',box.left,box.right]);
            if(el.matches('button,summary,.toggle-switch,.mult-toggle')&&(box.height<43.95||box.width<43.95))
                issues.push([what,'small target',box.width,box.height]);
            if(el.matches('.btn-ability')){
                const range=new Range();
                range.selectNodeContents(el.firstChild);
                if(range.getClientRects().length!==1)issues.push([what,'split label']);
            }
        }
        return issues;
    },selector);
    assert.deepEqual(issues,[],label+' '+JSON.stringify(issues));
};
const setup='.launch-sheet,#setup-panel :is(button,summary,.setting-row,.toggle-switch,.mult-toggle,.shortcut-copy,.lw-tier-row,.moods,.dict-checker-row,.settings-acc,.acc-body)';
async function tabLoop(p,label){
    await p.focus('#home-back');
    const stops=[];
    do{
        await p.keyboard.press('Tab');
        const check=await p.evaluate(()=>{
            const focused=document.activeElement;
            const el=focused.closest('.toggle-switch,.mult-toggle')||focused;
            const box=el.getBoundingClientRect();
            const top=document.elementFromPoint(box.x+box.width/2,box.y+box.height/2);
            return [focused.id||focused.type||focused.tagName,el.contains(top),box.top,box.bottom,top?.className];
        });
        assert(check[1],label+' focus covered '+JSON.stringify(check));
        stops.push(check[0]);
    }while(stops.at(-1)!=='home-back'&&stops.length<70);
    assert.equal(stops.at(-1),'home-back',label+' modal tab loop');
    assert(stops.includes('start-comfort')&&stops.includes('pin-setup'));
}
async function layout(b,w,h,scale){
    const label=`${w}x${h}-${scale}`,p=await screen(b,w,h);
    p.setDefaultTimeout(12000);
    await load(p);
    await p.evaluate(size=>document.documentElement.style.fontSize=size+'%',scale);
    await p.click('#open-setup');
    const check=stage=>geometry(p,label+' '+stage,setup);
    const capture=async stage=>{
        await check(stage);await shot(p,`setup-${stage}-${label}`);
        if(process.env.AXE&&w===375)assert.deepEqual(await audit(p),[]);
    };
    await capture('players');
    if(h>=460){
        const r=await p.locator('.start-row .btn-start').boundingBox();
        assert(r.y+r.height<=h&&r.y>=0,label+' start '+JSON.stringify(r));
    }
    await tabLoop(p,label);
    await p.click('#mode-solo');await capture('moods');
    await p.click('#mode-local');
    for(const id of ['play','mults','long','words']){
        const summary=p.locator('#rules-'+id+'>summary');
        await summary.click();
        if(id==='long'){
            await p.click('[data-preset="custom"]');await p.click('.lw-tier-add-btn');
            await p.locator('#lw-custom-panel').scrollIntoViewIfNeeded();
        }else await p.locator('#rules-'+id).scrollIntoViewIfNeeded();
        await capture(id);
        await summary.click();
    }
    await p.locator('#pin-setup').scrollIntoViewIfNeeded();
    await capture('shortcut');
    await p.click('#pin-setup');await capture('pinned');
    await p.click('#seat1-Shawn');await p.locator('#pin-setup').scrollIntoViewIfNeeded();await capture('update');
    await p.click('#seat1-Keith');
    const primary=await p.locator('.start-row .btn-start').evaluate(e=>getComputedStyle(e).backgroundImage);
    await start(p);await staged(p);
    await p.evaluate(()=>{[13,19,24].forEach(i=>game.handleTileClick(i))});
    assert.equal(await p.locator('#btn-submit').evaluate(e=>getComputedStyle(e).backgroundImage),primary);
    assert.equal(await p.locator('.btn-ability:visible').count(),3);
    const board='.action-zone,.ability-bar,.btn-ability,.coco-row,.coco-row button,.action-zone .action-buttons button';
    await geometry(p,label+' board',board);
    await p.locator('#btn-hint').scrollIntoViewIfNeeded();
    await shot(p,'buttons-'+label);
    await p.evaluate(()=>{game.cocoTimerActive=true;game.timeLeft=21;game.updateTimerDisplay();game.updateUI()});
    assert.equal(await p.locator('.btn-ability:visible').count(),4);
    await geometry(p,label+' clock',board);
    await p.locator('#btn-time').scrollIntoViewIfNeeded();await shot(p,'clock-'+label);
    await p.close();
    console.log(label,'· focus, setup, all rule sections, shortcut, abilities and clock');
}

async function shortcut(b){
    const p=await screen(b,375,667);
    await load(p);
    const stored=()=>p.evaluate(()=>JSON.parse(localStorage.getItem('spellcoco.usual.v1')));
    const save=p.locator('#pin-setup'),remove=p.locator('#unpin-setup');
    const change=async visible=>assert.equal(await save.isVisible(),visible);
    await p.click('#open-setup');await change(true);assert.equal(await remove.isVisible(),false);
    await save.click();await change(false);
    assert.equal(await p.textContent('#pin-note'),'Saved on Home');
    const original=await stored();assert.equal(original.mode,'local');
    assert.match(await p.textContent('#shortcut-state'),/Keith & Shawn · Keith Mode/);
    assert.equal(await p.evaluate(()=>document.activeElement.id),'shortcut-title');
    await p.keyboard.press('Enter');assert.deepEqual(await stored(),original);
    await p.keyboard.press('Tab');
    assert.equal(await p.evaluate(()=>document.activeElement.id),'unpin-setup');
    await p.keyboard.press('Shift+Tab');
    assert.equal(await p.evaluate(()=>document.activeElement.id),'start-comfort');
    await p.click('#rules-play>summary');
    await p.click('#sound-toggle+.toggle-slider');await change(false);
    await p.fill('#cfg-start-gems','7');await change(true);
    assert.match(await p.textContent('#pin-note'),/different/);
    await p.fill('#cfg-start-gems',original.cfg.startGems);await change(false);
    await p.click('#rules-play>summary');
    await p.click('#rules-mults>summary');
    await p.keyboard.press('Tab');
    assert.equal(await p.evaluate(()=>document.activeElement.closest('.mult-toggle')?.dataset.mult),'DL');
    await p.keyboard.press('Space');await change(true);
    await p.keyboard.press('Space');await change(false);
    await p.click('#rules-mults>summary');
    await p.click('#mode-solo');await p.click('#mood-zoomies');await change(true);
    await p.click('#mode-local');await change(false);assert.deepEqual(await stored(),original);
    await p.click('#seat1-Guest');await p.fill('#seat1-guest-name','Ari');await change(true);
    assert.equal(await save.innerText(),'Update');
    await save.click();const updated=await stored();
    assert.equal(updated.cfg.seats[1].guest,'Ari');
    assert.equal(await p.textContent('#pin-note'),'Updated on Home');
    await p.fill('#seat1-guest-name','Bea');await change(true);
    await p.press('#seat1-guest-name','Tab');assert.deepEqual(await stored(),updated);
    await p.click('#home-back');assert.match(await p.textContent('#usual-desc'),/Ari & Shawn/);
    await p.reload();await p.waitForFunction(()=>dictFileLoaded);await p.waitForSelector('#usual');
    await p.click('#open-setup');await p.click('#mode-join');await change(false);
    await p.click('#mode-local');await p.click('#rules-long>summary');await p.click('[data-preset="custom"]');
    await p.fill('.lw-tier-num','16');await save.click();
    const custom=await stored();assert.equal(custom.cfg.customTiers[0].bonus,16);
    await p.click('#home-back');await p.click('#usual');await p.waitForSelector('#grid .tile');
    await p.waitForFunction(()=>game&&!document.querySelector('.round-overlay')&&!!localStorage.getItem('spellcoco.save'));
    assert.equal(await p.evaluate(()=>CONFIG.longWordTiers[0].bonus),16);
    await p.reload();await p.waitForFunction(()=>dictFileLoaded);await p.waitForSelector('#usual');await p.click('#usual');
    await p.waitForSelector('#modal-replace');await p.keyboard.press('Escape');
    await p.click('#open-setup');await p.click('#rules-long>summary');
    await p.fill('.lw-tier-num','22');await p.press('.lw-tier-num','Tab');
    await change(true);assert.deepEqual(await stored(),custom);
    await p.click('#home-back');await p.click('#usual');await p.waitForSelector('#modal-replace');
    assert.equal(await p.evaluate(()=>customTiers[0].bonus),16);
    const unfinished=await p.evaluate(()=>localStorage.getItem('spellcoco.save'));
    await p.keyboard.press('Escape');await p.click('#open-setup');await remove.click();
    assert.equal(await stored(),false);await change(true);
    await p.reload();await p.waitForSelector('#open-setup');
    assert.equal(await p.locator('#usual').isVisible(),false);
    assert.equal(await p.evaluate(()=>localStorage.getItem('spellcoco.save')),unfinished);
    await p.close();console.log('Shortcut · saved, restored, updated, cancelled and removed without changing the unfinished match.');
}

run(async b=>{
    const checks=[[375,667,100],[320,568,100],[390,844,155],[320,568,200],[740,360,100],[1024,768,200],[1280,850,100]];
    const results=[];
    for(let i=0;i<checks.length;i+=3)results.push(...await Promise.allSettled(checks.slice(i,i+3).map(row=>layout(b,...row))));
    results.push(...await Promise.allSettled([shortcut(b)]));
    for(const result of results)if(result.status==='rejected')console.error(result.reason);
    assert(results.every(result=>result.status==='fulfilled'));
});
