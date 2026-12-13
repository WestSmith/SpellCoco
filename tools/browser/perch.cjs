// Check the drawing, including its viewBox transform. Measuring just the
// container misses a floating cat. Both ends of the ledge count.
const {run,screen,load,start,staged,assert,shot}=require('./helpers.cjs');
const cases=[
    [1453,885],[1280,720],[1910,945,150],[1360,635,150],
    [1024,768,200],[960,453,150],[871,379,150],[840,482,200],
    [768,1024],[740,360],[660,300,200],[430,932],[390,844],
    [375,667],[320,568],[320,568,200]
];
const settle=p=>p.evaluate(async()=>{
    await document.fonts.ready;
    for(let i=0;i<5;i++)await new Promise(r=>requestAnimationFrame(r));
});
run(async b=>{
    const p=await screen(b,1453,885);
    await load(p);await start(p);await staged(p);
    await p.evaluate(()=>{
        cocoSayReset();
        clearTimeout(game._loungeTimer);
        game.players[0].lastWord='CALCIFUGE';
        game.players[1].lastWord='WANIER';
        game.updateUI();
        const sheet=document.createElement('style');
        sheet.id='reader';document.head.append(sheet);
    });
    const failures=[];
    for(const [width,height,scale=100] of cases){
        await p.setViewportSize({width,height});
        await p.evaluate(scale=>{
            document.getElementById('reader').textContent=scale===100?'':
                `html{font-size:${scale}%!important}body *{font-weight:800!important}`;
        },scale);
        await settle(p);
        for(const left of [true,false]){
            await p.evaluate(on=>document.querySelector('#coco-lounge').classList.toggle('side-left',on),left);
            await settle(p);
            const result=await p.evaluate(()=>{
                const get=s=>document.querySelector(s);
                const box=e=>e.getBoundingClientRect(),rect=s=>box(get(s));
                const stage=get('.player-bar-stage'),cat=get('#coco-lounge'),svg=cat.querySelector('svg');
                const pos=(x,y)=>new DOMPoint(x,y).matrixTransform(svg.getScreenCTM());
                const fur=pos(112,77),paw=pos(82,99),tail=pos(159,92);
                const line=e=>{
                    const st=getComputedStyle(e,'::after'),r=box(e);
                    if(st.display==='none'||st.content==='none')return null;
                    return r.top+parseFloat(st.top)+parseFloat(st.height)/2;
                };
                const mode=get('#app').dataset.closer,frame=rect('.grid-frame');
                const ledge=mode==='stack'?frame.top:line(cat)??line(stage);
                const issues=[],width=box(svg).width;
                if(innerWidth===1453&&width<175)issues.push('desktop resting pose too small');
                if(innerWidth===390&&width<134)issues.push('phone resting pose too small');
                if(!Number.isFinite(ledge)||ledge>fur.y+1.8||ledge<fur.y-2)issues.push('belly above or below support');
                if(tail.y<=ledge||paw.y<=ledge)issues.push('tail and toes should hang over the edge');
                if(mode==='stack'){
                    if([paw,tail].some(p=>p.x<frame.left||p.x>frame.right))issues.push('off board');
                    if(paw.y>rect('#grid').top+.5)issues.push('paw in first row');
                }
                if([...document.querySelectorAll('.player-score,.player-gems,.player-lastword,.player-name')].some(e=>{
                    const r=box(e);
                    return r.width&&r.height&&[[59,46],[22,12],[89,8],[154,28]].some(([x,y])=>{
                        const tip=pos(x,y);
                        return tip.y>r.top&&tip.y<r.bottom&&tip.x>r.left&&tip.x<r.right;
                    });
                }))issues.push('Coco covering score');
                return {mode,issues,width,ledge,belly:fur.y,paw:paw.y,tail:tail.y};
            });
            if(result.issues.length){
                failures.push({width,height,scale,left,...result});
                console.log(JSON.stringify(failures.at(-1)));
                await shot(p,`perch-${width}-${height}-${scale}-${left?'left':'right'}`,true);
            }
        }
    }
    assert.deepEqual(failures,[]);
    console.log(cases.length*2,'rests checked across both seats');
    await p.context().close();
});
