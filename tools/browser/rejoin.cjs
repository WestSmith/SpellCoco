// Three fresh browser profiles, the private preview and a real, saved turn.
// Two players keep their original seats when one moves to a different browser.
const {assert,url,screen,load,run,shot,audit,frames}=require('./helpers.cjs');
const {play}=require('./matches.cjs');
const wait=(pages,fn)=>Promise.all(pages.map(p=>p.waitForFunction(fn)));
const state=p=>p.evaluate(()=>({
    match:game.id, board:boardCode(game.tiles), turn:game.turnIndex, round:game.round,
    players:game.players.map(p=>[p.name,p.score,p.gems]), turns:game.turns
}));
const seat=p=>p.evaluate(()=>[NET.myIndex,NET.myName,game.players[NET.myIndex].name]);
const hello=()=>frames.filter(m=>m.op==='hello').length;
const oldRelay=process.env.LEGACY_RELAY==='1';
async function occupied(page,i,name){
    const selector='#join-as-'+i;
    if(oldRelay){
        assert.equal(await page.innerText(selector),'Rejoin as '+name);
        return;
    }
    const button=page.getByRole('button',{name:name+' Already connected',exact:true,disabled:true});
    await button.waitFor();
    assert.equal(await button.getAttribute('id'),'join-as-'+i);
    assert(await page.isDisabled(selector));
    const count=hello();
    await page.evaluate(s=>document.querySelector(s).click(),selector);
    assert.equal(hello(),count);
}
const status=(p,s)=>p.waitForFunction(text=>document.querySelector('#join-status').textContent.includes(text),s);
async function inView(p,selectors){
    await p.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))});
    const clipped=await p.evaluate(selectors=>{
        const box=document.querySelector('.launch-sheet').getBoundingClientRect();
        return selectors.filter(id=>{
            const button=document.getElementById(id),r=button.getBoundingClientRect();
            return !r.width||r.top<box.top-1||r.bottom>box.bottom+1||button.scrollWidth>button.clientWidth+2||
                !button.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
        });
    },selectors);
    assert.deepEqual(clipped,[], 'A player should see the next step without scrolling');
}
const reading='html{font-size:30px!important}body *{font-weight:800!important}';

async function room(browser){
    const [host,old,next]=await Promise.all([screen(browser),screen(browser),screen(browser,600,720)]);
    await load(host);
    await host.click('#open-setup');await host.click('#mode-host');
    await host.waitForFunction(()=>NET.connected&&NET.myName==='Shawn');
    const link=await host.evaluate(()=>buildShareLink());
    assert(link.startsWith(url+'?game='));
    const code=new URL(link).searchParams.get('game');
    await load(old);await old.setViewportSize({width:1307,height:569});await old.addStyleTag({content:reading});
    await inView(old,['home-join','play-coco','play-friend','home-comfort']);await shot(old,'join-home');
    await old.click('#home-join');
    assert.equal(await old.evaluate(()=>document.activeElement.id),'join-code');
    await inView(old,['join-code','join-go']);
    await shot(old,'join-code');
    const before=hello();
    for(const invalid of ['https://example.invalid/?game='+code,url+'unrelated/?game='+code,link+'&game=XXXX','a/b?game=XXXX','ABC']){
        await old.fill('#join-code',invalid);await old.press('#join-code','Enter');
        await status(old,'Enter a room code');
    }
    await old.fill('#join-code','NOSUCHROOM'+code);await old.click('#join-go');await status(old,'No room found');
    await old.fill('#join-code',link+'&me=Shawn');await old.press('#join-code','Enter');
    await status(old,'Shawn');
    assert.equal(await old.inputValue('#join-code'),code);
    assert.equal(hello(),before);
    await inView(old,['join-Keith','join-go']);
    await old.click('#join-Keith');await inView(old,['join-Keith','join-go']);await shot(old,'join-player');
    await old.click('#join-go');
    await wait([host,old],()=>NET.connected&&NET.oppName&&NET.myName!==NET.oppName);
    assert(!await old.isVisible('#join-go'));
    await host.click('#modal-start .btn-start');
    await wait([host,old],()=>game&&NET.rev>=1&&!NET.pendingStart);
    const pages=[host,old],first=await host.evaluate(()=>game.turnIndex);
    await play(pages[first],'Before switching',pages[1-first]);
    await wait(pages,()=>game.turns.length===1&&!NET.pendingMove);
    const saved=await state(host);
    assert.deepEqual(await state(old),saved);
    assert.deepEqual(await seat(old),[1,'Keith','Keith']);
    const played=hello();
    await load(next,link);
    await next.waitForSelector('#join-as-1');
    await next.setViewportSize({width:871,height:379});await next.addStyleTag({content:reading});
    await inView(next,['join-as-0','join-as-1','join-change']);
    await occupied(next,1,'Keith');
    await occupied(next,0,'Shawn');
    assert(!await next.isVisible('#join-guest-name'));
    assert.equal(hello(),played);
    await shot(next,'rejoin-choose');
    if(process.env.AXE)await audit(next);
    if(oldRelay){
        await next.focus('#join-as-1');await next.keyboard.press('Enter');
        await status(next,'still connected');
        await inView(next,['join-as-1','join-change']);
        assert.equal(await next.innerText('#join-as-1'),'Try again as Keith');
    }else{
        await status(next,'Both players are connected');
        assert.equal(await next.evaluate(()=>document.activeElement.id),'join-status');
        await next.keyboard.press('Tab');
        assert.equal(await next.evaluate(()=>document.activeElement.id),'join-change');
        assert.equal(hello(),played);
    }
    assert.deepEqual(await next.evaluate(()=>[game?.id??null,NET.connected,NET.async,recallId(document.querySelector('#join-code').value)]),[null,false,false,null]);
    await shot(next,'rejoin-busy');
    if(process.env.AXE)await audit(next);
    assert.deepEqual(await state(old),saved);
    await old.close();
    await host.waitForFunction(()=>NET.oppPresent===false);
    if(!oldRelay){
        await status(next,'Keith can rejoin');
        assert.equal(await next.evaluate(()=>document.activeElement.id),'join-change');
        await occupied(next,0,'Shawn');
        assert.equal(await next.innerText('#join-as-1'),'Rejoin as Keith');
        await inView(next,['join-as-0','join-as-1','join-change']);
        await shot(next,'rejoin-keith');
        if(process.env.AXE)await audit(next);
        await next.focus('#join-status');await next.keyboard.press('Tab');
        assert.equal(await next.evaluate(()=>document.activeElement.id),'join-as-1');
        assert.equal(hello(),played);
        await next.keyboard.press('Enter');
    }else{
        assert.equal(hello(),played+1);
        await next.click('#join-as-1');
    }
    await next.waitForFunction(()=>game&&NET.connected&&NET.rev>=1);
    assert.deepEqual(await seat(next),[1,'Keith','Keith']);
    assert.deepEqual(await state(next),saved);
    if(!oldRelay){
        assert.equal(await next.evaluate(()=>NET.oppPresent),true);
        assert.equal(await next.getAttribute('.pdot[data-pi="0"]','aria-label'),'Shawn — online');
    }
    assert.deepEqual(await next.evaluate(()=>[AutoHistory.profile(),!!AutoHistory.saved(),!!Partners.linked(),!!Records.binding(game.id),Records.pairs().length]),['',false,false,false,0]);
    await next.reload();await next.waitForFunction(()=>game&&NET.connected);
    if(!oldRelay)assert.equal(await next.evaluate(()=>NET.oppPresent),true);
    assert.deepEqual(await seat(next),[1,'Keith','Keith']);
    assert.deepEqual(await state(next),saved);
    console.log('Active seat protected. Fresh browser reclaimed the same seat, score, turn and gems after close. No history transfer.');

    // A fresh browser entering a lower-case code can return as the host too.
    const other=await screen(browser,320,480);
    await load(other);await other.click('#play-friend');await other.click('#join-friend');
    await other.fill('#join-code',code.toLowerCase());await other.click('#join-go');
    await other.waitForSelector('#join-as-0');
    await other.addStyleTag({content:'html{font-size:175%!important}body *{font-weight:800!important;letter-spacing:.035em!important;line-height:1.4!important}'});
    await occupied(other,0,'Shawn');
    assert.deepEqual(await other.evaluate(()=>[...document.querySelectorAll('.launch-sheet,#online-join-panel, #online-join-panel button')].filter(e=>e.offsetWidth&&e.scrollWidth>e.clientWidth+2).map(e=>e.id||e.className)),[]);
    await shot(other,'rejoin-large-text');
    await host.close();await next.waitForFunction(()=>NET.oppPresent===false);
    await other.waitForSelector('#join-as-0:enabled');
    await occupied(other,1,'Keith');
    assert.equal(await other.innerText('#join-as-0'),'Rejoin as Shawn');
    await other.press('#join-as-0','Enter');await other.waitForFunction(()=>game&&NET.connected);
    if(!oldRelay)assert.equal(await other.getAttribute('.pdot[data-pi="1"]','aria-label'),'Keith — online');
    assert.deepEqual(await seat(other),[0,'Shawn','Shawn']);assert.deepEqual(await state(other),saved);
    assert(!frames.some(m=>['stats','customs','bond'].includes(m.type)&&m.op!=='grant'));
    await Promise.all([next.close(),other.close()]);
    console.log('Returning host recovered seat zero via code with enlarged, bold text.');
}
async function changes(browser){
    const [host,partner,incoming]=await Promise.all([screen(browser),screen(browser),screen(browser,390,720)]);
    await load(host);await host.click('#open-setup');await host.click('#mode-host');
    await host.waitForFunction(()=>NET.connected&&NET.myName==='Shawn');
    const link=await host.evaluate(()=>buildShareLink());
    const code=new URL(link).searchParams.get('game');
    const attempts=hello();
    await load(incoming);await incoming.click('#home-join');
    // Hold one genuine reply while the player changes the code. A stale
    // response cannot move focus, offer its names or enter the old room.
    await incoming.evaluate(()=>{
        const peek=asyncPeek;
        asyncPeek=(code,cb,...rest)=>{
            asyncPeek=peek;
            peek(code,r=>{window.releasePeek=()=>cb(r)},...rest);
        };
    });
    await incoming.fill('#join-code',code);await incoming.press('#join-code','Enter');
    await incoming.waitForFunction(()=>window.releasePeek!==undefined);
    await incoming.fill('#join-code','DIFFERENT'+code);await incoming.press('#join-code','Enter');
    await status(incoming,'No room found');
    await incoming.evaluate(()=>window.releasePeek());
    assert.match(await incoming.innerText('#join-status'),/No room found/);
    assert.equal(await incoming.evaluate(()=>document.activeElement.id),'join-code');
    await load(incoming,link);await status(incoming,'Shawn');
    await incoming.fill('#join-guest-name','Shawn');await incoming.press('#join-guest-name','Enter');
    await incoming.waitForSelector('#join-as-0');
    await occupied(incoming,0,'Shawn');
    assert.equal(await incoming.innerText('#join-as-1'),'Join as a new player');
    assert.equal(hello(),attempts);
    await incoming.click('#join-as-1');await incoming.fill('#join-guest-name','keith');
    await load(partner,link);await partner.click('#join-Keith');await partner.click('#join-go');
    await wait([host,partner],()=>NET.connected&&NET.oppName);
    // The roster seen by the first visitor is now out of date.
    await incoming.press('#join-guest-name','Enter');
    await incoming.waitForSelector('#join-as-1');
    await occupied(incoming,1,'Keith');
    assert.equal(await incoming.evaluate(()=>NET.async),false);
    await incoming.click('#join-change');
    assert.equal(await incoming.inputValue('#join-code'),'');
    assert.equal(incoming.url(),url);
    assert.equal(await incoming.evaluate(()=>document.activeElement.id),'join-code');
    console.log('A stale lookup, a matching host name and a room filling during entry all required a fresh choice.');

    // Pair through real buttons. A preference for Shawn on one browser
    // cannot claim the Shawn hosting an unrelated room on another.
    const pair=[host,partner];
    for(const p of pair)await p.click('#pair-lobby');
    for(const p of pair)await p.click('#pair-quick');
    await wait(pair,()=>Partners.linked()?.classic&&!!AutoHistory.saved());
    const id=await host.evaluate(()=>AutoHistory.saved().p.id);
    await load(incoming);await incoming.click('#open-setup');await incoming.click('#mode-host');
    await incoming.waitForFunction(()=>NET.connected);
    if(await incoming.evaluate(()=>NET.myName!=='Shawn'))await incoming.click('#side-Shawn');
    await incoming.waitForFunction(()=>NET.myName==='Shawn'&&recallId(NET.code)==='Shawn');
    const secondLink=await incoming.evaluate(()=>buildShareLink());
    const mark=hello();
    await load(host,secondLink);
    await host.waitForSelector('#join-as-0');
    assert.equal(await host.evaluate(()=>AutoHistory.preferred()),'Shawn');
    await occupied(host,0,'Shawn');
    assert.equal(await host.innerText('#join-as-1'),'Join as a new player');
    assert.equal(hello(),mark);
    await shot(host,'rejoin-same-name');
    if(oldRelay){await host.click('#join-as-0');await status(host,'still connected')}
    await host.click('#join-as-1');
    assert.equal(await host.inputValue('#join-guest-name'),'');
    await host.fill('#join-guest-name',"O'Neil");await host.press('#join-guest-name','Enter');
    await wait([incoming,host],()=>NET.connected&&NET.oppName);
    assert.deepEqual(await host.evaluate(()=>[NET.seat,NET.myName,AutoHistory.profile(),AutoHistory.saved().p.id,!!Partners.linked()]),[1,"O'Neil",'',id,false]);
    // Before the board is dealt, the returning host can start the game.
    await incoming.close();await host.waitForFunction(()=>NET.oppPresent===false);
    const fresh=await screen(browser);
    await load(fresh,secondLink);await fresh.waitForSelector('#join-as-0');
    await occupied(fresh,1,"O'Neil");
    await fresh.click('#join-as-0');await status(fresh,'Press Start game');
    assert.equal(await fresh.evaluate(()=>NET.seat),0);
    assert(await fresh.isEnabled('#modal-start .btn-start'));
    await fresh.click('#modal-start .btn-start');
    await wait([host,fresh],()=>game&&NET.connected&&!NET.pendingStart);
    assert.deepEqual(await state(fresh),await state(host));
    await Promise.all([fresh.close(),partner.close(),host.close()]);
    console.log('Saved profile and sole host sharing a name stayed separate. The returning host could start the waiting game.');
}
async function legacy(browser){
    const host=await screen(browser),guest=await screen(browser);
    await load(host);await host.click('#open-setup');await host.click('#mode-host');
    await host.waitForFunction(()=>NET.connected&&NET.myName==='Shawn');
    const link=await host.evaluate(()=>buildShareLink());
    const mark=hello();
    await load(guest,link+'&me=Keith');
    await status(guest,'Shawn is in the room');
    assert.equal(await guest.inputValue('#join-guest-name'),'Keith');
    assert.equal(await guest.evaluate(()=>ONLINE_SIDE.type),'Guest');
    assert.equal(hello(),mark);
    await guest.click('#join-go');
    await wait([host,guest],()=>NET.connected&&NET.oppName);
    await host.click('#modal-start .btn-start');
    await wait([host,guest],()=>game&&NET.connected&&!NET.pendingStart);
    const prior=await state(guest);
    assert.deepEqual(await seat(guest),[1,'Keith','Keith']);
    assert.equal(await guest.evaluate(()=>AutoHistory.profile()),'');
    await load(guest,link+'&me=Shawn');
    await guest.waitForFunction(()=>game&&NET.connected);
    assert.deepEqual(await state(guest),prior);
    assert.deepEqual(await seat(guest),[1,'Keith','Keith']);
    assert.equal(await guest.evaluate(()=>AutoHistory.profile()),'');
    await Promise.all([host.close(),guest.close()]);
    console.log('Legacy invite suggested a guest name. A conflicting link kept the remembered seat without history.');
}
async function availability(browser){
    const [host,old,chooser,rival]=await Promise.all([screen(browser),screen(browser),screen(browser),screen(browser)]);
    await load(host);await host.click('#open-setup');await host.click('#mode-host');
    await host.waitForFunction(()=>NET.connected&&NET.myName==='Shawn');
    const link=await host.evaluate(()=>buildShareLink());
    await load(old,link);await old.click('#join-Keith');await old.click('#join-go');
    await wait([host,old],()=>NET.connected&&NET.oppName);
    await host.click('#modal-start .btn-start');
    await wait([host,old],()=>game&&NET.rev>=1&&!NET.pendingStart);
    const saved=await state(host);
    await old.close();await host.waitForFunction(()=>!NET.oppPresent);
    await load(chooser,link);await status(chooser,'Keith can rejoin');
    await occupied(chooser,0,'Shawn');
    await shot(chooser,'available');
    // No choice through a stale connection, no automatic seat on resume.
    const mark=hello();
    await chooser.focus('#join-as-1');
    await chooser.evaluate(()=>window.dispatchEvent(new Event('offline')));
    await status(chooser,'Offline');
    assert.equal(await chooser.evaluate(()=>document.activeElement.id),'join-status');
    assert(await chooser.isDisabled('#join-as-1'));
    await chooser.evaluate(()=>window.dispatchEvent(new Event('online')));
    await status(chooser,'Keith can rejoin');
    assert(await chooser.isEnabled('#join-as-1'));assert.equal(hello(),mark);
    // An arriving player disables the very button the visitor was about
    // to press. The visitor cannot acquire a different seat with Enter.
    await chooser.focus('#join-as-1');
    await load(rival,link);await rival.click('#join-as-1');
    await rival.waitForFunction(()=>NET.connected&&game);
    await status(chooser,'Both players are connected');
    await occupied(chooser,1,'Keith');
    assert.equal(await chooser.evaluate(()=>document.activeElement.id),'join-status');
    await chooser.keyboard.press('Enter');assert.equal(hello(),mark+1);
    assert.deepEqual(await state(rival),saved);
    await rival.close();await status(chooser,'Keith can rejoin');
    assert.equal(hello(),mark+1);
    await host.close();await status(chooser,'Choose your name');
    assert(await chooser.isEnabled('#join-as-0'));assert(await chooser.isEnabled('#join-as-1'));
    assert.equal(await chooser.innerText('#join-as-0'),'Rejoin as Shawn');
    assert.equal(await chooser.innerText('#join-as-1'),'Rejoin as Keith');
    await shot(chooser,'both-available');
    await chooser.click('#join-change');
    await chooser.evaluate(()=>window.dispatchEvent(new Event('online')));
    assert(await chooser.isVisible('#join-code'));assert(!await chooser.isVisible('#join-return'));
    assert.equal(hello(),mark+1);
    await chooser.close();
    console.log('Arrivals, departures and network recovery updated the chooser. No automatic choice or lost focus.');
}
run(async browser=>{
    await room(browser);await changes(browser);await legacy(browser);
    if(!oldRelay)await availability(browser);
});
