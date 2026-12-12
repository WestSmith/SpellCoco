// Real button paths. No injected identities, history tokens or pairing keys.
const {assert,url,screen,load,shot,audit,run,frames}=require('./helpers.cjs');
const {play}=require('./matches.cjs');
const all=(pages,fn)=>Promise.all(pages.map(fn));
const wait=(pages,fn)=>all(pages,p=>p.waitForFunction(fn));
const saved=p=>p.evaluate(()=>AutoHistory.saved()?.p.id);
const payload=op=>frames.filter(m=>m.type==='bond'&&m.op===op);
const room=async(host,other,first=false)=>{
    await load(host);
    if(first){
        await host.click('#open-setup');await host.click('#mode-host');
        await other.goto(url);await other.waitForFunction(()=>dictFileLoaded);
        await other.click('#open-setup');await other.click('#mode-join');await other.click('#join-Keith');
    }else{
        await host.click('#play-friend');await host.click('#invite-friend');
    }
    await host.waitForFunction(()=>NET.connected);
    if(first)await other.fill('#join-code',await host.evaluate(()=>NET.code));
    else{
        const invite=await host.evaluate(()=>buildShareLink());
        await load(other,invite);
        assert(await other.isVisible('#join-Guest'));
        assert.equal(await other.evaluate(()=>NET.connected),false);
        assert.equal(await other.evaluate(()=>ONLINE_SIDE.type),await other.evaluate(()=>AutoHistory.preferred()));
        await shot(other,'return-invite');
    }
    await other.press('#join-code','Enter');
    await wait([host,other],()=>NET.connected&&NET.oppName&&NET.oppName!==NET.myName);
};
async function pair(pages){
    await room(...pages,true);
    await all(pages,async p=>{
        await p.evaluate(()=>{addCustomWord('MYPURRWORD');STATS.games=17;STATS.wins.Keith=9;STATS.wins.Shawn=8;lsSet('spellcoco.stats',STATS)});
        await p.click('#pair-lobby');await p.waitForSelector('#pair-quick');
        assert.equal(await saved(p),undefined);
    });
    const [a,b]=pages;
    await shot(b,'first-choice');
    if(process.env.AXE)await audit(b);
    await a.focus('#pair-quick');await a.keyboard.press('Enter');
    await b.waitForFunction(()=>document.querySelector('#pair-state').textContent.includes('wants to keep'));
    assert.equal(payload('hello').length,0);
    assert.deepEqual(await all(pages,saved),[undefined,undefined]);
    await b.click('#pair-quick');
    await wait(pages,()=>!!Partners.linked()?.classic&&!!AutoHistory.saved());
    await shot(b,'pair-on');
    const id=await saved(a);
    assert(id&&id===await saved(b));
    await all(pages,p=>p.click('#pair-close'));
    return id;
}
async function begin(pages,id){
    await pages[0].click('#modal-start .btn-start');
    await all(pages,p=>p.waitForFunction(key=>game?.id&&Records.pair(game.id)?.id===key,id));
    await wait(pages,()=>!NET.pendingStart&&NET.connected&&!!Partners.linked());
    assert.equal(await pages[0].evaluate(()=>game.id),await pages[1].evaluate(()=>game.id));
}
async function finish(pages,number,reload=false){
    for(let i=0;i<10;i++){
        const seat=await pages[0].evaluate(()=>game.myTurn?0:1);
        await play(pages[seat],'auto '+number,pages[1-seat]);
        await all(pages,p=>p.waitForFunction(n=>game.turns.length===n&&!NET.pendingMove,i+1));
        if(reload&&i===2){
            const h=payload('hello').length;
            const link=await pages[1].evaluate(()=>buildShareLink());
            await load(pages[1],link);
            await wait(pages,()=>game?.turns.length===3&&!!Partners.linked()&&Records.regular(game.id));
            assert.equal(payload('hello').length,h+2);
        }
    }
    await all(pages,p=>p.waitForFunction(n=>STATS.games===17+n&&Records.pair(game.id)?.rows.length===n,number));
    const [a,b]=await all(pages,p=>p.evaluate(()=>Records.scores(Records.pair(game.id))));
    assert.deepEqual(a,b);
    assert.equal(new Set(a.map(r=>r[0])).size,number);
    assert.equal(payload('words').length,0);
    assert(!JSON.stringify(frames).includes('MYPURRWORD'));
    console.log('Agreed match',number,'saved once, both final scores match.');
}
async function layout(p){
    await p.click('#customize');
    await p.click('#start-comfort');
    assert(await p.isChecked('#comfort-auto'));
    await p.focus('#comfort-auto');await shot(p,'settings-auto');
    if(process.env.AXE)await audit(p);
    await p.setViewportSize({width:320,height:480});
    const css=await p.addStyleTag({content:'html{font-size:200%!important}body *{font-weight:800!important;letter-spacing:.035em!important;line-height:1.4!important}'});
    await p.focus('#comfort-cloud');await p.keyboard.press('Tab');
    assert.equal(await p.evaluate(()=>document.activeElement.id),'comfort-auto');
    assert(await p.evaluate(()=>{
        const e=document.activeElement,r=e.getBoundingClientRect();
        return r.top>0&&document.elementFromPoint(r.left+10,r.top+10)===e&&
            [...document.querySelectorAll('.preferences,.preferences *')].every(x=>!x.offsetWidth||getComputedStyle(x).display==='inline'||x.scrollWidth<=x.clientWidth+2);
    }));
    await shot(p,'settings-auto-double');
    await css.evaluate(e=>e.remove());await p.setViewportSize({width:375,height:667});
    await p.keyboard.press('Escape');
}
async function revoke(pages){
    const [a,b]=pages;
    const tab=await b.context().newPage();
    await load(tab);
    await tab.click('#home-comfort');await tab.uncheck('#comfort-auto');
    await wait(pages,()=>!Partners.linked()&&!Records.binding(game.id));
    assert(!await saved(b));assert(await saved(a));
    await tab.close();
    const link=await a.evaluate(()=>buildShareLink());
    await load(b,link);
    await wait(pages,()=>game&&!game.over&&NET.connected);
    await b.click('#pair-game');
    await b.waitForSelector('#pair-quick');
    await b.click('#pair-other');
    assert(!await b.isChecked('#pair-history'));
    assert(!await b.evaluate(()=>Records.binding(game.id)||Partners.linked()));
    assert.deepEqual(await all(pages,p=>p.evaluate(()=>[STATS.games,Records.pairs()[0].rows.length])),[[19,2],[19,2]]);
    console.log('Opt-out in another tab stops both writers. Reload leaves earlier records intact.');
}
async function guest(host,visitor){
    const greetings=[[],[]];
    [host,visitor].forEach((p,i)=>p.on('websocket',ws=>ws.on('framesent',event=>{
        const m=JSON.parse(event.payload);
        if(m.type==='bond'&&m.op==='hello')greetings[i].push(m.restore);
    })));
    await load(host);await host.click('#play-friend');await host.click('#invite-friend');
    await host.waitForFunction(()=>NET.connected&&NET.myName==='Keith');
    await load(visitor,await host.evaluate(()=>buildShareLink()));
    await visitor.click('#join-Guest');
    await visitor.fill('#join-guest-name','Shawn');await visitor.press('#join-guest-name','Enter');
    await host.waitForFunction(()=>NET.oppName==='Shawn');
    await visitor.click('#pair-lobby');
    await visitor.waitForFunction(()=>document.querySelector('#pair-state').textContent.includes('wants to keep'));
    assert(!await visitor.isVisible('#pair-quick'));
    assert(!await visitor.isVisible('#pair-classic'));
    assert.equal(await visitor.locator('#pair-select option').count(),1);
    assert(!await visitor.evaluate(()=>!!Partners.linked()));
    const count=payload('results').length;
    await visitor.check('#pair-history');
    await host.click('#pair-lobby');
    await host.waitForFunction(()=>document.querySelector('#pair-state').textContent.includes('same saved pair'));
    assert.equal(payload('results').length,count);
    assert.deepEqual(greetings,[[true],[false]]);
    assert.equal(await host.evaluate(()=>!!Partners.linked()),false);
    assert(await saved(host));assert(await saved(visitor));
    console.log('Guest typing a regular name on a previously trusted browser cannot select or restore the regular record.');
}
async function lateArrival(host,other,id){
    await load(host);
    await host.click('#play-friend');await host.click('#invite-friend');
    await host.waitForFunction(()=>NET.connected&&NET.myName==='Shawn');
    const link=await host.evaluate(()=>buildShareLink());
    await host.click('#modal-start .btn-start');
    await host.waitForFunction(()=>game?.id&&NET.rev>=1&&!NET.pendingStart);
    assert(!await host.evaluate(()=>Records.binding(game.id)));
    await load(host,link);
    await host.waitForFunction(()=>game&&NET.connected&&!Partners.linked());
    assert(!await host.evaluate(()=>Records.binding(game.id)));
    await load(other,link);await other.press('#join-code','Enter');
    await all([host,other],p=>p.waitForFunction(key=>game&&Partners.linked()?.id===key&&Records.pair(game.id)?.id===key,id));
    assert.deepEqual(await all([host,other],p=>p.evaluate(()=>STATS.games)),[19,19]);
    console.log('Host started alone and reloaded. History waited for both saved profiles to return.');
}
run(async browser=>{
    const a=await screen(browser),b=await screen(browser,375,667);
    const id=await pair([a,b]);
    await begin([a,b],id);await finish([a,b],1,true);
    await room(b,a);
    await wait([a,b],()=>!!Partners.linked()?.classic);
    assert.deepEqual(await all([b,a],p=>p.evaluate(()=>NET.myName)),['Keith','Shawn']);
    assert.deepEqual(await all([b,a],saved),[id,id]);
    assert(payload('results').length>=2);
    assert(payload('results').every(m=>m.rows.every(r=>r.length===3)));
    await layout(b);
    await begin([b,a],id);await finish([b,a],2);
    await b.click('#btn-rematch');
    await wait([a,b],()=>game&&!game.over&&Records.regular(game.id)&&!NET.pendingStart);
    await shot(b,'rematch');
    await revoke([b,a]);
    await load(a);await a.click('#home-comfort');await a.check('#comfort-auto');
    await lateArrival(a,b,id);
    assert.deepEqual(payload('hello').slice(0,2).map(m=>m.restore),[false,false]);
    assert(payload('hello').slice(2).every(m=>m.restore));
    await guest(b,a);
    assert(!frames.some(m=>['stats','customs'].includes(m.type)));
});
