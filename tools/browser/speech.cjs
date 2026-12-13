// A four-line score used to take clicks intended for the next player's
// Submit button. Exercise the real queue with Extra time, not a fake overlay.
const {assert,run,screen,load,start,staged,shot,audit}=require('./helpers.cjs');
const settle=p=>p.evaluate(async()=>{
    await document.fonts.ready;
    await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(done))));
});
const speak=async(p,lines=4)=>{
    await p.evaluate(n=>{
        cocoSayReset();FX.overlayUntil=FX.loungeUntil=0;
        for(const line of ['HEFTIER → +47 pts','Long word! +15 bonus included','Best possible: 55 pts',
            '🔄 With a swap: 78 pts was possible'].slice(0,n))cocoSay(line,false,'last');
        _cocoPump();
    },lines);
    await settle(p);
};
const coords=p=>p.evaluate(()=>['#grid','#word-display','#btn-clear','#btn-submit'].map(s=>{
    const {x,y,width,height}=document.querySelector(s).getBoundingClientRect();
    return [x,y,width,height];
}));
async function check(p,full){
    const report=await p.evaluate(()=>{
        const $=s=>document.querySelector(s),msg=$('#coco-bubble');
        const r=msg.getBoundingClientRect(),button=$('#btn-submit').getBoundingClientRect();
        const visible=e=>{
            const a=e.getBoundingClientRect();
            return e.contains(document.elementFromPoint(a.x+a.width/2,a.y+a.height/2));
        };
        return {
            clipped:[...msg.children].some(line=>line.scrollWidth>line.clientWidth+1),
            message:visible(msg)&&r.x>=0&&r.right<innerWidth+1&&r.top>=0&&r.bottom<innerHeight+1,
            submit:visible($('#btn-submit'))&&visible($('#btn-clear'))&&(r.bottom<=button.y||r.y>=button.bottom),
            board:[...document.querySelectorAll('#grid .tile,#word-display,#score-preview')].every(visible),
            path:game.selection.slice(),points:game.calculateCurrentScore().score
        };
    });
    assert(!report.clipped&&report.message&&report.submit,JSON.stringify(report));
    if(full)assert(report.board,'A tile, word or score was covered');
    assert.deepEqual(report.path,[13,19,24]);assert.equal(report.points,10);
}
async function play(b,w,h,percent,seat,full=true){
    const p=await screen(b,w,h,{hasTouch:true});
    await load(p);await start(p);await staged(p);
    await p.evaluate(({seat,percent})=>{
        document.querySelectorAll('.round-overlay').forEach(e=>e.remove());
        const speech=document.querySelector('#comfort-speech');
        speech.value='3';speech.dispatchEvent(new Event('change'));
        if(percent!==100)document.documentElement.style.fontSize=percent+'%';
        const state=game.serialize();
        state.turnIndex=seat;state.startIndex=0;
        retireGame();game=Game.fromState(state);game.activate();
        for(const id of [13,19,24])game.handleTileClick(id);
        game.focusTile(24,true);
    },{seat,percent});
    await settle(p);
    if(!full)await p.evaluate(()=>document.querySelector('#btn-submit').scrollIntoView({block:'end'}));
    await settle(p);
    const baseline=await coords(p);
    assert.equal(await p.evaluate(()=>Comfort.speech()),3);
    await speak(p,1);
    await check(p,full);
    assert.deepEqual(await coords(p),baseline);
    await p.tap('#coco-bubble');
    assert(!await p.isVisible('#coco-bubble'),'A tap should dismiss Coco once');
    if(!full)await p.evaluate(()=>document.querySelector('#btn-submit').scrollIntoView({block:'end'}));
    await settle(p);await speak(p);
    await check(p,full);
    const id=[w,h,percent,seat].join('-');
    await shot(p,'speech-'+id);
    if((w===682||w===960)&&percent===200){
        const detail=await p.evaluate(()=>{
            const rect=e=>e.getBoundingClientRect();
            const b=document.querySelector('#coco-bubble'),r=rect(b);
            const title=rect(b.querySelector('b'));
            const covered=[...document.querySelectorAll('.player-score,.player-gems,.sound-controls,#coco-lounge,.jump-row')].filter(e=>{
                const t=rect(e);
                return t.width&&t.top<r.bottom&&t.bottom>r.top&&t.right>r.left&&t.left<r.right;
            });
            return {overlap:covered.map(e=>e.id||e.className),whole:title.top>=r.top&&title.bottom<=r.bottom};
        });
        assert.deepEqual(detail,{overlap:[],whole:true},id+' score '+JSON.stringify(detail));
    }
    if(w===1280&&percent===100){
        assert(await p.evaluate(()=>document.getElementById('coco-bubble').classList.contains('speech-by')));
        const a=await p.locator('#player-list .active').boundingBox(),m=await p.locator('#coco-bubble').boundingBox();
        assert(m.x+m.width<=a.x||m.x>=a.x+a.width,'Active scorecard was obscured');
        if(process.env.AXE&&!seat)await audit(p);
    }
    if(full){
        await p.focus('#grid [data-id="24"]');
        await p.keyboard.press('d');await p.keyboard.type('PURR');
        await p.keyboard.press('Escape');await settle(p);
        assert.equal(await p.evaluate(()=>document.activeElement.dataset.id),'24');
        assert(await p.isVisible('#coco-bubble'));
        await check(p,true);
    }
    await p.focus('#coco-bubble');
    assert.equal(await p.evaluate(()=>COCO_SAY.hideTimer),null);
    assert.match(await p.getAttribute('#coco-bubble','aria-label'),/HEFTIER[\s\S]*78 pts/);
    const visible=await p.textContent('#coco-bubble');
    assert.equal(await p.getByRole('button',{name:visible+' · Dismiss Coco’s message',exact:true}).count(),1);
    await p.evaluate(()=>{const el=document.querySelector('#coco-bubble');el.scrollTop=el.scrollHeight});
    await p.keyboard.press('Escape');assert(!await p.isVisible('#coco-bubble'));
    if(!full)await p.evaluate(()=>document.querySelector('#btn-submit').scrollIntoView({block:'end'}));
    await settle(p);await speak(p);
    assert.equal(await p.evaluate(()=>document.getElementById('coco-bubble').scrollTop),0);
    await check(p,full);
    // No forced click and no waiting for the speech to expire.
    assert(await p.isVisible('#coco-bubble'));
    const before=await p.evaluate(()=>game.currentPlayer.score);
    await p.tap('#btn-submit',{timeout:2500});
    assert.deepEqual(await p.evaluate(i=>[game.turns.length,game.players[i].score,game.turnIndex],seat),[1,before+10,1-seat]);
    await p.context().close();
    console.log(id,'· active message, focus, dismissal, Submit exactly once');
}
// Check the drawn tail, not just the message's rectangle. The previous
// viewport fallback could pass every gameplay check while hiding the logo.
async function phone(b){
    const p=await screen(b,390,844,{hasTouch:true});
    await load(p);await start(p);await staged(p);
    const sizes=[[390,844],[844,390],[320,568],[375,667],[667,375],[430,932],
        [932,430],[390,844,155],[320,568,200],[768,1024]];
    for(const seat of [0,1]){
        await p.evaluate(seat=>{
            const s=game.serialize();
            s.turnIndex=seat;s.players[0].lastWord='PIETY';s.players[1].lastWord='SAWING';
            retireGame();game=Game.fromState(s);game.activate();
            for(const id of [13,19,24])game.handleTileClick(id);
        },seat);
        for(const [w,h,percent=100] of sizes){
            await p.setViewportSize({width:w,height:h});
            await p.evaluate(n=>{
                document.documentElement.style.fontSize=n+'%';
                window.scrollTo(0,0);
            },percent);
            await settle(p);
            const base=await coords(p);
            for(const kind of ['score','quip']){
                if(kind==='score')await speak(p);
                else{
                    await p.evaluate(()=>{
                        cocoSayReset();FX.overlayUntil=FX.loungeUntil=0;
                        cocoSpeak('Carry on. I’m supervising.');_cocoPump();
                    });
                    await settle(p);
                }
                const id=[w,h,percent,seat,kind].join('-');
                const info=await p.evaluate(()=>{
                    const $=s=>document.querySelector(s),box=e=>e.getBoundingClientRect();
                    const msg=$('#coco-bubble'),r=box(msg),stage=box(msg.parentNode);
                    const tail=getComputedStyle(msg.parentNode,'::before');
                    const x=stage.left+parseFloat(tail.left),y=stage.top+parseFloat(tail.top);
                    const right=x+parseFloat(tail.width),bottom=y+parseFloat(tail.height);
                    const cat=box($('#coco-lounge')),left=msg.classList.contains('from-left');
                    const avoid=['header','#grid','#word-display','#btn-submit','#timer-display','#coco-lounge'];
                    const hidden=avoid.filter(s=>{
                        const t=box($(s));
                        return t.width&&t.height&&t.left<r.right&&t.right>r.left&&t.top<r.bottom&&t.bottom>r.top;
                    });
                    return {
                        hidden,tail:tail.content!=='none'&&tail.pointerEvents==='none'&&
                            x<r.right&&right>r.left&&bottom>r.top&&y<r.bottom&&
                            Math.abs((left?x:right)-(left?cat.right:cat.left))<12&&
                            y<cat.bottom&&bottom>cat.top,
                        fits:r.top>=0&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth+1&&
                            r.height>=44&&msg.scrollWidth<=msg.clientWidth+1,
                        scroll:msg.scrollHeight-msg.clientHeight,style:msg.className
                    };
                });
                if(w===390&&percent===100)await shot(p,'phone-'+id);
                assert(info.fits&&info.tail&&!info.hidden.length,id+' '+JSON.stringify(info));
                if(percent===100)assert(info.scroll<=1,id+' '+JSON.stringify(info));
                assert.deepEqual(await coords(p),base,id+' moved the board or controls');
            }
            await p.evaluate(()=>dismissCocoBubble());
            assert.equal(await p.evaluate(()=>getComputedStyle(document.querySelector('.player-bar-stage'),'::before').content),'none');
        }
    }
    console.log('Phone speech · both seats, scores and quips, '+sizes.length+' sizes and text settings');
    await p.context().close();
}
run(async b=>{
    await phone(b);
    for(const args of [[1280,900,100,0],[1280,900,100,1],[1024,580,150,0],[960,467,200,1],
        [682,326,200,0],[390,844,100,1],[320,568,200,0,false],[384,180,200,1,false]])await play(b,...args);
});
