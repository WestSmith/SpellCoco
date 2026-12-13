// A single pose, drawn in the same 240 × 100 space as Coco on the bed.
// y=77 is the ledge. All the feet, including those furthest from us,
// meet that line. The trip never owns input, a game clock, or a turn.
const CocoWalk=(()=>{
    const NS='http://www.w3.org/2000/svg',pi=Math.PI;
    const ease=t=>t<0?0:t>1?1:t*t*(3-2*t);
    const mix=(a,b,t)=>a+(b-a)*t;
    const line=(node,d)=>node.setAttribute('d',d);
    const fade=(node,v)=>node.setAttribute('opacity',v);
    let running;
    function part(parent,name,attrs){
        const e=document.createElementNS(NS,name);
        for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);
        parent.appendChild(e);
        return e;
    }
    const path=(parent,fill,stroke='none',width=2)=>part(parent,'path',{fill,stroke,'stroke-width':width});

    // The leg bends at two joints. During stance the toe advances backwards
    // in local coordinates at exactly the rate the shoulders travel forwards.
    // Only a lifted paw comes back ahead for its next step.
    function leg(parent,fore,near,phase){
        const group=part(parent,'g',{'data-paw':(near?'near-':'far-')+(fore?'front':'back')});
        const coat=near?'#f4b363':'#df964b',sock=near?'#fff9eb':'#f7dcbd';
        const limb=path(group,coat,'#a65e2c',2),stripe=path(group,'#d47d35');
        const foot=path(group,sock,'#a86237',2),seam=path(group,'none','#dfae87',1.6);
        return ({front,hip,yaw,rise,walk,steps,stride,pivot,turn,roll})=>{
            const u=(steps+phase)%1,stance=.56,swing=(u-stance)/(1-stance);
            const span=stride*stance;
            const dx=walk*span*(u<stance?.5-u/stance:ease(swing)-.5);
            const lift=walk*12*Math.sin(pi*ease(swing));
            // Widen the front feet while he faces us to turn around.
            const side=near?-1:1,apart=side*(4+(fore?15:20)*pivot);
            const root=(fore?front:hip)+side*(fore?7:11)*pivot;
            const push=fore?(near?18:48):30;
            const hang=near&&fore?21*(1-ease(rise*1.7)):0;
            const x=root+dx+apart*rise+yaw*mix(push,fore?5:-7,rise);
            // Pivot one paw at a time. There should always be weight over
            // the ledge, even on the frame looking straight out at us.
            const stepStart=fore?(near?.22:.67):(near?.43:.01);
            const swivel=6*Math.sin(pi*ease((turn-stepStart)/.28));
            const y=77+hang-lift-(near?0:1)-swivel;
            // These three knots are the centre of the upper leg, elbow
            // (or stifle), and wrist (or hock). Round off each change in
            // direction before adding the sock and forward-pointing toes.
            const top=mix(fore?49:45,fore?36:34,rise)+(fore?roll:-roll);
            const knee=mix(root,x,.51)+yaw*(fore?-2:5);
            const hock=mix(root,x,.82)+yaw*(fore?0:-3.5)*rise;
            const k=mix(top,y,.38),h=y-(fore?14:12);
            const w=(fore?10:14)+(1-rise)*(fore?2:6);
            const a=root-w,b=root+w,s=fore?9:11;
            const shift=(x-root)*.21;
            line(limb,`M${a} ${top}C${a} ${top+6} ${knee-s-shift} ${k-5} ${knee-s} ${k}S${hock-7} ${h-4} ${hock-7} ${h}Q${x-6} ${y-7} ${x} ${y-5}Q${x+6} ${y-7} ${hock+7} ${h}C${hock+7} ${h-4} ${knee+s+shift} ${k+5} ${knee+s} ${k}S${b} ${top+5} ${b} ${top}`);
            line(stripe,`M${knee-7} ${k-4}q7 4 13 1q-4 6-13 3Z`);
            // The little cream mitten rolls towards the toes.
            const off=yaw*mix(fore&&near?0:5,3,rise),tip=x+off;
            line(foot,`M${hock-7} ${h}C${hock-7} ${h+5} ${tip-10} ${y-10} ${tip-9} ${y-5}Q${tip-9} ${y} ${tip-4} ${y}L${tip+4} ${y}Q${tip+9} ${y} ${tip+9} ${y-5}C${tip+9} ${y-10} ${hock+7} ${h+6} ${hock+7} ${h}`);
            line(seam,`M${tip-2.6+off} ${y-.8}q-1 -2 0 -4m5 4q-1 -2 0 -4`);
        };
    }

    // His tail unwinds around his rear paws before rising. Both curves
    // share a tangent and the white patch follows the end of the curve.
    function tailShape(group,over){
        const edge=path(group,'none','#9b5125',17),fur=path(group,'none','#f4b363',12.7);
        const bands=path(group,'none','#d77d35',2.9),tip=path(group,'none','#fff9eb',12.7);
        const join=path(over,'none','#f4b363',12);
        const blend=part(over,'circle',{fill:'#f4b363',r:9.65});
        return (direction,rise,time)=>{
            const side=direction,sway=rise*Math.sin(time/175);
            const x=v=>120+side*(v-120);
            const tuck=ease(rise*1.55),wave=ease((rise-.34)/.66);
            const root=[x(mix(34,71,rise)),mix(47,34,rise)];
            // As he looks straight out, the tip sweeps behind his back,
            // below his ears. Otherwise it peeks out like a third ear.
            const dip=19*(1-side*side);
            const mid=[x(45-13*tuck+12*wave),78-33*tuck-23*wave+dip];
            const end=[x(115-99*tuck+2*sway),84-11*tuck-51*wave+sway*5+dip];
            const d1=side*(22-31*tuck-2*wave),d2=9+5*tuck-26*wave;
            const p1=[x(mix(17,54,rise)),mix(58,32,rise)];
            const p2=[mid[0]-d1,mid[1]-d2];
            const p3=[mid[0]+d1,mid[1]+d2];
            const p4=[end[0]-side*mix(23,-5,tuck),end[1]-mix(-3,14,tuck)];
            const arc=`M${root}C${p1} ${p2} ${mid}C${p3} ${p4} ${end}`;
            line(edge,arc);line(fur,arc);
            const at=(a,b,c,d,t)=>[0,1].map(i=>{
                const v=1-t;
                return v*v*v*a[i]+3*v*v*t*b[i]+3*v*t*t*c[i]+t*t*t*d[i];
            });
            const point=u=>u<1?at(root,p1,p2,mid,u):at(mid,p3,p4,end,u-1);
            // Only the fur crosses the join. The outer dark contour stops
            // under the haunch so there is never a circle inside his coat.
            line(join,`M${root}Q${point(.24)} ${point(.51)}`);
            fade(join,ease((Math.abs(side)-.95)/.05));
            blend.setAttribute('cx',root[0]);
            blend.setAttribute('cy',root[1]);
            fade(blend,1-ease((rise-.55)/.06));
            let marks='';
            for(const u of [.57,.88,1.18,1.45]){
                const [cx,cy]=point(u),[nx,ny]=point(u+.02);
                const scale=5/(Math.hypot(nx-cx,ny-cy)||1);
                const dx=(ny-cy)*scale,dy=(cx-nx)*scale;
                marks+=`M${cx-dx} ${cy-dy}Q${cx+dy*.62} ${cy-dx*.62} ${cx+dx} ${cy+dy}`;
            }
            line(bands,marks);
            line(tip,`M${point(1.79)}Q${point(1.91)} ${end}`);
        };
    }

    function drawing(el){
        const rest=el.querySelector('svg.coco-at-rest');
        const rig=part(el,'svg',{viewBox:rest.getAttribute('viewBox'),class:'coco-stride',
            'aria-hidden':'true',fill:'none','stroke-linecap':'round','stroke-linejoin':'round'});
        const bed=part(rig,'g',{});
        const body=rest.firstElementChild.cloneNode(true);
        body.querySelector('.coco-head').remove();
        bed.appendChild(body);
        const standing=part(rig,'g',{});
        const tail=part(standing,'g',{});
        const back=leg(standing,false,false,.5),far=leg(standing,true,false,.75);
        const flank=path(standing,'#f4b363','#9b5125',2.5),collar=path(standing,'#fff8eb');
        const light=path(standing,'#ffcd88'),stripes=path(standing,'#da843b');
        const haunch=leg(standing,false,true,0),arm=leg(standing,true,true,.25);
        const root=part(standing,'g',{});
        const swish=tailShape(tail,root);
        rig.appendChild(bed);
        const head=part(rig,'g',{'data-head':''});
        head.innerHTML=COCO_HEAD;
        const eyes=head.querySelector('.eyes-open'),lids=head.querySelector('.eyes-closed');

        function paint(t,duration,travel,stride){
            const end=duration-t,up=ease((t-100)/253),down=ease((end-73)/264);
            const rise=up*down,weight=ease((t-61)/69)*ease((end-42)/65);
            const turn=Math.max(0,Math.min(1,(774-end)/447)),yaw=Math.cos(pi*turn),pivot=Math.sin(pi*turn);
            const look=1-2*ease((798-end)/449);
            const walk=ease((t-257)/144)*ease((end-685)/165);
            const steps=travel/stride;
            const beat=Math.sin(4*pi*steps)*walk,roll=Math.sin(2*pi*steps)*walk;
            const hip=120-(62-23*rise)*yaw,front=120+(20+14*rise)*yaw;
            const pose={hip,front,yaw,rise,walk,steps,stride,pivot,turn,roll};
            bed.setAttribute('transform',turn<.5?'translate(240 0) scale(-1 1)':'translate(0 0)');
            fade(bed,1-weight);
            fade(standing,Math.min(1,weight*3));

            const trail=1-2*ease((710-end)/392);
            swish(trail,rise,t);
            if(rise<.56&&root.previousSibling!==tail)standing.insertBefore(tail,root);
            else if(rise>=.56&&standing.firstChild!==tail)standing.prepend(tail);
            back(pose);far(pose);
            const r=1-rise,wb=25+13*pivot;
            const lo=Math.min(hip,front)-wb-r*(yaw>0?13:10);
            const hi=Math.max(hip,front)+wb+r*(yaw>0?10:13);
            const y=24-7*rise+1.1*beat,belly=77-23*rise+1.4*beat;
            const radius=21+r*14,edge=37+16*r;
            line(flank,`M${lo} ${edge}Q${lo+1} ${y-1} ${lo+radius} ${y}C104 ${y-.7+roll} 130 ${y+6-roll} ${hi-radius} ${y+2}Q${hi+1} ${y+2} ${hi} ${edge}Q${hi} ${belly+5} ${hi-radius} ${belly}Q119 ${belly-7*rise} ${lo+radius} ${belly}Q${lo} ${belly+5} ${lo} ${edge}Z`);
            line(collar,`M${front-18} 29Q${front} 27 ${front+18} 29L${front+16*yaw} ${belly-2}Q120 ${belly-7*rise} ${hip} ${belly-2}Q${front-12*yaw} ${belly-8} ${front-18*yaw} 29Z`);
            line(light,`M${lo+6} ${y+9}Q${lo+12} ${y} ${lo+37} ${y+2}Q${lo+21} ${y+4} ${lo+19} ${y+9}Z`);
            let marks='';
            for(let i=0;i<5;i++){
                const x=mix(lo+14,hi-23,i/4);
                marks+=`M${x} ${y+2+i*.49}q5 10 4 ${i%2?19:15}q6 -9 4 ${i%2?-19:-15}Z`;
            }
            line(stripes,marks);
            haunch(pose);arm(pose);
            // His gaze leads his shoulders and his tail follows last.
            const size=1-.18*rise;
            const angle=7*look+2*roll-5*pivot;
            const x=120+look*(62.35-5*rise);
            const chin=44-11.4*rise+1.6*beat+3*pivot+4*Math.sin(pi*down);
            head.setAttribute('transform',`translate(${x} ${chin}) rotate(${angle}) scale(${size}) translate(-49 -44)`);
            const open=ease((t-18)/104)*ease((end-39)/161);
            eyes.style.display=open>.21?'inline':'none';
            eyes.setAttribute('transform',`translate(0 ${44*(1-open)}) scale(1 ${open})`);
            lids.style.display=open>.21?'none':'inline';
        }
        return {rig,paint};
    }

    // A short push and brake, with constant speed in between.
    function progress(u){
        return u<=0?0:u>=1?1:u<.2?u*u/.32:u>.8?1-(1-u)*(1-u)/.32:(u-.1)/.8;
    }
    function stop(){
        if(!running)return;
        const {el,rig,raf}=running;
        running=null;
        cancelAnimationFrame(raf);
        rig.remove();
        el.style.removeProperty('translate');
        el.classList.remove('is-walking');
        window.removeEventListener('resize',stop);
        document.removeEventListener('visibilitychange',stop);
    }
    function go(el,left){
        stop();
        const reduced=Comfort.reduced()||document.hidden||!el.querySelector('svg.coco-at-rest');
        const from=!reduced&&el.getBoundingClientRect();
        // The outer button stays in the tab order. We move from its old
        // position to the new one, never interpolating between ±1 scales.
        el.classList.toggle('side-left',left);
        if(!from||!from.width)return 0;
        const to=el.getBoundingClientRect(),dx=from.left-to.left;
        if(Math.abs(dx)<12||Math.abs(to.top-from.top)>2)return 0;
        const distance=Math.abs(dx)*240/from.width;
        const stride=124;
        const duration=1060+Math.max(590,Math.min(1650,distance*2.55));
        const {rig,paint}=drawing(el);
        el.classList.add('is-walking');
        const start=performance.now(),trip=running={el,rig,raf:null};
        function step(now){
            if(running!==trip)return;
            const ms=Math.max(0,now-start);
            if(ms>=duration||Comfort.reduced()||!el.isConnected){stop();return}
            const p=progress((ms-255)/(duration-820));
            el.style.translate=`${dx*(1-p)}px 0`;
            paint(ms,duration,distance*p,stride);
            trip.raf=requestAnimationFrame(step);
        }
        window.addEventListener('resize',stop);
        document.addEventListener('visibilitychange',stop);
        step(start);
        return duration;
    }
    return {go,stop};
})();
