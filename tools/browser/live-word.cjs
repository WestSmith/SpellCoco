// Two real seats on a disposable local relay. A live path is already shared
// with a partner. A word lookup and a request to add it are separate actions.
const {run,screen,assert,load,shot,frames,audit}=require('./helpers.cjs');
const settle=page=>page.evaluate(async()=>{
    for(let i=0;i<4;i++)await new Promise(done=>requestAnimationFrame(done));
});
const layout=p=>p.evaluate(()=>{
    const box=s=>document.querySelector(s).getBoundingClientRect();
    const errors=[];
    for(const s of ['#grid .tile','.player-card','.player-totals','.player-name','#word-display',
        '#score-preview','.btn-ability','#btn-replay','#btn-coco','#btn-zoomies','#game-tools summary','#ingame-room']){
        for(const el of document.querySelectorAll(s)){
            const r=el.getBoundingClientRect();
            if(r.width&&(r.left< -1||r.right>innerWidth+1||el.scrollWidth>el.clientWidth+2))errors.push(s);
        }
    }
    const board=box('.grid-frame');
    if(document.documentElement.scrollWidth>innerWidth+1)errors.push('horizontal page scroll');
    if(innerWidth>=1200){
        if(board.bottom>innerHeight+1||Math.abs(board.height-board.width)>1)errors.push('board');
        if(box('#btn-hint').bottom>innerHeight+1)errors.push('tools');
    }
    if(innerWidth===1453){
        const near=(a,b,msg,tolerance=1)=>{if(Math.abs(a-b)>tolerance)errors.push([msg,a,b])};
        const zone=box('.action-zone'),scores=box('.player-bar'),tools=box('#game-tools');
        near(zone.left,scores.left,'scores');near(zone.right,scores.right,'scores');
        const mid=r=>(r.left+r.right)/2;
        // Measure visible key edges, including the inner padding, and
        // the shared centre of the score, ledge and reference dividers.
        near(tools.left,box('#btn-shuffle').left,'left key and reference');
        near(tools.right,box('#btn-hint').right,'right key and reference');
        near(mid(scores),mid(box('.player-bar-stage')),'scoreboard and ledge',.1);
        near(mid(scores),mid(tools),'scores and reference',.1);
        const a=box('#letter-ref'),b=box('#lw-ref');
        near(b.left,a.right,'reference divider',.1);
        near(a.width,b.width,'equal reference widths');
        near((box('.player-card:first-child').right+box('.player-card:last-child').left)/2,a.right,'player divider',.1);
        if(box('#btn-replay').width&&box('#pair-game').width){
            near(box('#btn-replay').right,a.right,'replay and reference');
            near(box('#pair-game').left,b.left,'pair history and reference');
        }
        if(box('#btn-clear').width)near(box('#btn-clear').right,box('#btn-shuffle').right,'action edges');
        for(const button of ['#btn-coco','#btn-zoomies'])if(box(button).width){
            near(box(button).left,tools.left,button+' left');
            near(box(button).right,tools.right,button+' right');
            const el=document.querySelector(button);
            if(!el.contains(document.querySelector('.coco-row:not(.hidden) .coco-title'))||
                !el.querySelector('.coco-desc')||!el.querySelector('.cost'))errors.push(button+' detached label');
        }
    }
    return {errors,board:[board.x,board.y,board.width,board.height],word:document.querySelector('#word-display').innerText};
});
run(async b=>{
    const watch=await screen(b,1453,885),player=await screen(b,1453,885);
    const both=fn=>Promise.all([watch,player].map(fn));
    await both(async p=>{await load(p);await p.click('#open-setup')});
    await watch.click('#mode-host');
    await watch.waitForFunction(()=>NET.connected&&NET.myName==='Shawn');
    await player.click('#mode-join');await player.click('#join-Keith');
    await player.fill('#join-code',await watch.evaluate(()=>NET.code));
    await player.press('#join-code','Enter');
    await both(p=>p.waitForFunction(()=>NET.connected&&NET.oppName));
    await watch.evaluate(()=>{
        const deal=Game.prototype.generateBoard,rand=Math.random;
        let seed=800;
        Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
        Game.prototype.generateBoard=function(){
            deal.call(this);
            this.turnIndex=this.startIndex=1;
            for(const [i,c] of [[6,'C'],[7,'A'],[12,'T'],[13,'Z'],[17,'S']]){
                this.tiles[i].char=c;this.tiles[i].baseValue=LETTERS[c].val;
            }
        };
        try{document.querySelector('#modal-start .btn-start').click()}
        finally{Game.prototype.generateBoard=deal;Math.random=rand}
    });
    await both(p=>p.waitForFunction(()=>game&&NET.rev>=1&&!document.querySelector('.round-overlay')));
    await both(settle);
    const baseline=await layout(watch);
    assert.deepEqual(baseline.errors,[]);
    assert(await watch.isHidden('#btn-clear')&&await watch.isHidden('#btn-submit'));
    assert(await watch.isVisible('#btn-coco')&&await watch.isDisabled('#btn-hint'));
    assert.equal(await watch.getByRole('button',{name:/Coco Attack 4 treats Limit Keith to 35s/}).count(),1);
    assert.equal(await player.getByRole('button',{name:/Zoomies 4 treats Reroll every letter/}).count(),1);
    assert(await player.isVisible('#btn-submit')&&await player.isDisabled('#btn-submit'));
    const since=frames.length;
    let positions;
    for(const [i,word,found] of [[6,'C',null],[7,'CA',false],[12,'CAT',true],[13,'CATZ',false],[13,'CAT',true],[17,'CATS',true]]){
        await player.locator('#grid .tile').nth(i).click();
        await watch.waitForFunction(word=>document.querySelector('#word-display').innerText===word,word);
        await watch.evaluate(async()=>{
            const wd=document.querySelector('#word-display');
            await Promise.all(wd.getAnimations().filter(a=>a.constructor.name==='CSSTransition').map(a=>a.finished));
        });
        const state=await watch.evaluate(()=>{
            const w=document.querySelector('#word-display'),s=document.querySelector('#score-preview');
            return {msg:s.innerText,letters:getComputedStyle(w).color,ink:getComputedStyle(s).color,hidden:w.getAttribute('aria-hidden')};
        });
        assert.equal(state.hidden,'false');
        if(found===null)assert.match(state.msg,/Keith is spelling/);
        else{
            assert.equal(state.msg,found?'✓ Valid here':'✗ Not found here');
            assert.equal(state.ink,state.letters);
            assert.equal(state.ink,found?'rgb(139, 227, 164)':'rgb(255, 155, 173)');
        }
        assert.equal(await watch.locator('.add-word-btn').count(),0);
        assert.equal(await player.innerText('#btn-submit'),'Submit');
        assert.deepEqual((await layout(watch)).board,baseline.board);
        const now=await player.evaluate(()=>['#word-display','#btn-submit','#btn-shuffle'].map(s=>
            document.querySelector(s).getBoundingClientRect().top));
        positions??=now;
        assert(now.every((v,i)=>Math.abs(v-positions[i])<=1),'Layout moved while spelling '+word+': '+[positions,now]);
        if(word==='CATZ'){
            assert.match(await player.innerText('#score-preview'),/Checks online on submit/);
            await player.focus('.add-word-btn');
            await player.evaluate(()=>quietUI());await settle(player);
            assert(await player.locator('.add-word-btn:focus').count());
            assert.deepEqual((await layout(player)).errors,[]);
            if(process.env.AXE)await audit(player);
            await shot(watch,'watch-unlisted');
            // A private extra on the watching seat updates only its own result.
            await watch.evaluate(()=>{customWords=['CATZ'];rebuildWithCustom()});
            await watch.waitForFunction(()=>document.querySelector('#word-display').classList.contains('listed'));
            assert.match(await player.innerText('#score-preview'),/Checks online/);
            await watch.evaluate(()=>{customWords=[];rebuildWithCustom()});
            await watch.waitForFunction(()=>document.querySelector('#word-display').classList.contains('unlisted'));
        }
    }
    assert(!frames.slice(since).some(m=>/CATZ|wordreq/.test(JSON.stringify(m))),'Unfinished word left the device as text');
    assert.equal(await watch.getByRole('button',{name:/Room .+ Copy/i}).count(),1);
    // Use a private test double. Never write a room code to the system clipboard.
    await watch.evaluate(()=>{
        Object.defineProperty(navigator,'clipboard',{configurable:true,
            value:{writeText:async text=>{window.copiedRoom=text}}});
    });
    await watch.click('#ingame-room');
    await watch.waitForFunction(()=>document.querySelector('#ingame-room-hint').textContent==='Copied');
    assert(await watch.evaluate(()=>window.copiedRoom===NET.code));
    assert.equal(await watch.getByRole('button',{name:/Room .+ Copied/i}).count(),1);
    await shot(watch,'watch-listed');
    if(process.env.AXE)await audit(watch);
    for(const [width,height,css] of [[1910,945,'html,body *{font-size:24px!important;font-weight:800!important;line-height:1.35!important}'],
        [320,568,''],[1453,885,'']]){
        await watch.setViewportSize({width,height});
        const style=await watch.addStyleTag({content:css||'/* default type */'});
        await settle(watch);
        const view=await layout(watch);
        assert.deepEqual(view.errors,[],JSON.stringify(view));
        assert.equal(view.word,'CATS');
        await style.evaluate(el=>el.remove());
    }
    if((process.env.ENGINE||'chromium')==='chromium'){
        await watch.emulateMedia({forcedColors:'active'});await settle(watch);
        assert(await watch.evaluate(()=>{
            const color=s=>getComputedStyle(document.querySelector(s)).backgroundColor;
            return matchMedia('(forced-colors:active)').matches&&
                color('#grid .tile[aria-pressed=true]')!==color('#grid .tile[aria-pressed=false]')&&
                getComputedStyle(document.querySelector('#word-area'),'::before').content==='none';
        }));
        assert.equal(await watch.innerText('#score-preview'),'✓ Valid here');
        await watch.emulateMedia({forcedColors:'none'});
    }
    await player.click('#btn-submit');
    await both(p=>p.waitForFunction(()=>game?.turns.length===1&&!NET.pendingMove));
    await both(settle);
    assert(await watch.isVisible('#btn-submit')&&await player.isHidden('#btn-submit'));
    assert(await watch.isVisible('#btn-replay'));
    assert.deepEqual((await layout(watch)).board,baseline.board);
    await both(p=>p.context().close());
});
