const {assert,screen,load,start,staged,shot,audit,run}=require('./helpers.cjs');

// Disposable local game. Include both a points-only turn from a previous
// client and one with a full analysis which must stay secret while playing.
async function sample(p){
    await p.evaluate(()=>{
        game.round=2;
        const player=game.players[1],board=boardCode(game.tiles);
        player.score=64;
        player.wordsPlayed=[
            {round:1,word:'PIETY',score:12,gemCount:4,tiles:[],bestScore:42,swapScore:66},
            {round:2,word:'SAWING',score:52,gemCount:2,tiles:[],wordMult:3,longBonus:10,
                best:{word:'WASHING',score:68},swapBest:{word:'SWINGING',from:'J',to:'G',score:111}}
        ];
        player.abilityLog={2:{swaps:1,gemsSpent:3}};
        game.turns=player.wordsPlayed.map(({word,round,score,gemCount})=>{
            const start=[...board],ids=[0,1,2,3,4,9].slice(0,word.length);
            ids.forEach((id,i)=>start[3*id]=word[i]);
            return {by:1,round,start:start.join(''),end:board,steps:[{k:'word',word,ids,score,gems:gemCount,b:board}]};
        });
        DEF_CACHE.PIETY='Local definition';
    });
    await p.locator('.player-card').nth(1).focus();
    await p.keyboard.press('Enter');
    await p.waitForSelector('#modal-history:not(.hidden)');
}

async function layout(p,name,wide){
    const problems=await p.locator('#modal-history').evaluate((modal,wide)=>{
        const errors=[],rect=e=>e.getBoundingClientRect(),get=s=>modal.querySelector(s);
        const mid=e=>rect(e).top+rect(e).height/2;
        for(const e of modal.querySelectorAll('.modal-content,#history-body,.history-heading,.history-round,.history-play,.history-comparisons,.history-term,.score-letters,button')){
            if(e.scrollWidth>e.clientWidth+2)errors.push('Horizontal overflow in '+(e.id||e.className));
        }
        const close=rect(get('.history-heading button'));
        if(close.width<44||close.height<44||rect(get('h3')).right+8>close.left)errors.push('Close size or gap');
        const total=rect(get('#history-player-name>span:last-child'));
        const title=rect(get('#history-player-name>span:first-child'));
        if(wide&&Math.abs(title.y-total.y)<10&&total.left-title.right>32)errors.push('Total detached from player');
        if(total.right+8>close.left)errors.push('Total overlaps Close');
        let previous=null;
        for(const round of modal.querySelectorAll('.history-round')){
            const title=round.querySelector('h4');
            if(rect(title).height>parseFloat(getComputedStyle(title).lineHeight)*1.5)errors.push('Broken round title');
            const replay=round.querySelector('.history-replay'),word=round.querySelector('.history-play .definable'),score=round.querySelector('.history-play b');
            if(!word)continue;
            if(rect(word).height<44||getComputedStyle(word,'::after').content==='none')errors.push('Definition target too small or missing book');
            const tiles=[...word.querySelectorAll('i')];
            if(tiles.some(el=>getComputedStyle(el).display!=='inline-grid'))errors.push('Changed the word style');
            if(tiles.some(el=>rect(el).right>rect(word).right+1||rect(el).left<rect(word).left-1))errors.push('Letter outside word');
            if(tiles.length<=9&&wide&&tiles.length&&Math.abs(mid(tiles[0])-mid(tiles.at(-1)))>1)errors.push('Short tiles on two lines');
            if(!replay)continue;
            if(wide&&previous!==null&&Math.abs(previous-rect(score).right)>1)errors.push('Unaligned round points');
            previous=rect(score).right;
            if(wide&&Math.abs(close.right-rect(replay).right)>1)errors.push('Close not over Replay');
            if(wide&&Math.abs(mid(replay)-mid(word))>2)errors.push('Replay not centred with word');
            if(wide&&Math.abs(mid(replay)-mid(score))>4)errors.push('Score not centred with replay');
            if(rect(score).top<rect(word).bottom&&rect(score).left<rect(word).right)errors.push('Score overlaps word');
        }
        return errors;
    },wide);
    assert.deepEqual(problems,[],name+' '+problems.join(', '));
}

async function check(b,w,h,style=''){
    const p=await screen(b,w,h),key=k=>p.keyboard.press(k),name=w+(style?'-'+style:'');
    await load(p);await start(p);await staged(p);
    if(style)await p.addStyleTag({content:style==='zoom'?'html{font-size:200%!important}':
        'html,body *{font-size:24px!important;font-weight:800!important;line-height:1.35!important;letter-spacing:.035em!important}'});
    await sample(p);
    await shot(p,'history-'+name);
    await layout(p,name,w>=1000);
    const title=p.locator('#history-player-name>span:first-child');
    assert.equal(await title.textContent(),'Keith’s scorecard');
    assert(await title.evaluate(e=>e.getBoundingClientRect().height <= 2.1 * parseFloat(getComputedStyle(e).lineHeight)),'Broken title');
    if(!style&&w>=320)assert.equal(await p.locator('#history-body .history-round i').evaluateAll(
        els=>els.filter(el=>getComputedStyle(el).display==='inline-grid').length),11,'Both words fit on tiles');
    const dialog=p.locator('#modal-history'),active=selector=>p.evaluate(s=>document.activeElement.matches(s),selector);
    assert.doesNotMatch(await dialog.innerHTML(),/WASHING|SWINGING|J→G/);
    assert(await active('.history-heading button'));
    const label=await p.getByRole('button',{name:'Define PIETY',exact:true}).evaluate(e=>
        [...e.querySelectorAll('i')].map(i=>getComputedStyle(i,'::before').content.replace(/["']/g,'')).join(''));
    assert.equal(label,'PIETY','Visible letters match the spoken word');
    if(process.env.AXE)await audit(p);
    await key('Tab');assert(await active('.history-replay'));
    await key('Enter');assert.equal(await p.textContent('#replay-sub'),'Round 1');
    const replay=p.locator('#modal-replay .modal-content');
    const geometry=()=>replay.evaluate(e=>{
        const top=s=>e.querySelector(s).getBoundingClientRect().top;
        return [e.scrollWidth-e.clientWidth,e.scrollHeight,top('#replay-grid'),top('#replay-play')];
    });
    const first=await geometry();
    assert(first[0]<=2,'Horizontal replay scroll');
    assert(await active('#replay-play'));
    assert.equal(await replay.getByRole('button',{name:'Close replay'}).count(),1);
    await shot(p,'round-view-'+name);
    if(process.env.AXE&&w===1453)await audit(p);
    await key('ArrowRight');assert.match(await p.textContent('#replay-caption'),/^P…/);
    const next=await geometry();
    assert(next.every((v,i)=>Math.abs(v-first[i])<=1),'Replay moved at '+name+' '+JSON.stringify([first,next]));
    await key('Escape');assert(await active('.history-replay'));
    await key('Tab');assert(await active('.definable'));
    await key('Enter');assert.equal(await p.textContent('#define-body'),'Local definition');
    assert.equal(await p.locator('#modal-define').getByRole('button',{name:'Close definition'}).count(),1);
    assert.equal(await p.locator('#define-word').innerText(),'PIETY');
    if(process.env.AXE&&w===1453)await audit(p);
    await key('Escape');assert(await active('.definable'));
    await key('Escape');assert(await active('.player-card[data-seat="1"]'));

    await p.evaluate(()=>{
        const player=game.players[1];
        game.round=50;player.name='AlexandriaBlue';player.score=999999;
        const long={...player.wordsPlayed[1],word:'COUNTERPRODUCTIVE',score:9999,bestScore:12345,
            best:null,swapBest:null,swapScore:54321};
        player.wordsPlayed=[long,...Array.from({length:48},(_,i)=>({...player.wordsPlayed[0],round:i+3}))];
        ['AT','MOONRISE','CATERPILLAR','BUTTERFLY','STARLIT','SUNSET'].forEach((word,i)=>player.wordsPlayed[i+1].word=word);
        game.showPlayerHistory(1);
    });
    await shot(p,'history-long-'+name);
    await layout(p,name+' long',false);
    for(const word of ['AT','MOONRISE','CATERPILLAR']){
        const control=dialog.getByRole('button',{name:'Define '+word,exact:true});
        assert.equal(await control.count(),1);
        assert.equal(await control.textContent(),word);
        assert.equal(await control.locator('i').count(),word.length);
    }
    await key('Shift+Tab');
    assert(await p.evaluate(()=>{const e=document.activeElement,b=e.getBoundingClientRect();
        return e.classList.contains('definable')&&e.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2))}));
    await key('Escape');await key('Enter');
    assert.equal(await p.locator('#history-body').evaluate(e=>e.scrollTop),0);
    await dialog.getByRole('button',{name:'Close word history'}).click();
    assert(await dialog.isHidden());
    console.log(name,'history layout, no spoilers, keyboard, replay, definitions and long games passed');
    await p.context().close();
}

run(async b=>{
    for(const cases of [[[1453,885],[1910,945,'bold'],[320,568]],[[320,568,'zoom'],[568,320,'zoom'],[390,620,'bold']],[[390,844],[475,640,'bold'],[540,840]]]){
        await Promise.all(cases.map(args=>check(b,...args)));
    }
});
