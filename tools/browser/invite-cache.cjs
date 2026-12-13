// Start our own loopback server so the test can stop it before opening
// unseen invitations. Browser-level offline emulation can block WebKit's
// service worker before it ever sees the navigation.
const { assert, screen, load, run, frames } = require('./helpers.cjs');
const withTemporaryPreview = require('./offline-server.cjs');

async function check(browser,url,stop) {
    const p = await screen(browser,390,844);
    await load(p,url);
    await p.waitForFunction(()=>!!navigator.serviceWorker.controller);
    const before = await p.evaluate(()=>JSON.stringify(localStorage));
    for (const path of ['','index.html']) {
        // Mark this context's precached shell so we know the worker has
        // finished replacing it before we inspect the stored response.
        await p.evaluate(async path=>{
            const cache=await caches.open('spellcoco-'+APP_VERSION);
            const key=new URL('./'+path,location.href).href;
            await cache.put(key,new Response('Test shell',{headers:{'X-Test-Shell':'yes'}}));
        },path);
        const target=url+path+'?game=LOOKONLY42';
        await load(p,target);
        assert.equal(p.url(),target);
        const entry=await p.evaluate(async path=>{
            const cache=await caches.open('spellcoco-'+APP_VERSION);
            const key=new URL('./'+path,location.href).href;
            for (let i=0;i<100;i++) {
                const saved=await cache.match(key);
                if (saved && !saved.headers.has('X-Test-Shell')) {
                    const keys=(await cache.keys()).map(req=>req.url);
                    return {url:saved.url,keys,policy:saved.headers.get('content-security-policy'),
                        complete:(await saved.text()).includes("APP_VERSION='"+APP_VERSION+"'")};
                }
                await new Promise(resolve=>setTimeout(resolve,30));
            }
            throw Error('Cache did not refresh');
        },path);
        assert(entry.complete);
        assert.match(entry.policy,/connect-src 'self' ws:\/\/127\.0\.0\.1:/);
        assert.doesNotMatch(entry.url,/LOOKONLY42/);
        assert(!entry.keys.some(k=>k.includes('LOOKONLY42')));
    }
    await stop();
    // Keep both real connection failures. The third invitation also covers
    // a socket which neither connects nor errors before the lookup expires.
    await p.addInitScript(()=>{
        if(location.search==='?game=NEWROOM03')window.WebSocket=class {close(){}};
    });
    for (const [path,code] of [['','NEWROOM01'],['index.html','NEWROOM02'],['','NEWROOM03']]) {
        const target=url+path+'?game='+code;
        await load(p,target);
        assert.equal(p.url(),target);
        assert.equal(await p.inputValue('#join-code'),code);
        // Loading the dictionary doesn't settle the separate roster request.
        // Keep guest controls hidden until the six-second lookup has ended.
        const first=await p.evaluate(()=>({
            step:document.querySelector('#online-join-panel').dataset.step,
            guest:!!document.querySelector('#join-guest-name').getClientRects().length,
            locked:document.querySelector('#join-code').readOnly
        }));
        if(code==='NEWROOM03')assert.equal(first.step,'waiting');
        if(first.step==='waiting')assert.deepEqual(first,{step:'waiting',guest:false,locked:true});
        await p.waitForFunction(()=>document.querySelector('#join-status').textContent.includes('Check your connection'),
            undefined,{timeout:8500});
        assert(await p.locator('#join-guest-name').isVisible());
        assert.equal(await p.inputValue('#join-code'),code);
        assert(await p.isEditable('#join-code'));
        assert(await p.isEnabled('#join-go'));
        assert.equal(await p.evaluate(()=>NET.connected),false);
        assert.equal(await p.evaluate(()=>JSON.stringify(localStorage)),before);
        const fonts=await p.evaluate(async()=>Promise.all(Array.from(document.fonts,async face=>(await face.load()).status)));
        assert.deepEqual(fonts,Array(5).fill('loaded'));
    }
    assert(frames.every(m=>m.op==='peek'));
    await p.context().close();
}
run(browser=>withTemporaryPreview((url,stop)=>check(browser,url,stop)));
