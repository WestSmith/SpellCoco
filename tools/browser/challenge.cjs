// Disposable profiles and a memory-only clipboard. Run against tools/preview.mjs.
const {assert,url,screen,load,shot,run,audit,frames}=require('./helpers.cjs');
const path=[5,6,7,12,13,18,17], alternative=[...path.slice(0,-1),19];
const board=Array.from('TOLDSQUINTHOZZCSNREDFLENO',(ch,i)=>ch+(i===6?'l':i===12?'w':'.')
    +([1,3,5,8,9,11,14,17,20].includes(i)?'*':'.')).join('');
const bonus=Array.from({length:26},(_,n)=>n>=7?15:0);
const favourite={v:1,bonus,first:null,supplied:[],reply:{
    by:1,name:'Bea',round:4,board,ids:path,word:'QUIZZER',score:87,gems:2,
    best:{ids:alternative,word:'QUIZZED',score:89,gems:1}
}};
const active=page=>page.evaluate(()=>document.activeElement.id);
const storage=page=>page.evaluate(()=>JSON.stringify([localStorage,sessionStorage,STATS,CONFIG,localCustomWords]));
const tile=(page,id)=>page.locator('#challenge-grid .tile').nth(id);
function observe(page) {
    const traffic=[];
    page.on('websocket',ws=>traffic.push(ws.url()));
    page.on('request',req=>{
        // Chrome may fetch the two manifest icons after a viewport change.
        if(req.method()==='GET' && [url+'apple-touch-icon-180.png',url+'icon-192.png'].includes(req.url()))return;
        traffic.push(req.url());
    });
    return traffic;
}

async function fit(page,mode,sizes) {
    for(const [width,height,zoom=100] of sizes) {
        await page.setViewportSize({width,height});
        await page.evaluate(z=>{
            document.documentElement.style.fontSize=z+'%';
            document.querySelector('#challenge-sheet').scrollTop=0;
        },zoom);
        const info=await page.evaluate(()=>{
            const el=s=>document.querySelector(s), sheet=el('#challenge-sheet');
            const rect=s=>el(s).getBoundingClientRect();
            return {tile:Math.floor(rect('#challenge-grid .tile').width),
                scroll:sheet.scrollHeight-sheet.clientHeight,overflow:sheet.scrollWidth-sheet.clientWidth,
                top:Math.round(rect('#challenge-close').top)};
        });
        const name=mode+'-'+width+'-'+zoom;
        console.log(name,info);
        assert(info.overflow<=1 && info.top>=0,name);
        if(width<=height && zoom===100)assert(info.tile>=44,name);
        if(mode==='try' && zoom===100)assert(info.scroll<=1,name);
        await shot(page,name);
        const action=page.locator(mode==='preview'?'#challenge-copy':'#challenge-reveal');
        await action.scrollIntoViewIfNeeded();
        const box=await action.boundingBox();
        assert(box.height>=44 && box.y>=0 && box.y+box.height<=height+1,name);
    }
}

async function sender(browser) {
    const page=await screen(browser);
    await page.addInitScript(item=>{
        localStorage.setItem('spellcoco.favourites.v1',JSON.stringify([item]));
        window.copies=[];
        Object.defineProperty(navigator,'clipboard',{value:{async writeText(text){
            if(window.blocked)throw new Error('No clipboard');
            window.copies.push(text);
        }}});
        Object.defineProperty(navigator,'share',{value:()=>{throw new Error('Unexpected share')}});
    },favourite);
    await load(page);
    await page.evaluate(()=>history.replaceState(null,'','?game=ROOMACCESS&me=Bea#PRIVATE'));
    await page.click('#open-favourites');
    await page.click('#saved-list button');
    // A board-best comparison is never substituted for the actual play.
    await page.click('#pick-compare');
    assert.equal(await page.textContent('#pick-word'),'QUIZZED');
    const before=await storage(page), requests=observe(page);
    await page.click('#pick-share');
    await page.waitForSelector('#challenge-copy');
    assert.equal(await active(page),'challenge-title');
    assert.equal(await page.textContent('#challenge-word'),'QUIZZER');
    assert.equal(await page.textContent('#challenge-score'),'87 points · 2 treats');
    assert.equal(await page.locator('#challenge-grid .tile[data-path]').count(),7);
    assert.deepEqual(await page.evaluate(()=>copies),[]);
    const link=await page.inputValue('#challenge-link');
    assert(link.startsWith(url+'#challenge='));
    const decoded=Buffer.from(link.split('#challenge=')[1],'base64url').toString('utf8');
    assert.deepEqual(JSON.parse(decoded),{v:1,board,ids:path,bonus});
    assert.doesNotMatch(link+decoded,/ROOMACCESS|Bea|PRIVATE|QUIZZER|QUIZZED/);
    if(process.env.AXE)assert.deepEqual(await audit(page),[]);
    await fit(page,'preview',[[1280,800],[390,844],[320,568],[375,667,200]]);
    await page.click('#challenge-copy');
    assert.deepEqual(await page.evaluate(()=>copies),[link]);
    await page.evaluate(()=>window.blocked=true);
    await page.click('#challenge-copy');
    await page.waitForFunction(()=>document.activeElement.id==='challenge-link');
    assert.deepEqual(await page.evaluate(()=>{
        const e=document.activeElement;return [e.selectionStart,e.selectionEnd];
    }),[0,link.length]);
    assert.deepEqual(await page.evaluate(()=>copies),[link]);
    await page.keyboard.press('Escape');
    await page.waitForFunction(()=>document.activeElement.id==='pick-share');
    assert.equal(await page.inputValue('#challenge-link'),'');
    assert.equal(await storage(page),before);
    assert.deepEqual(requests,[]);
    await page.close();
    return link;
}

async function noSpoiler(page) {
    assert.equal(await page.isVisible('#challenge-link'),false);
    assert.equal(await page.inputValue('#challenge-link'),'');
    const modal=page.locator('#modal-challenge');
    assert.doesNotMatch(await modal.ariaSnapshot(),/QUIZZER|87 points|Bea/);
    assert.doesNotMatch(await modal.textContent(),/QUIZZER|87 points|Bea/);
}
async function reader(browser,link) {
    const page=await screen(browser);
    await page.addInitScript(()=>{
        const entry={me:'Ari',seat:0,turn:'them',t:Date.now()};
        localStorage.setItem('spellcoco.games',JSON.stringify({EXISTINGROOM:entry}));
        localStorage.setItem('spellcoco.comfort.v1',JSON.stringify({contrast:true,numbers:true}));
    });
    await load(page,link);
    await page.waitForSelector('#challenge-submit');
    const before=await storage(page), requests=observe(page);
    assert.equal(await active(page),'challenge-title');
    await noSpoiler(page);
    assert.equal(await page.locator('#challenge-grid .tile[data-path]').count(),0);
    assert.equal(await page.evaluate(()=>!!game),false);
    if(process.env.AXE)assert.deepEqual(await audit(page),[]);
    await fit(page,'try',[[1280,800],[768,1024],[390,844],[375,667],[320,568],[667,375],[568,320],[320,568,200],[375,667,150],[1280,800]]);
    await page.keyboard.press('Tab');
    assert.equal(await active(page),'challenge-close');
    await page.keyboard.press('Tab');
    const current=()=>page.evaluate(()=>document.activeElement.dataset.id);
    assert.equal(await current(),'0');
    for(const [i,key] of ['ArrowDown','ArrowRight','ArrowRight','ArrowDown','ArrowRight','ArrowDown','ArrowRight'].entries()) {
        await page.keyboard.press(key);
        assert.equal(await current(),String(alternative[i]));
        await page.keyboard.press(i%2?'Enter':'Space');
    }
    await page.keyboard.press('Backspace');
    assert.equal(await page.textContent('#challenge-word'),'QUIZZE');
    await page.keyboard.press('Enter');
    assert.equal(await page.textContent('#challenge-score'),'89 points · 1 treat');
    assert.equal(await page.locator('#challenge-grid .tile[data-path]').count(),7);
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    assert.equal(await active(page),'challenge-submit');
    await page.keyboard.press('Enter');
    assert.equal(await active(page),'challenge-again');
    await noSpoiler(page);
    await shot(page,'tried');
    await page.keyboard.press('Tab');
    assert.equal(await active(page),'challenge-reveal');
    await page.keyboard.press('Enter');
    assert.equal(await page.textContent('#challenge-word'),'QUIZZER');
    assert.equal(await page.textContent('#challenge-score'),'87 points · 2 treats');
    assert.match(await page.textContent('#challenge-cue'),/2 more points/);
    assert.equal(await page.locator('#challenge-grid [data-path="7"]').getAttribute('data-id'),'17');
    await shot(page,'revealed');
    if(process.env.AXE)assert.deepEqual(await audit(page),[]);
    await page.getByRole('button',{name:/Yours · 1 treat/}).click();
    assert.equal(await page.textContent('#challenge-word'),'QUIZZED');
    assert.equal(await page.locator('#challenge-grid [data-path="7"]').getAttribute('data-id'),'19');
    await page.click('#challenge-retry');
    await noSpoiler(page);
    assert.equal(await current(),'0');
    await tile(page,0).click();await tile(page,5).click();
    await page.click('#challenge-submit');
    assert.match(await page.textContent('#challenge-cue'),/device/);
    await noSpoiler(page);
    await page.keyboard.press('Escape');
    await page.waitForSelector('#modal-challenge',{state:'hidden'});
    assert.equal(new URL(page.url()).hash,'');
    assert.equal(await storage(page),before);
    assert.deepEqual(requests,[]);
    assert.equal(await page.evaluate(()=>document.querySelector('#modal-start').contains(document.activeElement)),true);
    await page.close();
}

async function touch(browser,link) {
    const page=await screen(browser,320,568);
    await load(page,link);
    await tile(page,5).tap();await tile(page,24).tap();
    assert.match(await page.textContent('#challenge-cue'),/touching/);
    await tile(page,6).tap();await tile(page,7).tap();await tile(page,6).tap();
    assert.equal(await page.textContent('#challenge-word'),'QU');
    await page.tap('#challenge-clear');
    // Keep native touch taps on every engine. Only Chromium provides a
    // touch-drag driver, so use a real mouse drag on WebKit and Firefox.
    const chromium=browser.browserType().name()==='chromium';
    const client=chromium ? await page.context().newCDPSession(page) : null;
    for(const [i,id] of alternative.entries()) {
        const box=await tile(page,id).boundingBox();
        const x=box.x+box.width/2,y=box.y+box.height/2;
        if(client)await client.send('Input.dispatchTouchEvent',{type:i?'touchMove':'touchStart',touchPoints:[{x,y}]});
        else {
            await page.mouse.move(x,y);
            if(i===0)await page.mouse.down();
        }
    }
    if(client)await client.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    else await page.mouse.up();
    assert.equal(await page.textContent('#challenge-word'),'QUIZZED');
    const button=await page.locator('#challenge-submit').boundingBox();
    await page.tap('#challenge-submit');
    await page.touchscreen.tap(button.x+button.width/2,button.y+button.height/2);
    assert.equal(await page.textContent('#challenge-submit'),'Submitted');
    await noSpoiler(page);
    await shot(page,'touch-before');
    await page.tap('#challenge-reveal');
    await shot(page,'touch-after');
    assert.equal(await page.textContent('#challenge-word'),'QUIZZER');
    await page.tap('#challenge-close');
    await page.close();
}

async function guards(browser,link) {
    const page=await screen(browser);
    await load(page,url+'#challenge=invalid');
    assert.equal(await page.textContent('#challenge-title'),'Missing board');
    assert.equal(await page.isVisible('#challenge-grid'),false);
    await page.click('#challenge-close');
    await page.evaluate(hash=>{
        history.replaceState(null,'','?game=INVITATION'+hash);
        window.dispatchEvent(new HashChangeEvent('hashchange'));
    },new URL(link).hash);
    assert.equal(await page.isVisible('#modal-challenge'),false);
    await page.evaluate(()=>history.replaceState(null,'',location.pathname));
    await page.click('#play-friend');await page.click('#pass-play');
    await page.fill('#seat1-guest-name','Ari');await page.fill('#seat2-guest-name','Bea');
    await page.click('#modal-start .btn-start');
    await page.waitForFunction(()=>game && !document.querySelector('.round-overlay'));
    const original=await page.evaluate(()=>JSON.stringify(game.serialize()));
    const saved=await page.evaluate(()=>localStorage.getItem('spellcoco.save'));
    assert(saved);
    await page.evaluate(hash=>{
        history.replaceState(null,'',hash);
        window.dispatchEvent(new HashChangeEvent('hashchange'));
    },new URL(link).hash);
    assert.equal(await page.evaluate(()=>Challenge.active()),false);
    assert.equal(await page.evaluate(()=>JSON.stringify(game.serialize())),original);
    await page.reload();await page.waitForSelector('#challenge-reveal');
    await noSpoiler(page);
    await page.click('#challenge-reveal');
    assert.equal(await page.textContent('#challenge-word'),'QUIZZER');
    await page.click('#challenge-close');
    assert.equal(await page.evaluate(()=>localStorage.getItem('spellcoco.save')),saved);
    await page.click('#resume-banner .btn-submit');
    await page.waitForFunction(id=>game?.id===id,JSON.parse(original).id);
    await page.close();
}

run(async browser=>{
    const link=await sender(browser);
    await reader(browser,link);
    await touch(browser,link);
    await guards(browser,link);
    assert.equal(frames.length,0);
},process.env.CHROME?{channel:'chrome'}:{});
