// Check the turn itself, both directions, width changes and the two
// distinct ways of asking for stillness. No production rooms or clocks.
const {run,screen,load,start,staged,assert,shot}=require('./helpers.cjs');
const duel=require('./duel.cjs');
const cat='#coco-lounge';
const frame=p=>p.evaluate(async()=>{
    await document.fonts.ready;
    // The visual viewport and layout viewport can finish a resize on
    // different frames, particularly when switching to an ultrawide.
    let stable=0,prev='';
    const el=document.getElementById('coco-lounge');
    for(let i=0;i<100;i++){
        await new Promise(requestAnimationFrame);
        const {x,y,width}=el.getBoundingClientRect();
        const pos=[innerWidth,innerHeight,x,y,width].join(',');
        stable=prev===pos?stable+1:0;
        if(stable>=8)return;
        prev=pos;
    }
    throw Error('The ledge did not settle');
});
const switchSides=async p=>p.evaluate(()=>{
    cocoSayReset();game.turnIndex=1-game.turnIndex;quietUI();
    const timer=game._loungeTimer;
    for(let i=0;i<5;i++)quietUI();
    if(game._loungeTimer!==timer)throw Error('A redraw postponed the trip');
});
const settled=async(p,left)=>{
    await p.waitForFunction(left=>{
        const el=document.querySelector('#coco-lounge');
        return !el.querySelector('.coco-stride')&&!el.matches('.is-walking,.pause-sparkles')&&
           el.classList.contains('side-left')===left&&el.style.translate===''&&
           getComputedStyle(el.querySelector('.coco-at-rest')).visibility==='visible';
    },left);
};
const travel=async (p,left,label)=>{
    await p.focus(cat);await frame(p);
    const before=await p.locator(cat).evaluate(el=>el.getBoundingClientRect().toJSON());
    const field=p.locator('#app .grid-frame:has(#grid)');
    const board=await field.boundingBox();
    await switchSides(p);
    await p.waitForSelector(cat+' .coco-stride',{state:'attached'});
    const check=await p.evaluate(()=>{
        const el=document.getElementById('coco-lounge'),rig=el.querySelector('.coco-stride');
        const s=game.serialize(),state=JSON.stringify(s.tiles);
        const feet=Array.from(rig.querySelectorAll('[data-paw]'));
        const visible=rig.getAttribute('aria-hidden')==='true'&&el.getAttribute('role')==='button';
        const frames=[],contacts=feet.map(()=>new Set());
        const floor=new DOMPoint(0,77).matrixTransform(rig.getScreenCTM()).y;
        // The old rig kept its outer box at full width even as his face
        // shrank 18%. Compare the actual drawing, independent of head tilt.
        const size=node=>{
            const m=node.getScreenCTM();
            return Math.hypot(m.a,m.b);
        };
        const face=rig.querySelector('[data-head] > path');
        const original=size(el.querySelector('.coco-at-rest .coco-head path'));
        const torso=rig.querySelector('[data-flank]');
        const restingWidth=el.querySelector('.coco-at-rest .coco-ribs path').getBBox().width;
        return new Promise(resolve=>{
            const next=now=>{
                if(!rig.isConnected){
                    resolve({visible,stillFocused:document.activeElement===el,frames,
                        same:JSON.stringify(game.serialize().tiles)===state,contacts:contacts.map(s=>s.size)});
                    return;
                }
                const b=el.getBoundingClientRect(),a=rig.getScreenCTM();
                const y=new DOMPoint(0,77).matrixTransform(a).y;
                const coat=torso.getBBox();
                const contact=Math.max(...feet.map(f=>f.getBoundingClientRect().bottom));
                // The first toe mark sits .8 units above the sole, with
                // the far legs another unit back in the picture.
                const prints=feet.map((f,i)=>{
                    const toe=f.lastElementChild,pt=toe.getPointAtLength(0);
                    contacts[i].add(toe.getAttribute('d'));
                    const ground=f.dataset.paw.startsWith('near')?76.2:75.2;
                    // Measure the mark on the page. WebKit's SVG screen CTM
                    // omits the mirror on the enclosing HTML button.
                    return Math.abs(pt.y-ground)<.001?toe.getBoundingClientRect().left:null;
                });
                frames.push([b.x,b.width,y-floor,size(face)/original,y-contact,coat.width/restingWidth,coat.height,now,prints]);
                requestAnimationFrame(next);
            };
            requestAnimationFrame(next);
        });
    });
    await settled(p,left);
    const after=await p.locator(cat).evaluate(el=>el.getBoundingClientRect().toJSON());
    // A stale compact layout can move both the ledge and the board
    // during the turn delay, before the first animated frame is drawn.
    if(label.startsWith('Ultrawide')){
        const finalBoard=await field.boundingBox();
        assert(Math.abs(before.y-after.y)<1,'Ledge height changed during '+label);
        assert(Math.abs(board.width-1302)<1,'Expected the 1440px layout before '+label);
        for(const k of ['x','y','width','height'])assert(Math.abs(board[k]-finalBoard[k])<1,'Board '+k+' changed during '+label);
    }
    const dx=after.x-before.x;
    assert(left?dx<0:dx>0);
    assert(check.visible&&check.stillFocused&&check.same,'Preserve the button, focus and board');
    assert.equal(check.contacts.length,4);
    assert(check.contacts.every(n=>n>=4),'All four paws step');
    let prev=0,planted=0;
    const middle=[];
    for(const [x,w,drop,scale,gap,length,height,now,prints] of check.frames){
        const u=(x-before.x)/dx;
        assert(Math.abs(drop)<.75,'feet move vertically off ledge');
        assert(gap<1.5,'all four feet floating during the turn');
        assert(Math.abs(w-before.width)<1&&Math.abs(scale-1)<.005,'face changed size');
        assert(u>=prev-.01&&u<=1.01,JSON.stringify({label,prev,u,x,from:before.x,to:after.x}));
        if(u>0&&u<1){
            const prior=middle.at(-1);
            if(prior&&now-prior.now<120)prints.forEach((px,i)=>{
                if(px===null||prior.prints[i]===null)return;
                assert(Math.abs(px-prior.prints[i])<.25,'a planted paw slid on the ledge');
                planted++;
            });
            middle.push({x,now,prints});
        }
        if(u>.18&&u<.82){
            assert(length>.97&&height>43,'torso shrank during the walk');
        }
        prev=u;
    }
    const cruise=middle.filter(f=>Math.abs((f.x-before.x)/dx-.5)<.32);
    assert(planted>=4&&cruise.length>=2,'He must step across the ledge');
    const first=cruise[0],last=cruise.at(-1);
    const pace=1000*Math.abs(last.x-first.x)/(before.width*(last.now-first.now));
    // 202–238 units/s in a 240-unit drawing. Allow two percent for
    // sampling the start and finish of the constant-speed section.
    assert(pace>.82&&pace<1.02,'Unexpected pace in drawing widths per second: '+pace);
    console.log(label,Math.round(dx)+'px',check.frames.length,'frames',pace.toFixed(2),'widths/sec',check.contacts,'paw poses');
};
run(async b=>{
    const p=await screen(b,1396,823,{reducedMotion:'no-preference'});
    await load(p);await start(p);await staged(p);await frame(p);
    await settled(p,true);
    // Freeze the actual game drawing, without depending on the refresh rate.
    // At A6 both are visible. At A7 the whiskers have tucked behind the
    // muzzle. By A8 the far eye has also passed behind the bridge.
    const review=await p.evaluate(()=>{
        const el=document.getElementById('coco-lounge'),raf=window.requestAnimationFrame;
        const rest=el.querySelector('.coco-at-rest');
        const stripes=part=>rest.querySelector('[data-markings="'+part+'"]').getAttribute('d').match(/M[^M]+/g);
        const coat=stripes('flank'),tail=stripes('tail');
        const start=performance.now(),clock=Object.getOwnPropertyDescriptor(performance,'now');
        let advance;
        try{
            Object.defineProperty(performance,'now',{configurable:true,value:()=>start});
            window.requestAnimationFrame=fn=>{advance=fn;return 0};
            const duration=CocoWalk.go(el,false);
            const rig=el.querySelector('.coco-stride');
            const head=rig.querySelector('[data-head]');
            const drawn=name=>Array.from(rig.querySelectorAll('[data-'+name+']'),e=>e.getAttribute('d'));
            const issues=new Set(),views=[];
            for(const ms of [0,155,359,380,405,480,560,720,1100,1700,duration-1490,duration-1050,duration-225,duration-32]){
                advance(start+ms);
                if(!rig.isConnected||/NaN|undefined|Infinity/.test(rig.outerHTML))issues.add('invalid pose');
                if(String(drawn('stripe'))!==String(coat)||String(drawn('tail-stripe'))!==String(tail))issues.add('changed stripe');
                const eye=head.querySelector('[data-eye=far]').style.display!=='none';
                const far=head.querySelector('[data-whiskers=far]');
                const whiskers=far.style.display!=='none';
                if(ms===359){
                    const span=far.transform.baseVal.consolidate().matrix.a;
                    if(!(span>0&&span<1))issues.add('whiskers disappeared in one step');
                }
                if(ms===359||ms===380||ms===405||ms===duration-1050)views.push([eye,whiskers]);
                if(ms>=405&&ms<=duration-1490){
                    const nose=head.querySelector('[data-nose]').getBBox();
                    const near=head.querySelector('[data-whiskers=near]');
                    if(eye||whiskers||near.getBBox().x<=nose.x+nose.width)issues.add('feature ahead of nose');
                    if((near.getAttribute('d').match(/M/g)||[]).length!==2)issues.add('visible whisker count');
                }
            }
            return {issues:[...issues],views,counts:[coat.length,tail.length]};
        }finally{
            if(clock)Object.defineProperty(performance,'now',clock);
            else delete performance.now;
            window.requestAnimationFrame=raf;
            CocoWalk.stop();
            el.classList.add('side-left');
        }
    });
    assert.deepEqual(review,{issues:[],views:[[true,true],[true,false],[false,false],[true,true]],counts:[6,5]});
    console.log('Fourteen poses checked for facial features, whiskers and all eleven markings');
    await travel(p,false,'Desktop right');
    await travel(p,true,'Desktop left');
    await p.setViewportSize({width:1360,height:635});
    const big=await p.addStyleTag({content:'html{font-size:24px!important}body *{font-weight:800!important}'});
    await frame(p);
    await travel(p,false,'Large text right');
    await shot(p,'steps-compact');
    await big.evaluate(e=>e.remove());
    await p.setViewportSize({width:3440,height:1440});await frame(p);
    await travel(p,true,'Ultrawide left');
    await travel(p,false,'Ultrawide right');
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
    // One late paint should leave the sky alone. Two consecutive slow
    // ones should pause the background but leave the round indicator live.
    const lights=await p.evaluate(()=>{
        const el=document.querySelector('#coco-lounge'),raf=window.requestAnimationFrame;
        const state=(selector,pseudo)=>getComputedStyle(document.querySelector(selector),pseudo).animationPlayState;
        const read=()=>[state('.star'),state('.tile-gem','::before'),state('.round-pip.current')];
        let paint;
        try{
            window.requestAnimationFrame=fn=>{paint=fn;return 0};
            CocoWalk.go(el,true);
            const t=performance.now();
            paint(t+80);paint(t+96);paint(t+176);
            const isolated=read();
            paint(t+256);
            const slow=read();
            CocoWalk.stop();
            return [isolated,slow,read()];
        }finally{
            window.requestAnimationFrame=raf;
            CocoWalk.stop();
            el.classList.remove('side-left');
        }
    });
    const normal=['running','running','running'];
    assert.deepEqual(lights,[normal,['paused','paused','running'],normal]);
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
