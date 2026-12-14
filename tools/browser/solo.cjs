// Four moods, old local saves, and explicitly pinned setups. Tests use
// isolated browser storage. No production profile or real game is read.
const {run,assert,screen,load,shot,audit}=require('./helpers.cjs');
const names=['sleepy','cozy','playful','zoomies'];
const start='#modal-start .btn-start';
async function selected(p,mood){
    assert.deepEqual(await p.evaluate(()=>[
        SOLO.mood,
        ...[...document.querySelectorAll('.moods .active')].map(el=>el.id),
        ...[...document.querySelectorAll('.moods [aria-pressed=true]')].map(el=>el.id)
    ]),[mood,'mood-'+mood,'mood-'+mood]);
    assert.match(await p.innerText('#mood-description'),new RegExp(mood,'i'));
}
async function layout(browser){
    const p=await screen(browser,1280,820);
    await load(p);
    await p.click('#play-coco');
    await selected(p,'cozy');
    assert.equal(await p.evaluate(()=>new Set([...document.querySelectorAll('.moods svg')].map(e=>e.outerHTML)).size),4);
    for(const [width,height,size] of [[1280,820,100],[320,568,100],[375,667,100],[390,844,100],[375,712,145],
        [1300,704,150],[1024,768,200],[320,568,200],[740,360,125]]){
        await p.setViewportSize({width,height});
        await p.evaluate(size=>{
            const style=document.getElementById('solo-type-test')||document.createElement('style');
            style.id='solo-type-test';
            style.textContent=size===100?'':'html{font-size:'+size+'%!important}body *{font-weight:800!important}';
            document.head.appendChild(style);
            document.querySelector('.launch-sheet').scrollTop=0;
        },size);
        const id=[width,height,size].join('-');
        await p.evaluate(()=>document.fonts.ready);
        await shot(p,'solo-'+id);
        const metrics=await p.evaluate(()=>{
            const sheet=document.querySelector('.launch-sheet');
            const actions=[...document.querySelectorAll('.moods button,#customize,#modal-start .btn-start')];
            const boxes=actions.map(e=>e.getBoundingClientRect());
            // Sleepy and Zoomies have tilted heads. Check the rendered
            // portrait against its button, not its unrotated illustration box.
            const faces=[...document.querySelectorAll('.moods svg')].filter(svg=>{
                const b=svg.closest('button').getBoundingClientRect(),rect=svg.getBoundingClientRect();
                return rect.left<b.left-1||rect.right>b.right+1||rect.top<b.top-1||rect.bottom>b.bottom+1;
            });
            return {
                faces:faces.map(svg=>svg.closest('button').id),
                clipped:[sheet,...actions,...document.querySelectorAll('.moods .lw-preset-name,.moods .lw-preset-desc,#mood-description')].filter(e=>e.clientWidth&&e.scrollWidth>e.clientWidth+2).map(e=>e.id||e.className),
                tooSmall:actions.filter((_,i)=>Math.min(boxes[i].width,boxes[i].height)<44).map(e=>e.id),
                overlap:boxes.some((b,i)=>boxes.slice(i+1).some(r=>b.right>r.left&&b.left<r.right&&b.bottom>r.top&&b.top<r.bottom)),
                start:Math.round(boxes.at(-1).bottom-sheet.getBoundingClientRect().bottom)
            };
        });
        console.log(id,metrics);
        assert.deepEqual(metrics.faces,[],id);assert.deepEqual(metrics.clipped,[],id);assert.deepEqual(metrics.tooSmall,[],id);assert(!metrics.overlap,id);
        if(height>=568&&size<=100||width>=1000||width===375&&size===145)assert(metrics.start<=0,id+' Start is below the fold');
        if(process.env.AXE&&width===390)await audit(p);
    }
    await p.evaluate(()=>document.getElementById('solo-type-test').remove());
    await p.setViewportSize({width:1280,height:850});
    for(const m of names){
        await p.focus('#mood-'+m);await p.keyboard.press('Space');await selected(p,m);
        assert.equal(await p.evaluate(()=>document.activeElement.id),'mood-'+m);
    }
    if(await p.evaluate(()=>navigator.userAgent.includes('Chrome/'))){
        await p.emulateMedia({forcedColors:'active'});
        assert.equal(await p.evaluate(()=>getComputedStyle(document.querySelector('.moods [aria-pressed=true] .lw-preset-name')).textDecorationLine),'underline');
        assert.deepEqual(await p.evaluate(()=>[...document.querySelectorAll('#home-back,#customize,.moods .active,#modal-start .btn-start')]
            .filter(b=>getComputedStyle(b,'::before').color!==getComputedStyle(b).color).map(b=>b.id)),[]);
        await shot(p,'forced-moods');
        await p.emulateMedia({forcedColors:'none'});
    }
    await p.click('#customize');await selected(p,'zoomies');
    await shot(p,'full-moods');
    await p.click('#mood-cozy');await p.click('#pin-setup');
    assert.equal(await p.evaluate(()=>lsGet('spellcoco.usual.v1',null).cfg.solo.moodVersion),2);
    await p.reload();await p.waitForFunction(()=>dictFileLoaded);
    assert.match(await p.innerText('#usual-desc'),/Cozy/);
    await p.click('#usual');
    await p.waitForFunction(()=>game?.currentPlayer);
    assert.equal(await p.evaluate(()=>CONFIG.solo.mood),'cozy');
    await p.context().close();
}
async function play(browser){
    const p=await screen(browser,390,844);
    await load(p);
    await p.click('#play-coco');
    // Shorten think time in this test only. Every word uses the real solver,
    // tile selection, validation, scoring, and receipt paths.
    await p.evaluate(()=>{
        const later=Game.prototype.aiLater;
        Game.prototype.aiLater=function(fn,ms,bind){return later.call(this,fn,Math.min(45,ms),bind)};
    });
    for(const m of ['cozy','playful']){
        await p.click('#mood-'+m);await p.click(start);
        await p.waitForFunction(()=>game&&!game.over);
        assert.equal(await p.evaluate(()=>game.players.find(p=>p.isCoco).mood),m);
        assert.equal(await p.evaluate(()=>CONFIG.solo.mood),m);
        for(let round=1;round<=5;round++){
            await p.waitForFunction(n=>game.myTurn&&game.round===n,round,{timeout:15000});
            await p.evaluate(()=>{
                const best=findBestWord(game.tiles);
                if(!best)throw Error('No free word on this board');
                for(const id of best.ids)game.handleTileClick(id);
                game.submitWord();
            });
        }
        await p.waitForSelector('#modal-gameover:not(.hidden)');
        await p.waitForFunction(()=>!document.querySelector('.round-overlay'));
        const result=await p.evaluate(()=>[game.turns.length,STATS.coco.games,STATS.games,localStorage.getItem('spellcoco.save')]);
        assert.deepEqual(result,[10,m==='cozy'?1:2,0,null]);
        assert.doesNotMatch(await p.innerText('#finish-heading'),/You wins/);
        if(m==='cozy')assert.equal(await p.evaluate(()=>game.turns.filter(t=>t.steps.some(s=>s.k==='swap')).length),0);
        await shot(p,'finish-'+m);
        if(process.env.AXE&&m==='cozy')await audit(p);
        if(m==='cozy'){
            // Settings may have changed while this match was saved.
            await p.evaluate(()=>{SOLO.you='Guest';SOLO.guest='Someone else'});
            await p.focus('#finish-mood');await p.keyboard.press('Enter');
            await p.waitForSelector('#mood-cozy');await selected(p,'cozy');
            await p.waitForFunction(()=>document.activeElement===document.getElementById('mood-cozy'));
            assert.equal(await p.evaluate(()=>game),null);
            assert.equal(await p.inputValue('#solo-guest-name'),'You');
        }else{
            await p.click('#btn-rematch');
            await p.waitForFunction(()=>game&&!game.over);
            assert.deepEqual(await p.evaluate(()=>[CONFIG.solo.mood,game.players.find(p=>p.isCoco).mood,STATS.coco.games]),['playful','playful',2]);
        }
    }
    await p.context().close();
}
// Use a real pre-release form and save, on a separate loopback port.
async function upgrade(browser,oldPort){
    const a=await screen(browser);
    await load(a,'http://127.0.0.1:'+Number(oldPort)+'/');
    assert.equal(await a.evaluate(()=>APP_VERSION),'v107.7');
    await a.click('#play-coco');await a.fill('#solo-guest-name','Ari');
    await a.click('#mood-cozy');await a.click('#customize');await a.click('#pin-setup');
    await a.click(start);await a.waitForFunction(()=>game&&localStorage.getItem('spellcoco.save'));
    const originals=await a.evaluate(()=>Object.fromEntries(['spellcoco.usual.v1','spellcoco.settings','spellcoco.save'].map(k=>[k,localStorage.getItem(k)])));
    await a.context().close();
    const save=JSON.parse(originals['spellcoco.save']);
    assert.equal(save.config.solo.mood,'cozy');
    for(const restore of [true,false]){
        const p=await screen(browser);
        await p.addInitScript(({originals,restore})=>{
            if(!location.origin.startsWith('http://127.0.0.1:'))return;
            for(const [k,v] of Object.entries(originals))if(restore||k!=='spellcoco.save')localStorage.setItem(k,v);
        },{originals,restore});
        await load(p);
        assert.match(await p.innerText('#usual-desc'),/Ari vs Coco · Playful/);
        assert.equal(await p.evaluate(()=>localStorage.getItem('spellcoco.usual.v1')),originals['spellcoco.usual.v1']);
        await p.click('#play-coco');await selected(p,'cozy');await p.click('#home-back');
        await p.click(restore?'#resume-banner .btn-submit':'#usual');
        await p.waitForFunction(()=>game&&CONFIG.solo);
        const [id,round,seat,mode,who]=await p.evaluate(()=>[game.id,game.round,game.players.find(p=>p.isCoco).mood,CONFIG.solo.mood,game.players.find(p=>!p.isCoco).name]);
        assert.deepEqual([seat,mode,who],['playful','playful','Ari']);
        if(restore){assert.equal(id,save.state.id);assert.equal(round,save.state.round)}
        else assert.notEqual(id,save.state.id);
        await p.context().close();
    }
}
run(async browser=>{
    await layout(browser);
    if(process.env.SOLO_PREVIOUS_PORT)await upgrade(browser,process.env.SOLO_PREVIOUS_PORT);
    await play(browser);
}).catch(e=>{console.error(e);process.exitCode=1});
