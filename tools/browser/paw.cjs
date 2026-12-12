// Play the six supplied stories and a full new deal. The seed belongs only
// to the browser lab. All input, scoring, refill and rerendering use the game.
const {run,screen,load,assert,shot,audit,frames}=require('./helpers.cjs');
const tile=i=>'#paw-grid .tile[data-id="'+i+'"]';
const snapshot=p=>p.evaluate(()=>JSON.stringify({
    local:Object.entries(localStorage).sort(),session:Object.entries(sessionStorage).sort(),
    state:game?.serialize(),settings:CONFIG
}));
const focus=p=>p.evaluate(()=>document.activeElement.id||document.activeElement.dataset.id);
async function row(p,m){
    assert.equal(await p.textContent('#paw-spelling'),m.word);
    assert.equal(await p.textContent('#paw-value'),m.score+' points · '+m.gems+(m.gems===1?' treat':' treats'));
    const order=await p.$$eval('#paw-grid [data-path]',ns=>ns.sort((a,b)=>+a.dataset.path-+b.dataset.path).map(e=>+e.dataset.id));
    assert.deepEqual(order,m.ids);
}
async function stories(b){
    const p=await screen(b,1366,800,{hasTouch:true});
    await load(p);
    const click=s=>p.click('#paw-'+s),text=s=>p.textContent('#paw-'+s),key=k=>p.keyboard.press(k);
    await p.click('#open-album');
    const expected=await p.evaluate(()=>Paw.collection());
    assert.equal(expected.length,6);
    const before=await snapshot(p);
    await p.click('#album-paw');
    assert.equal(await focus(p),'paw-title');
    assert(await p.$eval('#modal-album',e=>e.inert));
    await shot(p,'paw-first');
    if(process.env.AXE)await audit(p);
    await click('help');
    assert(await p.isVisible('#modal-paw-guide'));
    if(process.env.AXE)await audit(p);
    await key('Escape');
    assert.equal(await focus(p),'paw-help');
    await p.evaluate(()=>{soundEnabled=false;window.sounds=0;playPurr=()=>sounds++});
    await click('pet');
    assert(await p.$eval('#paw-pet',e=>e.classList.contains('purring')));
    assert.equal(await p.evaluate(()=>sounds),0);
    for(const [i,story] of expected.entries()){
        const {square,frames:turns}=story;
        const end=turns.at(-1),secret=turns.map(m=>m.board[3*square]).join('');
        assert.equal(await text('counter'),'Story '+(i+1)+' of 6');
        assert.equal(await p.locator('#paw-grid .tile').count(),25);
        assert.equal(await p.getAttribute('#paw-grid .paw-spot','data-id'),String(square));
        assert.equal(await p.locator('#paw-trace button:disabled').count(),turns.length-1);
        assert(await p.isDisabled('#paw-prev'));
        for(const [n,m] of turns.slice(0,-1).entries()){
            await row(p,m);
            assert.equal(await text('trace button[aria-current]'),secret[n]);
            await click('next');
        }
        assert.equal(await focus(p),String(square));
        assert(await p.isDisabled('#paw-check'));
        assert.equal(await text('spelling'),'Use the '+secret.at(-1));
        assert(!await p.isVisible('#paw-done'));
        assert(!(await p.innerText('#modal-paw')).includes(end.word));
        if(i===0){
            if(process.env.AXE)await audit(p);
            await shot(p,'paw-try');
        }
        await click('review');await row(p,turns.at(-2));await click('next');
        for(const id of end.ids)await p.tap(tile(id));
        await row(p,end);await click('check');
        assert(await p.isVisible('#paw-done'));
        await row(p,end);
        assert.equal(await text('trace'),secret);
        assert(!await p.isVisible('#paw-compare'));
        await click('trace button:first-of-type');await row(p,turns[0]);
        await click('trace button:last-of-type');await row(p,end);
        await click('again');assert(await p.isDisabled('#paw-check'));
        await click('reveal');await row(p,end);
        if(i<5)await click('more');
        console.log('Story',i+1,'· tap, submit, revisit, reveal');
    }
    await click('again');
    await p.click(tile(0));await p.click(tile(24));assert.match(await text('instruction'),/touching/);
    await p.click(tile(1));await click('check');assert.match(await text('instruction'),/Include/);
    await click('clear');assert.equal(await focus(p),'16');
    for(const k of ['ArrowRight','Space','ArrowLeft','Enter','Backspace'])await key(k);
    assert.equal(await text('spelling'),'J');
    await key('Escape');assert(await p.isDisabled('#paw-check'));
    for(const k of ['ArrowRight','Space','ArrowLeft','Space','ArrowDown','Space','Control+Enter'])await key(k);
    assert(await p.isVisible('#paw-compare'));
    assert.match(await text('instruction'),/You added JOY/);
    const joy={word:'JOY',score:12,gems:1,ids:[17,16,21]};
    await click('new');await row(p,joy);
    assert.equal(await p.getAttribute('#paw-new','aria-pressed'),'true');
    assert.match(await text('old'),/36 points · 2 treats/);
    assert.match(await text('new'),/12 points · 1 treat/);
    if(process.env.AXE)await audit(p);
    await click('old');await row(p,expected.at(-1).frames.at(-1));await click('again');
    const xy=async i=>{const r=await p.locator(tile(i)).boundingBox();return [r.x+r.width/2,r.y+r.height/2]};
    await p.mouse.move(...await xy(17));await p.mouse.down();
    await p.mouse.move(...await xy(16),{steps:4});await p.mouse.move(...await xy(21),{steps:4});await p.mouse.up();
    await row(p,joy);
    await click('check');await click('new');await shot(p,'paw-compare');
    await click('more');assert.match(await text('counter'),/1 of 6/);
    await click('older');assert.match(await text('counter'),/6 of 6/);
    await click('newer');assert.match(await text('counter'),/1 of 6/);
    await p.evaluate(()=>{soundEnabled=true});
    await click('pet');assert.equal(await p.evaluate(()=>sounds),1);
    await key('Escape');
    assert.equal(await focus(p),'album-paw');
    assert.equal(await p.locator('#paw-grid .tile').count(),0);
    assert.equal(await snapshot(p),before,'Viewing stories changed storage or gameplay');
    await key('Escape');assert.equal(await focus(p),'open-album');
    await p.context().close();
    console.log('Keyboard, drag, help, mute, purr, both paths, focus return and no writes');
}
async function realGame(b){
    const p=await screen(b,1280,900);
    await load(p);
    await p.click('#play-friend');await p.click('#pass-play');
    for(const [i,n] of ['Ari','Bea'].entries()){
        const input='#seat'+(i+1)+'-guest-name';
        await p.fill(input,n);await p.press(input,'Tab');
    }
    await p.evaluate(()=>{
        let first=true,seed=932701844;
        Math.random=()=>{
            if(first){first=false;return .25}
            seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;
            return (seed>>>0)/4294967296;
        };
    });
    await p.click('#modal-start .btn-start');
    for(let i=0;i<10;i++){
        await p.waitForFunction(()=>game&&!document.querySelector('.round-overlay'));
        assert.equal(await p.evaluate(()=>{Paw.open(game);return Paw.active()||Paw.find(game)}),null);
        const ids=await p.evaluate(()=>findWordCandidates(game.tiles).at(-1).ids);
        for(const id of ids)await p.locator('#grid .tile').nth(id).click();
        await p.click('#btn-submit');
    }
    await p.waitForSelector('#modal-gameover');
    assert.match(await p.textContent('#pick-intro'),/hidden word/);
    const before=await snapshot(p);
    await p.click('#pick-offer');
    assert.match(await p.textContent('#pick-paw-label'),/together/);
    await shot(p,'paw-earned');
    await p.click('#pick-paw');
    assert.equal(await p.textContent('#paw-counter'),'Your game');
    const match=await p.evaluate(()=>Paw.find(game));
    assert.equal(match.square,18);
    for(const m of match.frames.slice(0,-1)){await row(p,m);await p.click('#paw-next')}
    await p.click('#paw-reveal');await row(p,match.frames.at(-1));
    assert.equal(await p.textContent('#paw-trace'),'PAW');
    await shot(p,'paw-from-game');
    await p.click('#paw-more');assert.match(await p.textContent('#paw-counter'),/1 of 6/);
    await p.click('#paw-older');assert.equal(await p.textContent('#paw-counter'),'Your game');
    await p.keyboard.press('Escape');assert.equal(await focus(p),'pick-paw');
    assert.equal(await snapshot(p),before);
    await p.click('#pick-save');
    assert.match(await p.textContent('#pick-notice'),/hidden word is only available in this recap/);
    assert.deepEqual(await p.evaluate(()=>JSON.parse(localStorage.getItem('spellcoco.favourites.v1'))),[
        await p.evaluate(()=>Picks.clean(Picks.choose(game)))
    ]);
    await p.keyboard.press('Escape');assert.equal(await focus(p),'pick-offer');
    assert.equal(await p.textContent('#pick-notice'),'');
    await p.click('#btn-rematch');
    await p.waitForFunction(()=>game&&!game.over);
    assert(!await p.evaluate(()=>Paw.active()||Paw.find(game)));
    assert(!await p.evaluate(()=>document.querySelector('#pick-paw').classList.contains('offered')));
    assert.equal(await p.textContent('#pick-intro'),'');
    assert.equal(await p.locator('#paw-grid .tile').count(),0);
    await p.context().close();
    console.log('Ten real turns · earned PAW, six examples, repeat visit and clean rematch');
}
run(async b=>{
    await stories(b);await realGame(b);
    assert.equal(frames.length,0);
});
