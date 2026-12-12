const {run,screen,load,assert,shot,audit,frames}=require('./helpers.cjs');
const temporary=require('./offline-server.cjs');
const settle=p=>p.evaluate(async()=>{
    await document.fonts.ready;
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
});
async function layout(p,first=false){
    await settle(p);
    const info=await p.evaluate(()=>{
        const sheet=document.getElementById('paw-sheet');
        const nodes=[...sheet.querySelectorAll('button,#paw-title,#paw-trace,#paw-spelling,#paw-owner,#paw-turn,#paw-instruction,.paw-column,.paw-book')];
        const next=document.getElementById('paw-next').getBoundingClientRect();
        const current=document.activeElement,box=current.getBoundingClientRect();
        const visible=current.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2));
        return {clipped:nodes.filter(e=>e.clientWidth&&e.scrollWidth-e.clientWidth>2).map(e=>e.id||e.className),
            overflow:sheet.scrollWidth-sheet.clientWidth,focus:current.id||current.dataset.id,visible,next:next.bottom-innerHeight};
    });
    assert.deepEqual(info.clipped,[]);
    assert(info.overflow<=1);
    if(first)assert(info.next<=0,'Follow is off screen');
    return info;
}
async function mobile(b,w,h,scale){
    const p=await screen(b,w,h,{hasTouch:true});
    await load(p);
    if(scale!==100)await p.addStyleTag({content:'html{font-size:'+scale+'%!important}body,body *{font-weight:900!important}'});
    const tap=id=>p.tap('#paw-'+id);
    await p.tap('#open-album');await settle(p);
    assert(await p.evaluate(()=>{
        const b=document.getElementById('album-paw'),caption=b.querySelector('small');
        return b.scrollWidth<=b.clientWidth+1 && caption.scrollWidth<=caption.clientWidth+1 &&
            getComputedStyle(caption,'::after').content!=='none';
    }),'History keeps the arrow with its text at '+w+'px / '+scale+'%');
    await p.tap('#album-paw');
    const key='paw-'+w+'-'+scale;
    await layout(p,w===390&&scale===100);await shot(p,key);
    await tap('help');await tap('guide-back');
    await tap('older');
    for(let i=0;i<3;i++){
        await tap('next');
        const x=await layout(p);
        assert(x.visible,'Next focused control was covered '+x.focus);
    }
    await shot(p,key+'-last');
    for(const id of [17,16,21])await p.tap('#paw-grid [data-id="'+id+'"]');
    assert.equal(await p.textContent('#paw-spelling'),'JOY');
    await tap('check');await layout(p);await tap('new');
    assert.equal(await p.textContent('#paw-spelling'),'JOY');
    await layout(p);await shot(p,key+'-comparison');
    if(process.env.AXE&&scale===200&&w===320)await audit(p);
    await tap('again');
    // Assistive clicks use the same tile once, even without pointer events.
    await p.evaluate(()=>document.querySelector('#paw-grid [data-id="16"]').click());
    assert.equal(await p.textContent('#paw-spelling'),'O');
    await tap('close');assert(await p.isVisible('#modal-album'));
    await p.context().close();console.log(key,'· help, touch, comparison, assistive click');
}
async function offline(b,url,stop){
    const p=await screen(b,1280,800);
    await load(p,url);await p.waitForFunction(()=>!!navigator.serviceWorker.controller);
    const ready=await p.evaluate(async()=>{
        const c=await caches.open('spellcoco-'+APP_VERSION);
        return Promise.all(['place.css','place.js','paw.css','paw.js'].map(async a=>!!await c.match(a+'?v='+APP_VERSION)));
    });
    assert.deepEqual(ready,[true,true,true,true]);
    await stop();
    if(process.env.ENGINE!=='webkit')await p.context().setOffline(true);
    assert((await p.reload()).fromServiceWorker());
    await p.waitForFunction(()=>dictFileLoaded&&baseWordCount>190000);
    await p.click('#open-album');await p.click('#album-paw');
    await p.click('#paw-next');await p.click('#paw-next');
    for(const id of [16,12,7,8])await p.click('#paw-grid [data-id="'+id+'"]');
    await p.click('#paw-check');
    assert.equal(await p.textContent('#paw-trace'),'CAT');
    assert(await p.isVisible('#paw-done'));
    await p.keyboard.press('Escape');await p.keyboard.press('Escape');
    await p.click('#play-friend');await p.click('#pass-play');
    await p.click('#modal-start .btn-start');
    await p.waitForSelector('#grid .tile');
    await p.waitForFunction(()=>!document.querySelector('.round-overlay'));
    await p.focus('#grid [data-id="6"]');
    await p.keyboard.press('d');
    await p.waitForFunction(()=>document.activeElement.id==='dict-check-input');
    await p.keyboard.press('Escape');
    assert.equal(await p.evaluate(()=>document.activeElement.dataset.id),'6');
    console.log('Cold launch with server stopped · story and return to tile');
    await p.context().close();
}
run(async b=>{
    for(const v of [[390,844,100],[320,568,200],[375,667,150],[682,326,200],[768,345,150],[384,180,200]])await mobile(b,...v);
    await temporary((url,stop)=>offline(b,url,stop));
    assert.equal(frames.length,0);
});
