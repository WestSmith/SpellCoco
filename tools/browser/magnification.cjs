// Increase text without enlarging the viewport. Use separate touch contexts
// per size so WebKit starts with the intended portrait or landscape metrics.
const {assert,screen,load,shot,run,frames,audit}=require('./helpers.cjs');
const names=['AlexandriaBlue','RiverstoneGray'],ids=[5,6,7,12,13,18,17];
const code=(s,gems)=>Array.from(s,(ch,i)=>ch+(i===6?'l':i===12?'w':'.')+(gems.includes(i)?'*':'.')).join('');
const board=code('TOLDSQUINTHOZZCSNREDFLENO',[1,3,5,8,9,11,14,17,20]);
const before=code('TOLDSQUINTHOZPCSNREAFLENW',[1,3,5,8,11,14,17,20,24]);
const story={v:1,bonus:Array.from({length:26},(_,i)=>i>=7?15:0),supplied:[13],
    first:{name:names[0],by:0,round:4,board:before,ids:[13,19,24],word:'PAW',score:10,gems:1},
    reply:{name:names[1],by:1,round:4,board,ids,word:'QUIZZER',score:87,gems:2,
        best:{ids:[...ids.slice(0,-1),19],word:'QUIZZED',score:89,gems:1}}
};
const pair={id:'a'.repeat(32),names,kind:'local',rows:[{id:'sample0001',a:1024,b:1025,
    words:[[['FALLING',1]],[['QUIZZER',1]]],pick:story,local:true,owner:1}]};

async function inspect(browser,[width,height,size]){
    const p=await screen(browser,width,height,{isMobile:width<900,hasTouch:true});
    const tag=width+'x'+height+'-'+size;
    await p.addInitScript(({story,pair})=>{
        localStorage.setItem('spellcoco.favourites.v1',JSON.stringify([story]));
        localStorage.setItem('spellcoco.history.v1',JSON.stringify({v:1,pairs:[pair],remember:null,baseline:null}));
        localStorage.setItem('spellcoco.comfort.v1',JSON.stringify({numbers:true,contrast:true,still:true}));
    },{story,pair});
    await load(p);
    await p.evaluate(size=>document.documentElement.style.fontSize=size+'%',size);
    const tap=selector=>p.locator(selector).tap();
    const press=key=>p.keyboard.press(key);
    const check=async selector=>{
        const errors=await p.evaluate(selector=>{
            const active=document.activeElement,problems=[];
            if(!active.matches(selector))return ['Unexpected focus '+active.id];
            const sheet=active.closest('.modal-content'),view=sheet.getBoundingClientRect();
            const b=active.getBoundingClientRect();
            if(sheet.scrollWidth>sheet.clientWidth+1)problems.push('Horizontal scroll');
            if(b.top<view.top-1||b.bottom>view.bottom+1||b.left<view.left-1||b.right>view.right+1)
                problems.push('Focus clipped '+[b.top,b.bottom,view.top,view.bottom]);
            if(!active.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)))problems.push('Covered');
            if(active.type==='checkbox'&&(b.width<24||b.height<24))problems.push('Small checkbox');
            for(const e of sheet.querySelectorAll('[data-close],#pick-share,#pick-refill,#pick-progress,#pick-play')){
                if(!e.offsetWidth)continue;
                const range=document.createRange();range.selectNodeContents(e);
                const lines=range.getClientRects().length;
                if(lines>(e.id==='pick-progress'?2:1))problems.push('Split label '+e.textContent);
            }
            return problems;
        },selector);
        assert.deepEqual(errors,[],tag+' '+selector+' '+errors);
    };
    const tab=async id=>{await press('Tab');await check('#'+id)};
    const capture=async name=>{
        if(process.env.SHOTS)await p.waitForTimeout(220); // Let the touch highlight fade.
        await shot(p,tag+'-'+name);
        if(process.env.AXE&&width===568&&size===200)assert.deepEqual(await audit(p),[]);
    };
    await tap('#open-favourites');await check('#modal-favourites [data-close]');
    await tap('#saved-list button');await check('#pick-share');await capture('story');
    await tap('#pick-reply');await check('#pick-reply');
    await tab('pick-prev');await tab('pick-play');await tab('pick-compare');
    await press('Enter');await check('#pick-compare');
    assert.equal(await p.textContent('#pick-word'),'QUIZZED');
    await capture('compare');
    await press('Enter');await check('#pick-compare');
    await tap('#pick-compare');await check('#pick-compare');
    await tap('#pick-prev');await tap('#pick-next');await check('#pick-play');
    // A person can also scroll back to the board while the player has focus.
    await p.locator('#story-sheet').evaluate(e=>e.scrollTop=0);
    await press('ArrowLeft');assert.equal(await p.locator('#story-sheet').evaluate(e=>e.scrollTop),0);
    await press('Escape');await check('#saved-list button');
    await press('Escape');await check('#open-favourites');
    await tap('#open-album');await tab('album-select');
    await tap('.album-pick');await press('Escape');await check('.album-pick');
    await tap('.album-games summary');await capture('album');
    await press('Escape');await check('#open-album');
    await tap('#play-friend');await tap('#pass-play');
    await p.fill('#seat1-guest-name',names[0]);await p.fill('#seat2-guest-name',names[1]);
    await tap('#pair-lobby');await check('#pair-close');await tab('pair-select');
    await p.selectOption('#pair-select',pair.id);
    await tab('pair-reverse');await press('Space');
    await tab('pair-a');await press('Space');await check('#pair-a');
    assert(await p.isDisabled('#pair-apply'));
    await capture('consent');
    await tab('pair-b');await press('Space');await tab('pair-apply');
    await tap('#pair-name-a');assert(await p.isDisabled('#pair-apply'));
    await tap('#pair-name-a');assert(await p.isEnabled('#pair-apply'));
    await tap('#pair-apply');await check('#pair-close');
    await tab('pair-forget');await press('Enter');await check('#pair-close');
    await press('Escape');await check('#pair-lobby');
    await p.context().close();
    console.log(tag,'· story playback, comparison, album and pair consent passed');
}

run(async browser=>{
    for(const sizes of [[[568,320,200],[320,568,200],[667,375,150]],
        [[740,360,200],[390,844,200],[1024,768,200]],
        [[320,568,100],[667,375,100],[1280,800,100]]])
        await Promise.all(sizes.map(size=>inspect(browser,size)));
    assert.equal(frames.length,0);
},process.env.CHROME?{channel:'chrome'}:{});
