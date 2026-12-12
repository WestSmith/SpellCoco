// Start tools/preview.mjs separately. Disposable contexts only, no file leaves the browser tests.
const {assert,url,screen,load,shot,run,audit,frames}=require('./helpers.cjs');
const fs = require('node:fs');
const withTemporaryPreview = require('./offline-server.cjs');
const webkit=process.env.ENGINE==='webkit';
const pageUrl = url+'backup.html', secret='d'.repeat(64), id='a'.repeat(32);
const password='disposable test only';
const code='TESTFOLDER';
const fixture = {
    'spellcoco.settings': JSON.stringify({sound:false}),
    'spellcoco.customWords': '["XYPURRX"]',
    'spellcoco.stats': JSON.stringify({games:3,wins:{Ari:2,Bea:1}}),
    'spellcoco.comfort.v1': JSON.stringify({contrast:true}),
    'spellcoco.history.v1': JSON.stringify({v:1,baseline:null,pairs:[{
        kind:'online',names:['Ari','Bea'],id,mine:0,secret,other:'c'.repeat(64),rows:[{id:'MATCH01',a:10,b:87}]
    }]}),
    'spellcoco.bindings.v1': JSON.stringify({v:1,matches:[{scope:code,id:'MATCH01',names:['Ari','Bea'],pair:id,a:0}]}),
    'spellcoco.games': JSON.stringify({[code]:{seat:0,me:'Ari',opp:'Bea'}}),
    ['spellcoco.id.'+code]: '"Ari"',
    'spellcoco.usual.v1': 'false',
    'spellcoco.zoom4': '1'
};
const read = p=>p.evaluate(()=>Object.fromEntries(Object.entries(localStorage)));
const write = (p,items)=>p.evaluate(data=>{ for (const [k,v] of Object.entries(data)) localStorage.setItem(k,v); },items);
const focus = p=>p.evaluate(()=>document.activeElement.id);
async function checkLayout(p,label) {
    await p.evaluate(()=>document.fonts.ready);
    const metrics = await p.evaluate(()=>{
        const rects = [...document.querySelectorAll('button,input:not([type=checkbox]),label.reveal,a,summary')]
            .filter(e=>e.getClientRects().length).map(e=>[e.id,e.getBoundingClientRect()]);
        // A narrow button can still pass an overflow check while wrapping
        // into one letter per line. Catch that at 200% text as well.
        const tall=[...document.querySelectorAll('h1,.switch button,.primary')].filter(e=>{
            const css=getComputedStyle(e), line=parseFloat(css.lineHeight);
            const content=e.clientHeight-parseFloat(css.paddingTop)-parseFloat(css.paddingBottom);
            return e.getClientRects().length && content>2.1*line;
        }).map(e=>e.id);
        return {wide:document.documentElement.scrollWidth-innerWidth,tall,
            small:rects.filter(([,r])=>r.height<43.9 || r.x<0 || r.right>innerWidth+1).map(([id])=>id)};
    });
    assert(metrics.wide<=1,label+' overflow '+metrics.wide);
    assert.deepEqual(metrics.small,[],label);
    assert.deepEqual(metrics.tall,[],label+' text wrap');
    await shot(p,'backup-'+label,true);
    if (process.env.AXE) assert.deepEqual((await audit(p)).map(v=>v.id),[]);
}
async function upload(p,file,pw=password) {
    await p.setInputFiles('#backup-file',file);
    await p.fill('#restore-password',pw);
    await p.press('#restore-password','Enter');
    await p.waitForFunction(()=>!document.querySelector('#inspect-backup').disabled);
}
async function browserTests(browser) {
    const events=[];
    async function open(w,h,stop=null,origin=url) {
        const p=await screen(browser,w,h);
        if (stop) {
            await load(p,origin);
            await p.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));
            await p.waitForFunction(()=>!!navigator.serviceWorker.controller);
            await stop();
            if(!webkit) await p.context().setOffline(true);
        }
        p.on('websocket',()=>events.push('socket'));
        p.on('request',req=>{
            if (['fetch','xhr','eventsource'].includes(req.resourceType())) events.push(req.resourceType());
        });
        const response=await p.goto(origin+'backup.html');
        if (stop) assert(response.fromServiceWorker(),'Private restore must work offline');
        await p.waitForSelector('#actions');
        return p;
    }
    const exporting=await open(390,844);
    const source={...fixture,unrelated:'private browser storage'};
    await write(exporting,source);
    await exporting.reload();
    assert(await exporting.locator('#backup-form').isVisible());
    assert.match(await exporting.innerText('#backup-summary'),/1 album game/);
    await checkLayout(exporting,'save-phone');
    await exporting.setViewportSize({width:320,height:568});
    await exporting.evaluate(()=>document.documentElement.style.fontSize='200%');
    await checkLayout(exporting,'save-zoom');
    await exporting.evaluate(()=>document.documentElement.style.fontSize='');
    await exporting.fill('#backup-password','short');
    await exporting.click('#backup-export');
    assert.equal(await focus(exporting),'backup-password');
    assert.match(await exporting.innerText('#backup-error'),/12 characters/);
    await exporting.fill('#backup-password',password);
    await exporting.fill('#backup-confirm','different password');
    await exporting.click('#backup-export');
    assert.equal(await focus(exporting),'backup-confirm');
    await exporting.fill('#backup-confirm',password);
    const pending = exporting.waitForEvent('download');
    await exporting.press('#backup-confirm','Enter');
    const download = await pending;
    assert.match(download.suggestedFilename(),/^SpellCoco-\d{4}-\d{2}-\d{2}\.spellcoco$/);
    const bytes = fs.readFileSync(await download.path());
    for (const text of [secret,'XYPURRX',code,password,'Ari','spellcoco.settings',source.unrelated])
        assert(!bytes.includes(text),'readable private data');
    for (const field of ['#backup-password','#backup-confirm']) assert.equal(await exporting.inputValue(field),'');
    assert.deepEqual(await read(exporting),source);
    const file={name:download.suggestedFilename(),buffer:bytes,mimeType:'application/octet-stream'};

    await exporting.click('#show-restore');
    await upload(exporting,file);
    assert(await exporting.locator('#restore-preview').isVisible());
    assert(await exporting.locator('#restore-confirm').isHidden());
    assert.match(await exporting.innerText('#preview-hint'),/already/);
    assert.deepEqual(await read(exporting),source);
    await checkLayout(exporting,'protected');
    await exporting.context().close();

    const recovering=await withTemporaryPreview((origin,stop)=>open(320,568,stop,origin));
    const markers=await read(recovering);
    assert.deepEqual(Object.keys(markers).filter(k=>!['spellcoco.usual.v1','spellcoco.zoom4'].includes(k)),[]);
    assert(await recovering.locator('#restore-form').isVisible());
    await write(recovering,{another:'existing value'});
    const before=await read(recovering);
    await checkLayout(recovering,'restore-small');
    await recovering.evaluate(()=>document.documentElement.style.fontSize='200%');
    await checkLayout(recovering,'restore-zoom');
    await recovering.evaluate(()=>document.documentElement.style.fontSize='');
    await upload(recovering,{...file,buffer:Buffer.from('wrong file')});
    assert.match(await recovering.innerText('#backup-error'),/damaged/);
    await upload(recovering,file,'incorrect password');
    assert.match(await recovering.innerText('#backup-error'),/password/);
    assert.equal(await focus(recovering),'restore-password');
    assert.deepEqual(await read(recovering),before);
    await upload(recovering,file);
    assert.equal(await focus(recovering),'preview-title');
    assert.equal(await recovering.inputValue('#restore-password'),'');
    assert.deepEqual(await read(recovering),before);
    await checkLayout(recovering,'check-file');
    // On macOS, Option+Tab includes buttons in WebKit's keyboard order.
    await recovering.keyboard.press(webkit&&process.platform==='darwin'?'Alt+Tab':'Tab');
    assert.equal(await focus(recovering),'restore-confirm');
    await recovering.keyboard.press('Enter');
    await recovering.waitForSelector('#restore-done');
    assert.equal(await focus(recovering),'done-title');
    assert.deepEqual(await read(recovering),{...fixture,another:'existing value'});
    await checkLayout(recovering,'done');
    await recovering.context().close();

    // A competing tab gains progress between Check and Restore.
    const stale=await open(1024,720);
    await upload(stale,file);
    const tab=await stale.context().newPage();
    await tab.goto(pageUrl);
    await write(tab,{'spellcoco.customWords':'["PAW"]'});
    await stale.click('#restore-confirm');
    assert.match(await stale.innerText('#backup-error'),/already/);
    assert.deepEqual(await read(stale),{'spellcoco.customWords':'["PAW"]'});
    assert(await stale.locator('#restore-confirm').isHidden());
    await stale.context().close();
    assert.deepEqual(events,[]);
    assert.deepEqual(frames,[]);
    console.log('Encrypted download, password failures, protected profiles, confirmation and concurrent changes passed.');
}
run(browserTests);
