// Check the turn itself, both directions, width changes and the two
// distinct ways of asking for stillness. No production rooms or clocks.
const {run,screen,load,start,staged,assert,shot}=require('./helpers.cjs');
const duel=require('./duel.cjs');
const cat='#coco-lounge';
const frame=p=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true)))));
const switchSides=async p=>p.evaluate(()=>{
    cocoSayReset();game.turnIndex=1-game.turnIndex;quietUI();
    const timer=game._loungeTimer;
    for(let i=0;i<5;i++)quietUI();
    if(game._loungeTimer!==timer)throw Error('A redraw postponed the trip');
});
const settled=async(p,left)=>{
    await p.waitForFunction(left=>{
        const el=document.querySelector('#coco-lounge');
        return !el.querySelector('.coco-stride')&&!el.classList.contains('is-walking')&&
           el.classList.contains('side-left')===left&&el.style.translate===''&&
           getComputedStyle(el.querySelector('.coco-at-rest')).visibility==='visible';
    },left);
};
const travel=async (p,left,label)=>{
    const before=await p.locator(cat).boundingBox();
    await p.focus(cat);await switchSides(p);
    await p.waitForSelector(cat+' .coco-stride',{state:'attached'});
    const check=await p.evaluate(()=>{
        const el=document.getElementById('coco-lounge'),rig=el.querySelector('.coco-stride');
        const s=game.serialize(),state=JSON.stringify(s.tiles);
        const feet=Array.from(rig.querySelectorAll('[data-paw]'));
        const visible=rig.getAttribute('aria-hidden')==='true'&&el.getAttribute('role')==='button';
        const frames=[],contacts=feet.map(()=>new Set());
        const floor=new DOMPoint(0,77).matrixTransform(rig.getScreenCTM()).y;
        return new Promise(resolve=>{
            const next=()=>{
                if(!rig.isConnected){
                    resolve({visible,stillFocused:document.activeElement===el,frames,
                        same:JSON.stringify(game.serialize().tiles)===state,contacts:contacts.map(s=>s.size)});
                    return;
                }
                const b=el.getBoundingClientRect(),a=rig.getScreenCTM();
                const y=new DOMPoint(0,77).matrixTransform(a).y;
                const head=rig.querySelector('[data-head]').getBoundingClientRect();
                const contact=Math.max(...feet.map(f=>f.getBoundingClientRect().bottom));
                frames.push([b.x,b.width,y-floor,head.width,y-contact]);
                feet.forEach((f,i)=>contacts[i].add(f.lastElementChild.getAttribute('d')));
                requestAnimationFrame(next);
            };
            next();
        });
    });
    await settled(p,left);
    const after=await p.locator(cat).boundingBox();
    const dx=after.x-before.x;
    assert(left?dx<0:dx>0);
    assert(check.visible&&check.stillFocused&&check.same,'Preserve the button, focus and board');
    assert.equal(check.contacts.length,4);
    assert(check.contacts.every(n=>n>=4),'All four paws step');
    let prev=0,middle=0;
    for(const [x,w,drop,head,gap] of check.frames){
        const u=(x-before.x)/dx;
        assert(Math.abs(drop)<.75,'feet move vertically off ledge');
        assert(gap<1.5,'all four feet floating during the turn');
        assert(Math.abs(w-before.width)<1&&head>w*.23,'pose flattened');
        assert(u>=prev-.01&&u<=1.01,'changing direction mid-step');
        if(u>.18&&u<.82)middle++;
        prev=u;
    }
    assert(middle>=2,'He must cover the ground between players');
    console.log(label,Math.round(dx)+'px',check.frames.length,'frames',check.contacts,'paw poses');
};
run(async b=>{
    const p=await screen(b,1396,823,{reducedMotion:'no-preference'});
    await load(p);await start(p);await staged(p);await frame(p);
    await settled(p,true);
    await travel(p,false,'Desktop right');
    await travel(p,true,'Desktop left');
    await p.setViewportSize({width:1360,height:635});
    const big=await p.addStyleTag({content:'html{font-size:24px!important}body *{font-weight:800!important}'});
    await frame(p);
    await travel(p,false,'Large text right');
    await shot(p,'steps-compact');
    await big.evaluate(e=>e.remove());
    await p.setViewportSize({width:390,height:844});await frame(p);
    await travel(p,true,'Phone left');
    await travel(p,false,'Phone right');
    await shot(p,'steps-arrival');
    await switchSides(p);
    await p.waitForSelector(cat+' .coco-stride');
    await p.emulateMedia({reducedMotion:'reduce'});
    await settled(p,true);
    assert.equal(await p.evaluate(()=>CocoWalk.go(document.querySelector('#coco-lounge'),false)),0);
    await p.emulateMedia({reducedMotion:'no-preference'});
    // Wait for the system preference change event to unlock the game
    // control. A click on the still-disabled checkbox does nothing.
    await p.waitForFunction(()=>!document.getElementById('comfort-motion').disabled);
    await p.evaluate(()=>{document.getElementById('comfort-motion').click()});
    assert(await p.evaluate(()=>Comfort.reduced()));
    assert.equal(await p.evaluate(()=>CocoWalk.go(document.querySelector('#coco-lounge'),true)),0);
    await p.evaluate(()=>{document.getElementById('comfort-motion').click()});
    await p.evaluate(()=>CocoWalk.go(document.querySelector('#coco-lounge'),false));
    await p.waitForSelector(cat+' .coco-stride');
    await p.setViewportSize({width:1280,height:740});
    await settled(p,false);
    await p.evaluate(()=>CocoWalk.go(document.querySelector('#coco-lounge'),true));
    await p.waitForSelector(cat+' .coco-stride');
    await p.evaluate(()=>retireGame());
    await settled(p,true);
    await p.context().close();

    // A real change of player has two paths: the submitter's endTurn
    // and the remote client's application of the accepted board.
    const {watch,player,both}=await duel(b);
    await both(async tab=>{
        await tab.emulateMedia({reducedMotion:'no-preference'});
        await tab.evaluate(()=>cocoSayReset());
        await settled(tab,true);
    });
    for(const i of [6,7,12])await player.click('#grid .tile[data-id="'+i+'"]');
    await player.click('#btn-submit');
    await both(tab=>tab.waitForSelector('#coco-lounge.is-walking'));
    await both(async tab=>{
        assert.equal(await tab.isVisible('#coco-bubble'),false,'speech followed him across the board');
        assert.equal(await tab.evaluate(()=>game.turns.length),1);
    });
    // Spelling while Coco is moving must still work, including live selection.
    await watch.click('#grid .tile[data-id="4"]');
    await both(tab=>tab.waitForFunction(()=>game.selection.length===1));
    await both(tab=>settled(tab,false));
    await both(tab=>tab.waitForFunction(()=>!NET.pendingMove&&game.turns.length===1));
    await both(tab=>tab.waitForFunction(()=>{
        const bubble=document.querySelector('#coco-bubble');
        return bubble.classList.contains('from-right')&&!bubble.classList.contains('hidden')&&
               bubble.innerText.includes('CAT');
    }));
    console.log('Both seats crossed after CAT and live spelling continued');
    await both(tab=>tab.context().close());
});
