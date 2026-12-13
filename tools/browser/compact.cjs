// A live turn in two temporary contexts. Keep the same letters while
// changing text size, checking the dictionary and returning to the grid.
const {assert,run,screen,load,shot,url,audit}=require('./helpers.cjs');
const settle=p=>p.evaluate(async()=>{
    await document.fonts.ready;
    for(let i=0;i<4;i++)await new Promise(resolve=>requestAnimationFrame(resolve));
});
async function deal(browser){
    const a=await screen(browser),k=await screen(browser,1360,635);
    const both=fn=>Promise.all([a,k].map(fn));
    await both(async p=>{
        await load(p);
        assert.equal(await p.evaluate(()=>ASYNC_URL),new URL(url).origin.replace('http:','ws:'));
        await p.click('#open-setup');
    });
    await a.click('#rules-play summary');await a.fill('#cfg-start-gems','8');await a.click('#rules-play summary');
    await a.click('#mode-host');await a.waitForFunction(()=>NET.connected&&NET.myName==='Shawn');
    await k.click('#mode-join');await k.click('#join-Keith');
    await k.fill('#join-code',await a.evaluate(()=>NET.code));await k.press('#join-code','Enter');
    await both(p=>p.waitForFunction(()=>NET.connected&&NET.oppName));
    // Seed only the synchronous host deal and refill, leaving all actions,
    // costs, room acknowledgement and selection logic intact.
    const click=(selector,seed)=>a.evaluate(([selector,seed])=>{
        const original=Math.random;
        Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
        try{document.querySelector(selector).click()}finally{Math.random=original}
    },[selector,seed]);
    await click('#modal-start .btn-start',77);
    await both(p=>p.waitForFunction(()=>game&&NET.rev>=1&&!document.querySelector('.round-overlay')));
    const move=await a.evaluate(()=>findBestWord(game.tiles));
    for(const id of move.ids)await a.locator('#grid .tile').nth(id).click();
    await click('#btn-submit',80);
    await both(p=>p.waitForFunction(()=>game?.turns.length===1&&!NET.pendingMove&&NET.rev>=2&&!document.querySelector('.round-overlay')));
    assert.deepEqual(await k.evaluate(()=>[game.myTurn,game.currentPlayer.name,game.currentPlayer.gems]),[true,'Keith',8]);
    const next=await k.evaluate(()=>findBestWord(game.tiles));
    assert(next.ids.length>=5);
    console.log('Opening',move.word,'reply',next.word);
    return {a,k,next,both};
}
async function geometry(p,label,result=false){
    await settle(p);
    const m=await p.evaluate(result=>{
        const q=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)];
        const issues=[],inView=(el,hit=true)=>{
            const r=el.getBoundingClientRect(),parent=el.closest('.side-panel,.grid-panel').getBoundingClientRect();
            const label=el.id||el.className;
            if(!r.width||!r.height||r.left<Math.max(parent.left,0)-1||r.top<Math.max(parent.top,0)-1||
                r.bottom>Math.min(parent.bottom,innerHeight)+1||r.right>Math.min(parent.right,innerWidth)+1)issues.push(label+' clipped');
            if(hit&&!el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))issues.push(label+' covered');
            if(el.tagName!=='INPUT'&&el.scrollWidth>el.clientWidth+2)issues.push(label+' overflowing');
        };
        const open=q('.dict-checker').open;
        for(const s of ['#btn-comfort','#btn-mute','#net-pill','#btn-shuffle','#btn-swap','#btn-hint',
            '#btn-zoomies','#btn-replay','#btn-submit','#btn-clear',...(open?['#dict-check-input','.dict-checker-btn']:['.dict-checker summary'])])inView(q(s),s!=='#net-pill');
        if(q('#jump-dict').offsetWidth)issues.push('redundant dictionary shortcut');
        if(result){
            inView(q('#dict-check-result'),false);
            if(q('#dict-check-result button'))inView(q('#dict-check-result button'));
        }
        for(const el of all('#grid .tile'))inView(el);
        for(const el of all('.player-gems,.cost .ticon,.small-round').filter(el=>el.offsetWidth))inView(el,false);
        const icons=['#btn-mute','#btn-comfort','#net-pill'].map(s=>[q(s).offsetWidth,q(s).offsetHeight]);
        const gem=q('#grid .tile-gem'),art=gem.querySelector('svg');
        const field=q('#dict-check-input'),frame=q('.grid-frame').getBoundingClientRect(),header=q('header').getBoundingClientRect();
        if(open&&field.offsetWidth<Math.min(55,parseFloat(getComputedStyle(field).fontSize)*2))issues.push('narrow lookup field');
        if(header.left>26||innerWidth-frame.right>50+(innerHeight<440?53:0))issues.push('large outer margin');
        inView(q('#coco-lounge'));
        return {issues,tiles:all('#grid .tile').length,balances:all('.player-gems').length,
            jump:q('#jump-back').offsetWidth,icons,gem:gem.offsetWidth,sharp:!!art&&getComputedStyle(art).filter==='none'&&getComputedStyle(gem).filter==='none',
            grid:q('.grid-frame').offsetWidth,scroll:[scrollY,q('.side-panel').scrollTop,q('.grid-panel').scrollTop]};
    },result);
    assert.deepEqual(m.issues,[],label+' '+JSON.stringify(m));
    assert.equal(m.tiles,25);assert.equal(m.balances,2);assert(m.sharp);assert.equal(m.jump,0);
    assert.deepEqual(m.scroll,[0,0,0],label);
    assert.deepEqual(m.icons[1],m.icons[0]);assert.deepEqual(m.icons[2],m.icons[0]);
    return m;
}
run(async browser=>{
    const {a,k,next,both}=await deal(browser);
    await k.evaluate(()=>{
        const sheet=document.createElement('style');sheet.id='reader-style';document.head.append(sheet);
        cocoSayReset();FX.overlayUntil=FX.loungeUntil=0;
    });
    const change=async(width,height,css)=>{
        await k.setViewportSize({width,height});
        await k.evaluate(text=>{document.getElementById('reader-style').textContent=text},css);
        await settle(k);
    };
    const large='html{font-size:175%!important}body *{font-weight:800!important;line-height:1.4!important;letter-spacing:.035em!important}';
    await change(1360,635,large);
    await k.click('#btn-replay');await k.waitForSelector('#modal-replay');
    await k.keyboard.press('Escape');await k.waitForSelector('#modal-replay',{state:'hidden'});
    await k.evaluate(()=>{
        cocoSayReset();FX.overlayUntil=FX.loungeUntil=0;cocoSpeak('QUIZZER? Again? I’m carving a tally into your couch.');_cocoPump();
    });
    await k.waitForSelector('#coco-bubble');await settle(k);
    const clear=p=>p.evaluate(()=>{
        const b=document.querySelector('#coco-bubble').getBoundingClientRect();
        return [...document.querySelectorAll('.player-gems,#btn-clear,#btn-submit,#word-display:not(.empty)')].filter(e=>{
            const r=e.getBoundingClientRect();
            return b.left<r.right&&b.right>r.left&&b.top<r.bottom&&b.bottom>r.top;
        }).map(e=>e.id||e.className);
    });
    assert.deepEqual(await clear(k),[],'The quip should leave both balances visible while the word is empty');
    await k.locator('#grid .tile').nth(next.ids[0]).click();await settle(k);
    assert(await k.isVisible('#coco-bubble'));
    assert(!(await clear(k)).includes('word-display'),'The first tile takes precedence over the quip');
    await k.click('#coco-bubble');
    for(const id of next.ids.slice(1))await k.locator('#grid .tile').nth(id).click();
    const id=next.ids.at(-1),tile='#grid [data-id="'+id+'"]';
    assert.equal(await k.textContent('#word-display'),next.word);
    const reading='html{font-size:30px!important}.side-panel,.grid-panel{scrollbar-gutter:stable}body *{font-weight:800!important}';
    const buttons='body :is(button,div,span,summary,input):not(.tile,.tile *){font-size:24px!important;font-weight:800!important}';
    for(const [width,height,css] of [[1360,635,large],[1528,730,large],[1360,563,large],[1536,755,large],
        [1360,563,buttons],[1360,563,'html{font-size:24px!important}body *{font-weight:800!important}'],
        [1307,569,reading],[1307,735,reading],[871,490,reading],[871,379,reading],[871,377,reading],[871,466,reading],
        [1367,659,'body *{font-size:24px!important;font-weight:800!important}'],
        [1280,720,'html{font-size:150%!important}body *{font-weight:bold!important}'],[1910,945,'']]){
        const label=width+'x'+height;
        await change(width,height,css);
        const book=k.locator('.dict-checker summary');
        if(await k.isVisible('#dict-check-input'))await book.click();
        await geometry(k,label+' closed');
        if(width===871&&height===377)await shot(k,'closed-large-type');
        await book.click();
        const before=await geometry(k,label);
        assert(before.grid>=Math.min(559,Math.floor(.88*height)-1,height-55),label+' board');
        assert(before.gem>=Math.floor(Math.min(24,.039*height)),label+' gem');
        await k.focus(tile);await k.keyboard.press('d');
        assert.equal(await k.evaluate(()=>document.activeElement.id),'dict-check-input');
        for(const word of ['CAT','PURR','CHARACTERISTICS','ZZZZZZZZ','Q']){
            await k.fill('#dict-check-input',word);
            assert.equal(await k.textContent('#dict-check-result'),'','The previous answer remained visible after editing');
            await k.press('#dict-check-input','Enter');
            const answer=await k.textContent('#dict-check-result');
            assert(answer.includes(word),answer);
            if(word==='CAT')assert.match(answer,/is valid/);
            if(word==='PURR')assert(await k.$eval('#dict-check-input',e=>e.scrollWidth<=e.clientWidth+1),label+' clipped a four-letter query');
            if(word==='ZZZZZZZZ')assert.match(answer,/not found/);
            const after=await geometry(k,label+' '+word,true);
            assert.equal(after.grid,before.grid);assert.equal(after.gem,before.gem);
            if(word==='CAT'&&width===1360&&height===635){
                await shot(k,'playing-large-type');if(process.env.AXE)await audit(k);
            }
            if(word==='CAT'&&css===reading)await shot(k,'wide-'+label);
            if(word==='CHARACTERISTICS'&&height===379)await shot(k,'wide-long');
        }
        await k.press('#dict-check-input','Escape');await settle(k);
        assert.equal(await k.evaluate(()=>document.activeElement.dataset.id),String(id));
        assert.deepEqual(await k.evaluate(()=>game.selection.slice()),next.ids);
        assert.equal(await k.evaluate(()=>game.currentPlayer.gems),8);
        console.log(label,'frame',before.grid,'crystal',before.gem,'all actions, answers and tile focus fit');
    }
    await change(1307,735,reading);
    const turn=()=>k.evaluate(()=>JSON.stringify([CONFIG,game.serialize(),game.selection]));
    const beforeSwitch=await turn();
    for(const useWidth of [false,true]){
        await k.click('#btn-comfort');
        await k.setChecked('#comfort-wide',useWidth);
        await k.click('#settings-done');await settle(k);
        assert.equal(await turn(),beforeSwitch,'Changing the width must preserve the selection, board, scores and rules');
        const size=await k.locator('.grid-panel .grid-frame').boundingBox();
        assert(Math.abs(size.width-(useWidth?651:560))<1.1);
        assert.equal(await k.evaluate(()=>document.activeElement.id),'btn-comfort');
    }
    await k.click('#btn-submit');
    await both(p=>p.waitForFunction(()=>game.turns.length===2&&!NET.pendingMove&&NET.rev>=3));
    assert.equal(await a.evaluate(()=>game.lastTurn.steps.at(-1).word),next.word);
});
