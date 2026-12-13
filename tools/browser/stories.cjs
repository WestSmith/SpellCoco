// The supplied example is a test fixture. Reproduce the two draws of the
// refill, then complete the last round normally. Nothing is installed in play.
const {run,screen,start,load,staged,assert,shot,audit} = require('./helpers.cjs');

async function fixture(p){
    await load(p);await start(p);await staged(p);
    await p.evaluate(()=>{
        const fill=game.refillBoard,gems=game.replenishGems;
        game.refillBoard=function(ids){
            const draws=Array.from('ZDO',ch=>(LETTER_BAG.indexOf(ch)+.25)/LETTER_BAG.length),old=Math.random;
            try {Math.random=()=>draws.shift();fill.call(this,ids)}
            finally {Math.random=old;game.refillBoard=fill}
        };
        game.replenishGems=function(){
            let i=16;
            const old=Math.random;
            try {Math.random=()=>i--===5?0:.999;gems.call(this)}
            finally {Math.random=old;game.replenishGems=gems}
        };
    });
    for(const ids of [[13,19,24],[5,6,7,12,13,18,17],[0,1],[22,23]]){
        for(const id of ids)await p.locator('#grid .tile').nth(id).click();
        if(ids.length===7)assert.deepEqual(await p.evaluate(()=>{const q=game.calculateCurrentScore();return [q.word,q.score,q.gemCount]}),['QUIZZER',87,2]);
        assert.equal(await p.evaluate(()=>Picks.choose(game)),null);
        await p.click('#btn-submit');
    }
    await p.waitForSelector('#pick-offer');
    assert.equal(await p.locator('#pick-pair').textContent(),'PAW → QUIZZER');
}
async function geometry(p,label){
    const info=await p.evaluate(()=>{
        const el=s=>document.querySelector(s), sheet=el('#story-sheet'), rect=s=>el(s).getBoundingClientRect();
        return {sheet:Math.round(rect('#story-sheet').height),overflow:sheet.scrollWidth-sheet.clientWidth,
            scroll:sheet.scrollHeight-sheet.clientHeight,board:Math.round(rect('#pick-board').y), bottom:Math.round(rect('#pick-save').bottom)};
    });
    console.log(label,info);
    assert(info.overflow<=1);
    if([320,375,390,667].includes(p.viewportSize().width)){
        const layout=await p.evaluate(()=>{
            const sheet=document.querySelector('#story-sheet').getBoundingClientRect();
            return ['#pick-share','#pick-close','#pick-save','#pick-compare','#pick-paw'].filter(s=>{
                const node=document.querySelector(s),r=node.getBoundingClientRect();
                return r.height<44||r.bottom>sheet.bottom+1||r.top<sheet.top-1||
                    !node.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
            });
        });
        assert.deepEqual(layout,[],label+' controls should all be on screen');
    }
    return info;
}
async function check(p){
    const text=id=>p.locator('#pick-'+id).textContent();
    await p.click('#pick-offer');
    assert.equal(await text('play'),'Play');
    assert.equal(await text('word'),'P');
    await p.click('#pick-first');
    assert.equal(await text('word'),'PAW');
    await p.keyboard.press('ArrowRight');
    assert.equal(await text('word'),'New letters');
    assert.deepEqual(await p.locator('#pick-board .fresh-letter').evaluateAll(list=>list.map(el=>Array.from(el.parentNode.children).indexOf(el))),[13,19,24]);
    assert.equal(await p.locator('#pick-board .supplied').count(),1);
    await p.click('#pick-next');
    assert.equal(await text('word'),'Q');
    await p.click('#pick-reply');
    await p.click('#pick-prev');await p.click('#pick-next');
    assert.equal(await p.evaluate(()=>document.activeElement.id),'pick-play');
    assert.equal(await text('word'),'QUIZZER');
    assert.match(await text('caption'),/P became the second Z/);
    assert.match(await text('points'),/87 points.*2 treats/);
    assert.equal(await p.locator('#pick-board .tile[data-path]').count(),7);
    if(process.env.AXE)assert.equal((await audit(p)).length,0);
    await p.click('#pick-compare');
    assert.equal(await text('word'),'QUIZZED');
    assert.match(await text('points'),/89 points.*1 treat/);
    await p.keyboard.press('ArrowLeft');assert.equal(await text('word'),'QUIZZE');
    await p.keyboard.press('ArrowRight');assert.equal(await text('word'),'QUIZZED');
    await p.click('#pick-compare');
    const before=await p.evaluate(()=>JSON.stringify(game.serialize()));
    await p.click('#pick-save');
    assert.equal(await p.evaluate(()=>Stories.saved().length),1);
    await p.keyboard.press('Escape');
    await p.waitForFunction(()=>document.activeElement.id==='pick-offer');
    assert.equal(await p.evaluate(()=>JSON.stringify(game.serialize())),before);
    await p.locator('.recap-round > summary').first().click();
    await p.locator('.view-play').first().click();
    assert.equal(await p.locator('#pick-first').isVisible(),false);
    await p.click('#pick-close');
    await p.click('#finish-home');
    await p.reload();await p.waitForFunction(()=>dictFileLoaded);
    await p.evaluate(()=>{buildTrie(['CAT']);CONFIG.longWordMode='off'});
    await p.click('#open-favourites');await p.click('#saved-list button');
    await p.click('#pick-reply');await p.click('#pick-compare');
    assert.equal(await text('word'),'QUIZZED');
    assert.match(await text('points'),/89 points.*1 treat/);
    await p.click('#pick-close');
    await p.waitForFunction(()=>document.activeElement.matches('#saved-list button'));
    await p.click('#saved-list button');await p.click('#pick-save');await p.click('#pick-close');
    await p.waitForSelector('#modal-favourites',{state:'hidden'});
    assert.equal(await p.evaluate(()=>Stories.saved().length),0);
}
async function main(b){
    const p=await screen(b,1280,800);
    await fixture(p);
    const data=await p.evaluate(()=>Picks.choose(game));
    await shot(p,'finish-1280');
    if(process.env.AXE)assert.equal((await audit(p)).length,0);
    for(const [w,h] of [[1280,800],[375,667],[390,844],[320,568],[667,375],[768,1024],[480,600]]){
        await p.setViewportSize({width:w,height:h});
        if(w===375)await shot(p,'finish-375');
        await p.click('#pick-offer');
        for(const step of ['first','refill','reply','compare']){
            await p.click('#pick-'+step);
            await geometry(p,step+'@'+w);
            if([375,1280,390].includes(w)||step==='reply')await shot(p,step+'-pick-'+w);
        }
        await p.click('#pick-close');
    }
    await p.setViewportSize({width:375,height:667});await check(p);
    const v=await screen(b,390,844,{reducedMotion:'no-preference'});
    await load(v);await v.evaluate(d=>Stories.open(d),data);
    assert.equal(await v.locator('#pick-play').textContent(),'Pause');
    await v.waitForFunction(()=>document.querySelector('#pick-word').textContent==='PA');
    await v.click('#pick-play');
    const word=await v.locator('#pick-word').textContent();
    await v.waitForTimeout(750);
    assert.equal(await v.locator('#pick-word').textContent(),word);
    await v.click('#pick-play');
    await v.emulateMedia({reducedMotion:'reduce'});
    await v.waitForFunction(()=>document.querySelector('#pick-play').textContent==='Play');
    await v.evaluate(()=>localStorage.setItem('spellcoco.favourites.v1','unreadable'));
    await v.click('#pick-save');
    assert.equal(await v.evaluate(()=>localStorage.getItem('spellcoco.favourites.v1')),'unreadable');
}
if(require.main===module)run(main,process.env.CHROME?{channel:'chrome'}:{});
module.exports={fixture};
