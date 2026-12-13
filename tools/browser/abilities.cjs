// Replacing a tile or confirming a board change must work with larger
// type, including when the final row can be reached only by scrolling.
const {assert,screen,load,start,staged,shot,audit,run}=require('./helpers.cjs');
const cases=[[1280,800],[390,844],[320,568],[320,568,200],[568,320,200],[375,667,24]];

async function check(page,which,key) {
    const box=page.locator('#modal-'+which);
    await box.waitFor();
    await page.evaluate(()=>document.fonts.ready);
    const errors=await box.evaluate(modal=>{
        const failures=[],r=modal.getBoundingClientRect();
        for(const e of modal.querySelectorAll('.modal-content,h3,p,button')){
            const b=e.getBoundingClientRect();
            if(b.right>r.right||b.left<r.left||e.scrollWidth>e.clientWidth+2)failures.push('Width '+e.innerText);
            if(e.matches('button')&&(b.width<43.9||b.height<43.9))failures.push('Target '+e.innerText);
        }
        return failures;
    });
    assert.deepEqual(errors,[],key+' '+which+' '+errors.join(', '));
    await shot(page,which+'-'+key);
    if(process.env.AXE&&key==='1280-100')await audit(page);
    return box;
}
run(async browser=>{
    const p=await screen(browser);
    await load(p);await start(p);await staged(p);
    await p.evaluate(()=>{game.currentPlayer.gems=10;game.updateUI()});
    const key=name=>p.keyboard.press(name);
    const before=await p.evaluate(()=>JSON.stringify(game.serialize()));
    for(const [width,height,scale=100] of cases){
        const id=width+'-'+scale;
        await p.setViewportSize({width,height});
        const style=await p.addStyleTag({content:scale===24?
            'html,body *{font-size:24px!important;font-weight:800!important;letter-spacing:.035em!important;line-height:1.35!important}':
            'html{font-size:'+scale+'%!important}body *{font-weight:800!important}'});
        for(const [action,label] of [['shuffle','Shuffle 1 treat'],['zoomies','Zoomies! 4 treats']]){
            await p.locator('#btn-'+action).click();
            const box=await check(p,action+'-confirm',id);
            assert.equal(await box.getByRole('button',{name:label,exact:true}).count(),1);
            assert.equal(await box.locator('button:focus').innerText(),'Cancel');
            await key('Escape');
            assert.equal(await p.evaluate(()=>document.activeElement.id),'btn-'+action);
        }
        await p.click('#btn-swap');
        await p.locator('#grid .tile').first().click();
        const picker=await check(p,'swap',id);
        assert.equal(await picker.locator('.swap-tile').count(),26);
        assert.equal(await picker.locator('#swap-original').innerText(),'T');
        assert.equal(await picker.locator('#swap-price').innerText(),'3');
        assert.equal(await picker.locator('button:focus').innerText(),'A');
        await key('Shift+Tab');await key('Shift+Tab');
        assert.equal(await picker.locator('button:focus').innerText(),'Z');
        assert(await picker.locator('button:focus').evaluate(e=>{
            const b=e.getBoundingClientRect();
            return e.contains(document.elementFromPoint(b.left+b.width/2,b.top+b.height/2));
        }),'Last letter cannot be reached');
        await key('Escape');
        assert.equal(await p.evaluate(()=>JSON.stringify(game.serialize())),before,'Cancel changed play or spending');
        await style.evaluate(s=>s.remove());
        console.log(id,'Shuffle, Zoomies, all 26 letters, costs, cancellation and focus passed');
    }
    await p.context().close();
});
