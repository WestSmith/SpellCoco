// Check the drawing, including its viewBox transform. Measuring just the
// container misses a floating cat. Both ends of the ledge count.
const {run,screen,load,start,staged,assert,shot}=require('./helpers.cjs');
const cases=[
    [1453,885],[1280,720],[1910,945,150],[1360,635,150],[999,950],[718,950],
    [1024,768,200],[960,453,150],[871,379,150],[840,482,200],
    [768,1024],[740,360],[660,300,200],[430,932],[390,844],
    [375,667],[320,568],[320,568,200]
];
const settle=p=>p.evaluate(async()=>{
    await document.fonts.ready;
    for(let i=0;i<5;i++)await new Promise(r=>requestAnimationFrame(r));
});
// Compare painted outlines in the actual header's coordinates. The old
// ledge intersected the chin and hid the end of the lower right whisker.
async function checkPortrait(page){
    const issues=await page.locator('header .mark-sm svg').first().evaluate(svg=>{
        const head=svg.querySelector('g[transform]'),face=head.querySelector('path');
        const rail=svg.querySelector(':scope > path[stroke]');
        const paws=Array.from(svg.querySelectorAll(':scope > g[stroke] > path'));
        const whiskers=head.lastElementChild;
        const local=el=>svg.getScreenCTM().inverse().multiply(el.getScreenCTM());
        const scale=m=>Math.hypot(m.a,m.b);
        const samples=(el,visit)=>{
            const length=el.getTotalLength(),m=local(el);
            const radius=scale(m)*Number(el.getAttribute('stroke-width'))/2;
            for(let i=0;i<=Math.ceil(length*2);i++){
                const pt=el.getPointAtLength(Math.min(length,i/2)).matrixTransform(m);
                visit(pt,radius);
            }
        };
        const errors=new Set();
        const top=rail.getPointAtLength(0).matrixTransform(local(rail)).y-
            scale(local(rail))*Number(rail.getAttribute('stroke-width'))/2;
        samples(face,({x,y},r)=>{
            if(y+r>=top)errors.add('chin intersects ledge');
            if(y-r<0||x-r<0||x+r>120)errors.add('clipped head');
        });
        if(paws.length!==2||(whiskers.getAttribute('d').match(/M/g)||[]).length!==4)
            errors.add('expected two paws and four whiskers');
        const inverse=paws.map(el=>local(el).inverse());
        samples(whiskers,(pt,r)=>{
            if(pt.y+r>=top||pt.x-r<0||pt.x+r>120)errors.add('clipped whisker');
            paws.forEach((el,i)=>{
                const pos=pt.matrixTransform(inverse[i]);
                if(el.isPointInFill(pos)||el.isPointInStroke(pos))errors.add('whisker under paw');
            });
        });
        return [...errors];
    });
    assert.deepEqual(issues,[]);
}
run(async b=>{
    const p=await screen(b,1453,885);
    await load(p);await start(p);await staged(p);
    await checkPortrait(p);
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
        await p.waitForFunction(([w,h])=>innerWidth===w&&innerHeight===h&&
            (w>=840||h<=500||document.querySelector('#app').dataset.closer==='stack'),[width,height]);
        await p.evaluate(scale=>{
            scrollTo(0,0);
            document.getElementById('reader').textContent=scale===100?'':
                `html{font-size:${scale}%!important}body *{font-weight:800!important}`;
        },scale);
        await settle(p);
        if(width===390&&scale===100)await checkPortrait(p);
        for(const left of [true,false]){
            await p.evaluate(on=>document.querySelector('#coco-lounge').classList.toggle('side-left',on),left);
            await settle(p);
            const result=await p.evaluate(()=>{
                const get=s=>document.querySelector(s);
                const box=e=>e.getBoundingClientRect(),rect=s=>box(get(s));
                const stage=get('.player-bar-stage'),cat=get('#coco-lounge'),svg=cat.querySelector('svg');
                const pos=(x,y)=>new DOMPoint(x,y).matrixTransform(svg.getScreenCTM());
                const fur=pos(112,77),tail=pos(159,94);
                const paw=new DOMPoint(72,99).matrixTransform(svg.querySelector('.coco-reach').getScreenCTM());
                const line=e=>{
                    const st=getComputedStyle(e,'::after'),r=box(e);
                    if(st.display==='none'||st.content==='none')return null;
                    return r.top+parseFloat(st.top)+parseFloat(st.height)/2;
                };
                const mode=get('#app').dataset.closer,frame=rect('.grid-frame');
                const ledge=mode==='stack'?frame.top:line(cat)??line(stage);
                const issues=[],svgWidth=box(svg).width;
                const art=box(svg.firstElementChild);
                if(innerWidth===1453&&art.height<81)issues.push('desktop resting pose too small');
                if(innerWidth===999&&art.height<69)issues.push('narrow desktop resting pose too small');
                if(innerWidth===718&&art.height<72)issues.push('tablet resting pose too small');
                if(innerWidth===390&&art.height<59)issues.push('phone resting pose too small');
                if(!Number.isFinite(ledge)||ledge>fur.y+1.8||ledge<fur.y-2)issues.push('belly above or below support');
                if(tail.y<=ledge||paw.y<=ledge)issues.push('tail and toes should hang over the edge');
                if(mode==='stack'){
                    if([paw,tail].some(p=>p.x<frame.left||p.x>frame.right))issues.push('off board');
                    if(Math.max(paw.y,tail.y)>rect('#grid').top+.5)issues.push('paw or tail in first row');
                    for(const tag of document.querySelectorAll('#grid .tile:nth-child(-n+5) .tile-multiplier')){
                        if(box(tag).top<Math.max(paw.y,tail.y))issues.push('overhanging multiplier');
                    }
                }
                if([...document.querySelectorAll('.player-score,.player-gems,.player-lastword,.player-name')].some(e=>{
                    const r=box(e);
                    return r.width&&r.height&&[[59,46],[22,12],[89,8],[154,28]].some(([x,y])=>{
                        const tip=pos(x,y);
                        return tip.y>r.top&&tip.y<r.bottom&&tip.x>r.left&&tip.x<r.right;
                    });
                }))issues.push('Coco covering score');
                return {mode,issues,svgWidth,ledge,belly:fur.y,paw:paw.y,tail:tail.y};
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
