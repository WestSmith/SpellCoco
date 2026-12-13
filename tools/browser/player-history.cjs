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
        for(const e of modal.querySelectorAll('.modal-content,#history-body,.history-heading,.history-round,.history-play,.history-comparisons,button')){
            if(e.scrollWidth>e.clientWidth+2)errors.push('Horizontal overflow in '+(e.id||e.className));
        }
        const close=rect(get('.history-heading button'));
        if(close.width<44||close.height<44||rect(get('h3')).right+8>close.left)errors.push('Close size or gap');
        for(const round of modal.querySelectorAll('.history-round')){
            const replay=round.querySelector('.history-replay'),word=round.querySelector('.history-play .definable'),score=round.querySelector('.history-play b');
            if(!word||!replay)continue;
            if(wide&&Math.abs(mid(replay)-mid(word))>2)errors.push('Replay not centred with word');
            if(wide&&Math.abs(mid(replay)-mid(score))>4)errors.push('Score not centred with replay');
            if(rect(score).top<rect(word).bottom&&rect(score).left<rect(word).right)errors.push('Score overlaps word');
        }
        return errors;
    },wide);
    assert.deepEqual(problems,[],name+' '+problems.join(', '));
}

async function check(b,w,h,style=''){
    const p=await screen(b,w,h),key=k=>p.keyboard.press(k),name=w+(style==='zoom'?'-zoom':'');
    await load(p);await start(p);await staged(p);
    if(style)await p.addStyleTag({content:style==='zoom'?'html{font-size:200%!important}':
        'html,body *{font-size:24px!important;font-weight:800!important;line-height:1.35!important;letter-spacing:.035em!important}'});
    await sample(p);
    await shot(p,'history-'+name);
    await layout(p,name,w>=1000);
    const dialog=p.locator('#modal-history'),active=selector=>p.evaluate(s=>document.activeElement.matches(s),selector);
    assert.doesNotMatch(await dialog.innerHTML(),/WASHING|SWINGING|J→G/);
    assert(await active('.history-heading button'));
    if(process.env.AXE)await audit(p);
    await key('Tab');assert(await active('.history-replay'));
    await key('Enter');assert.equal(await p.textContent('#replay-sub'),'Round 1');
    await key('ArrowRight');assert.match(await p.textContent('#replay-caption'),/^P…/);
    await key('Escape');assert(await active('.history-replay'));
    await key('Tab');assert(await active('.definable'));
    await key('Enter');assert.equal(await p.textContent('#define-body'),'Local definition');
    await key('Escape');assert(await active('.definable'));
    await key('Escape');assert(await active('.player-card[data-seat="1"]'));

    await p.evaluate(()=>{
        const player=game.players[1];
        game.round=50;player.name='AlexandriaBlue';player.score=999999;
        const long={...player.wordsPlayed[1],word:'COUNTERPRODUCTIVE',score:9999,bestScore:12345,
            best:null,swapBest:null,swapScore:54321};
        player.wordsPlayed=[long,...Array.from({length:48},(_,i)=>({...player.wordsPlayed[0],round:i+3}))];
        game.showPlayerHistory(1);
    });
    await shot(p,'history-long-'+name);
    await layout(p,name+' long',false);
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
    for(const cases of [[[1453,885],[1910,945,'bold'],[320,568]],[[320,568,'zoom'],[568,320,'zoom'],[390,620,'bold']]]){
        await Promise.all(cases.map(args=>check(b,...args)));
    }
});
