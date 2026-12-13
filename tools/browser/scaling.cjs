// Keep a live turn while changing the effective window and text size. These
// checks cover reflow in Playwright. They do not change the OS or install add-ons.
const {screen,load,start,staged,run,assert,shot}=require('./helpers.cjs');
const scenarios=[
    [1280,800,100],[960,453,100],[960,453,150],[960,467,150],[1024,518,200],
    [840,482,200],[839,482,150],[740,360,125],[640,350,100],[608,284,150],
    [273,110,200],[384,180,150],[390,844,100],[390,844,200],[375,667,100],[320,568,100],[320,568,200],
    [853,423,125],[1024,650,125],[1160,676,200],[1280,678,200],[1280,800,200]
];
async function resize(p,width,height,percent){
    await p.setViewportSize({width,height});
    await p.evaluate(percent=>{
        document.querySelector('#text-test').textContent=percent===100?'':
            `html{font-size:${percent}%!important} body,body *{font-weight:900!important}`;
    },percent);
    await p.waitForFunction(()=>{
        const desktop=matchMedia('(min-width:840px)').matches;
        return document.querySelector('.dict-checker').parentElement.matches(desktop?'.grid-panel':'.side-panel');
    });
    await p.evaluate(()=>document.fonts.ready);
    await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
}
async function inspect(p,w,h,scale,online){
    const name=[w,h,scale,online?'clock':'game'].join('-');
    const stats=await p.evaluate(({scale,online})=>{
        const $=q=>document.querySelector(q),all=q=>[...document.querySelectorAll(q)];
        const box=e=>e.getBoundingClientRect();
        const font=e=>parseFloat(getComputedStyle(e).fontSize);
        const failures=[];
        const test=(ok,what)=>{if(!ok)failures.push(what)};
        const visible=e=>!!e.getClientRects().length;
        const overlap=(a,b)=>{
            const x=box(a),y=box(b);
            return Math.min(x.right,y.right)-Math.max(x.left,y.left)>1&&
                Math.min(x.bottom,y.bottom)-Math.max(x.top,y.top)>1;
        };
        const distinct=(a,b)=>test(!overlap(a,b),'Overlap '+(a.id||a.className)+' / '+(b.id||b.className));
        for(const el of all('header,.logo-row,.dict-checker summary,.player-totals,.player-name,.player-score,.player-gems,.player-card,.turn-tag,#word-area,#word-display,#score-preview,.action-zone,.action-buttons button,.btn-ability,.btn-coco,.coco-info,#grid,#round-indicator').filter(visible)){
            const r=box(el),id=el.id||el.className;
            test(el.scrollWidth<=el.clientWidth+2,'Clipped '+id+' '+(el.scrollWidth-el.clientWidth));
            test(r.left>=-1&&r.right<=innerWidth+1,'Outside window '+id);
            if(el.matches('button'))test(r.width>=43.9&&r.height>=43.9,'Small button '+id);
        }
        for(const player of all('.player-card')){
            const child=s=>player.querySelector(s);
            distinct(child('.player-name'),child('.turn-tag'));
            distinct(child('.player-score'),child('.player-gems'));
        }
        const balances=all('.player-gems').map(e=>box(e).top);
        test(Math.abs(balances[0]-balances[1])<3,'Misaligned balances');
        for(const header of all('header .logo,header .header-right,#timer-display,#net-pill,.sound-controls')){
            if(visible(header))distinct(header,$('#round-indicator'));
        }
        distinct($('.logo'),$('.header-right'));
        distinct($('#word-display'),$('#score-preview'));
        distinct($('#score-preview'),$('#btn-submit'));
        const tile=$('#grid .tile'),letter=tile.firstElementChild,value=tile.querySelector('.tile-value');
        test(all('#grid .tile').length===25&&all('#grid .tile[aria-pressed=true]').length===3,'Board selection');
        test($('#word-display').innerText==='PAW'&&$('#score-preview').innerText.includes('10 points'),'Preview changed');
        const leader=all('.player-card')[0];
        test(leader.querySelector('.player-score').innerText.includes('1048'),'Score changed');
        const board=box($('#grid')),cells=all('#grid .tile').map(box);
        const near=(a,b)=>Math.abs(a-b)<1;
        test(near(cells[0].left,board.left)&&near(cells[0].top,board.top),'Board origin');
        test(near(cells[24].right,board.right)&&near(cells[24].bottom,board.bottom),'Board end');
        for(const [i,t] of all('#grid .tile').entries()){
            const r=cells[i];
            test(near(r.left,cells[i%5].left)&&near(r.top,cells[i-i%5].top),'Misaligned tile '+i);
            test(near(r.width,cells[0].width)&&near(r.height,cells[0].height),'Unequal tile '+i);
            if(i>=5)test(r.top>cells[i-5].bottom,'Rows touch at '+i);
            if(i%5)test(r.left>cells[i-1].right,'Columns touch at '+i);
            test(r.width>=43.9&&r.height>=43.9,'Small tile '+t.dataset.id);
            const v=box(t.querySelector('.tile-value'));
            test(v.right<=r.right+1&&v.bottom<=r.bottom+1,'Point value outside tile '+t.dataset.id);
        }
        const bonus=$('#grid .tile[data-id="12"]');
        test(bonus?.querySelector('.tile-multiplier')?.getAttribute('aria-hidden')==='true'&&
            /double word/.test(bonus.textContent),'Missing spoken word bonus');
        test(font(letter)>=30.3&&font(value)>=15,'Letter or corner type too small');
        if(innerWidth===390&&scale===100){
            test(font(letter)>=font(tile)*1.1,'Main letter did not grow on the phone');
            test(parseFloat(getComputedStyle(letter).webkitTextStrokeWidth)>.4,'Missing extra ink on the phone');
            test(font(value)<font(tile)*.64,'Point value inherited the extra scale');
        }
        if(innerWidth>=1200&&scale===100)test(Math.abs(font(letter)-font(tile))<.1,'Desktop face changed');
        if(innerWidth>=840&&innerHeight>=400){
            // v102's frame is bounded by 88vmin, 560px and the available
            // column. Do not let the dictionary steal height from the board.
            const space=Math.min(1240,innerWidth)-48;
            const board=Math.min(560,Math.min(innerWidth,innerHeight)*.88,space-Math.min(400,Math.max(320,space*.34))-22);
            test(box($('.grid-frame')).width>=board-2,'Frame smaller than the classic layout '+board);
            if(scale===150&&innerWidth===960){
                test(font(letter)>=45.5&&font(value)>=23,'Letters failed to grow');
                test(font(leader.querySelector('.player-score'))>=41.9,'Score failed to grow');
            }
        }
        if(!online&&((innerWidth<=375&&scale===100)||(innerWidth===960&&scale===150)||
            (innerWidth>=1160&&innerHeight>=676&&scale===200))){
            const side=box($('.side-panel')),floor=side.height?side.bottom:innerHeight;
            test(box($('#btn-submit')).bottom<=floor+1,'Submit below usable area '+box($('#btn-submit')).bottom+' > '+floor);
        }
        return {failures,letter:font(letter),value:font(value),score:font(leader.querySelector('.player-score')),board:box($('.grid-frame')).width};
    },{scale,online});
    if(stats.failures.length||(!online&&w===960&&scale===150))await shot(p,'zoom-'+name);
    assert.deepEqual(stats.failures,[],name+' '+JSON.stringify(stats));
    return stats;
}
// A reading style can enlarge letters independently of the page and force
// extra spacing inside every span. Walk every tile on an overflowing board.
// Firefox's native Text Only setting is also a separate manual check.
async function enlargedBoard(p){
    await resize(p,960,467,100);
    await p.evaluate(()=>{
        document.querySelector('#text-test').textContent=`
            #grid .tile {font-size:78px!important}
            #grid .tile::before {font-size:22px!important}
            #grid .tile,#grid .tile span {line-height:1.5!important;font-weight:900!important;letter-spacing:.12em!important}
        `;
        game.focusTile(0,true);
    });
    const walk=Array.from({length:25},(_,i)=>i%10<5?i:i+4-2*(i%5));
    for(const [index,id] of walk.entries()){
        if(index){
            const move=id-walk[index-1];
            await p.keyboard.press(move===5?'ArrowDown':move===1?'ArrowRight':'ArrowLeft');
        }
        const state=await p.evaluate(()=>{
            const e=document.activeElement,rect=n=>n.getBoundingClientRect(),r=rect(e);
            const g=rect(document.getElementById('grid')),panel=rect(document.querySelector('.grid-panel'));
            const f=e.firstElementChild;
            const price=e.querySelector('.tile-value'),mark=e.querySelector('.tile-multiplier');
            const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
            return [Number(e.dataset.id),e.contains(hit),r.top>=Math.max(0,panel.top)-1&&r.bottom<=Math.min(innerHeight,panel.bottom)+1,
                r.top>=g.top-1&&r.bottom<=g.bottom+1,g.height>g.width,
                rect(f).width<r.width+1&&parseFloat(getComputedStyle(f).fontSize)>55,
                rect(price).width<r.width/2, !mark||rect(mark).height<r.height*.28];
        });
        assert.deepEqual(state,[id,true,true,true,true,true,true,true],'Enlarged tile '+id+' '+JSON.stringify(state));
    }
    assert.deepEqual(await p.evaluate(()=>game.selection),[13,19,24]);
    await resize(p,960,467,100);
    assert(await p.evaluate(()=>{
        const g=document.getElementById('grid').getBoundingClientRect();
        return Math.abs(g.height-g.width)<1;
    }),'Normal board is square again');
}
// An extension can enlarge the type while Home is still open, before
// the two players even exist. Test that first layout without a resize.
async function enlargedStart(b){
    const p=await screen(b,320,568,{isMobile:false,hasTouch:false});
    await load(p);
    await p.addStyleTag({content:'html{font-size:200%!important}body,body *{font-weight:900!important}'});
    await start(p);await staged(p);
    await p.evaluate(()=>{
        game.players[0].score=1048;game.players[1].score=963;
        game.players[0].gems=10;game.players[1].gems=9;
        game.updateUI();
    });
    await p.evaluate(()=>document.fonts.ready);
    await p.locator('.player-bar').scrollIntoViewIfNeeded();
    const positions=()=>p.evaluate(()=>{
        const fields=document.querySelectorAll('.player-name,.turn-tag,.player-score,.player-gems');
        const bar=document.getElementById('player-list').getBoundingClientRect();
        return Array.from(fields,e=>{
            const r=e.getBoundingClientRect();
            if(e.scrollWidth>e.clientWidth+2)throw Error('Clipped on first turn '+e.className);
            return [r.left-bar.left,r.top-bar.top,r.width,r.height].map(Math.round);
        });
    });
    const initial=await positions();
    assert.equal(initial.length,8);
    for(const i of [0,1]){
        await p.locator('.player-card').nth(i).hover();
        assert.deepEqual(await positions(),initial,'Scores shifted on hover for seat '+i);
    }
    await p.addStyleTag({content:'body span{line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important}'});
    const balances=await p.locator('.player-gems').evaluateAll(items=>items.map(e=>e.getBoundingClientRect().top));
    assert(Math.abs(balances[0]-balances[1])<3,'Extra line spacing offset one player');
    await p.close();
}
async function check(b){
    await enlargedStart(b);
    const p=await screen(b,1280,800);
    p.setDefaultTimeout(14000);
    await load(p);
    await p.addStyleTag({content:'/* test type */'}).then(el=>el.evaluate(e=>e.id='text-test'));
    await start(p);await staged(p);
    await p.waitForFunction(()=>!document.querySelector('.round-overlay'));
    await p.evaluate(()=>{
        game.players[0].score=1048;game.players[1].score=963;
        game.players[0].gems=10;game.players[1].gems=9;
        [13,19,24].forEach(id=>game.handleTileClick(id));
    });
    const startBoard=await p.evaluate(()=>boardCode(game.tiles));
    const errors=[];
    for(const [w,h,scale] of scenarios){
        await resize(p,w,h,scale);
        for(const online of [false,true]){
            await p.evaluate(online=>{
                // Exercise both indicators simultaneously without connecting.
                game.cocoTimerActive=online;game.timeLeft=21;game.updateTimerDisplay();game.updateUI();
                document.getElementById('net-pill').classList.toggle('hidden',!online);
                window.scrollTo(0,0);
                for(const panel of document.querySelectorAll('.side-panel,.grid-panel'))panel.scrollTop=0;
            },online);
            try{await inspect(p,w,h,scale,online)}catch(e){errors.push(e.message)}
        }
    }
    await p.evaluate(()=>{
        game.cocoTimerActive=false;game.updateTimerDisplay();game.updateUI();
        document.getElementById('net-pill').classList.add('hidden');
    });
    await enlargedBoard(p);
    // Crossing the desktop threshold relocates the dictionary. Keep both
    // the editing caret and the pending selection while it moves.
    const input=p.locator('#dict-check-input');
    await input.fill('PURR');await input.press('ArrowLeft');
    for(const [w,h,scale] of [[839,461,125],[840,461,125],[375,667,200],[960,467,150]]){
        await resize(p,w,h,scale);
        const state=await input.evaluate(i=>{
            const r=i.getBoundingClientRect();
            return [document.activeElement===i,i.value,i.selectionStart,i.selectionEnd,r.top>=-1&&r.bottom<=innerHeight+1];
        });
        if(JSON.stringify(state)!==JSON.stringify([true,'PURR',3,3,true]))errors.push(w+' dictionary focus '+state.join(','));
    }
    if(errors.length)console.error(errors.join('\n'));
    assert.equal(errors.length,0,'Reflow checks failed');
    await input.press('Enter');
    await p.waitForFunction(()=>/PURR/i.test(document.querySelector('#dict-check-result').textContent));
    assert.equal(await p.evaluate(()=>boardCode(game.tiles)),startBoard);
    assert.deepEqual(await p.evaluate(()=>game.selection),[13,19,24]);
    await p.click('#btn-submit');
    await p.waitForFunction(()=>game.players[0].score===1058);
    await p.close();
    console.log(scenarios.length*2,'window, text and clock checks. Enlarged first turn and hover stable. All 25 enlarged tiles reached. Dictionary focus preserved across four layout changes. PAW scored once.');
}
run(check);
