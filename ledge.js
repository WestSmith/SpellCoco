// The ledge is at y=77 in the same 240 × 100 space as the resting cat.
// Walking never owns input, a game clock, or a turn.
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

    // Four alternating paw lifts per stride. Put whole steps on the ledge
    // instead of squeezing an arbitrary distance into a fixed duration.
    // Two beats to get up to speed and two to come to rest. The area under
    // each ramp is one beat at cruise speed.
    const swing=1.64,stance=4-swing;
    function crossing(distance){
        const lifts=Math.max(5,Math.round(distance/33+3-swing));
        const beats=lifts-1+swing,unit=distance/(beats-2);
        const speed=166+40*ease((distance-430)/390); // drawing units per second
        const beat=1000*unit/speed;
        const riseTime=510,turnTime=900,foldTime=490;
        const arrival=riseTime+beats*beat;
        const duration=arrival+turnTime+foldTime;
        // Integral of smoothstep. Velocity and acceleration are continuous
        // at take-off, at the start of the straight, and at touchdown.
        const ramp=u=>u*u*u*(1-u*.5)*2;
        const at=b=>b<=0?0:b>=beats?distance:b<2?unit*ramp(b/2):
            b>beats-2?distance-unit*ramp((beats-b)/2):unit*(b-1);
        return {duration,arrival,riseTime,turnTime,lifts,beat,beats,at};
    }

    // Aim for the middle of each support interval in world coordinates.
    // The paw stays there until lift-off even as the body accelerates.
    function footfall(track,order,b){
        const start=order+4*Math.floor((b-order)/4);
        const a=track.at(start-stance/2),z=track.at(start+swing+stance/2);
        // A repeating gait would leave one rear paw already in the air
        // on departure and start a phantom step just before the turn.
        const u=start<0?1:start>=track.lifts?0:ease((b-start)/swing);
        return {
            dx:mix(a,z,u)-track.at(b),
            lift:11*Math.sin(pi*u)*Math.min(1,(z-a)/65)
        };
    }

    // On the way round each paw takes two shorter steps, one to face
    // the room, one to turn back in. Leave weight on a front or rear
    // paw through the handoff. The head leads and the white tip trails.
    function pivotFoot(near,fore,turn,x){
        const lead=fore?(near?0:.06):(near?.26:.20);
        const follow=fore?(near?.76:.5):(near?.5:.69);
        const across=ease((turn-lead)/(near?.24:.29));
        const around=ease((turn-follow)/(near?.24:.29));
        const outward=fore?20:32;
        const half=120+(near?-outward:outward);
        const finish=(fore?67:178)+(near?-5:5);
        return {
            x:mix(mix(x,half,across),finish,around),
            lift:8*(Math.sin(pi*across)+Math.sin(pi*around))
        };
    }

    function leg(parent,fore,near,order){
        const group=part(parent,'g',{'data-paw':(near?'near-':'far-')+(fore?'front':'back')});
        const coat=near?'#f4b363':'#df964b',sock=near?'#fff9eb':'#f7dcbd';
        const limb=path(group,coat,'#a65e2c',2),stripe=path(group,'#d47d35');
        const foot=path(group,sock,'#a86237',2),seam=path(group,'none','#dfae87',1.6);
        return ({front,hip,yaw,rise,track,b,pivot,turn,roll,reach})=>{
            const side=near?-1:1;
            const root=(fore?front:hip)+side*(fore?13:18)*pivot;
            const step=footfall(track,order,b);
            const planted=(fore?173:62)+side*5+step.dx;
            const around=pivotFoot(near,fore,turn,planted);
            const tuck=120+yaw*(fore?(near?38:68):-32);
            const off=yaw*mix(fore&&near?0:5,3,rise);
            const tip=mix(tuck+off,around.x,rise),x=tip-off;
            const hang=near&&fore?reach*(1-ease(rise*1.7)):0;
            const y=77+hang-step.lift-(near?0:1)-around.lift;
            // The upper leg, elbow (or stifle), and wrist (or hock).
            // The back knee goes forward as the front elbow goes back.
            const top=mix(fore?47:43,fore?30:26,rise)+(fore?roll:-roll);
            const knee=mix(root,x,.45)+yaw*(fore?-3:8);
            const hock=mix(root,x,.84)+yaw*(fore?1:-4.5)*rise;
            const k=mix(top,y,.43),h=y-(fore?15:13);
            const w=(fore?12:17)+(1-rise)*(fore?1:4);
            const a=root-w,right=root+w,s=fore?10.5:13;
            const shift=(hock-root)*.13;
            line(limb,`M${a} ${top}C${a} ${top+6} ${knee-s-shift} ${k-5} ${knee-s} ${k}S${hock-8} ${h-4} ${hock-8} ${h}Q${x-6} ${y-7} ${x} ${y-5}Q${x+6} ${y-7} ${hock+8} ${h}C${hock+8} ${h-4} ${knee+s+shift} ${k+5} ${knee+s} ${k}S${right} ${top+5} ${right} ${top}`);
            line(stripe,`M${knee-8} ${k-3}q7 4 15 1q-5 6-15 3Z`);
            // Keep the toe itself planted, including during push-off.
            line(foot,`M${hock-8} ${h}C${hock-8} ${h+5} ${tip-11} ${y-10} ${tip-10} ${y-5}Q${tip-10} ${y} ${tip-4} ${y}L${tip+4} ${y}Q${tip+10} ${y} ${tip+10} ${y-5}C${tip+10} ${y-10} ${hock+8} ${h+6} ${hock+8} ${h}`);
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
        return (direction,rise,time,travel,turn)=>{
            const side=direction,sway=rise*Math.sin(time/470);
            const x=v=>120+side*(v-120);
            // Keep his white tip curled forward until the hips have moved
            // clear. Unwind from the base, then let the tip follow through.
            const tuck=ease(rise);
            const lift=ease(travel/85)*(1-ease(turn/.43));
            const follow=ease((travel-14)/99)*(1-ease((turn-.025)/.42));
            const dip=-19*(1-side*side);
            const root=[x(mix(34,48,rise)),mix(47,30,rise)];
            const mid=[x(mix(45,12,tuck)-11*lift),78-29*tuck-26*lift+dip+3*sway];
            const end=[x(115-77*tuck-87*follow+2*sway),84-24*tuck-30*follow+4*sway+1.8*dip];
            const d1=side*(22-23*tuck-19*lift),d2=9+11*tuck-32*lift+2*sway+.42*dip;
            const p1=[x(mix(17,24,rise)),mix(58,27,rise)];
            const p2=[mid[0]-d1,mid[1]-d2];
            const p3=[mid[0]+d1,mid[1]+d2];
            const p4=[end[0]-side*(23-2*tuck-27*follow),end[1]+3-3*tuck-17*follow];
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

    function drawing(el,track,high,reach){
        const rest=el.querySelector('svg.coco-at-rest');
        const rig=part(el,'svg',{viewBox:rest.getAttribute('viewBox'),class:'coco-stride',
            'aria-hidden':'true',fill:'none','stroke-linecap':'round','stroke-linejoin':'round'});
        const bed=part(rig,'g',{});
        const body=rest.firstElementChild.cloneNode(true);
        body.querySelector('.coco-head').remove();
        bed.appendChild(body);
        const standing=part(rig,'g',{});
        const tail=part(standing,'g',{});
        const back=leg(standing,false,false,1),far=leg(standing,true,false,2);
        const flank=path(standing,'#f4b363','#9b5125',2.5),collar=path(standing,'#fff8eb');
        flank.setAttribute('data-flank','');
        const light=path(standing,'#ffcd88'),stripes=path(standing,'#da843b');
        const haunch=leg(standing,false,true,3),arm=leg(standing,true,true,0);
        const root=part(standing,'g',{});
        const swish=tailShape(tail,root);
        rig.appendChild(bed);
        const head=part(rig,'g',{'data-head':''});
        head.innerHTML=COCO_HEAD;
        const eyes=head.querySelector('.eyes-open'),lids=head.querySelector('.eyes-closed');

        const gaze=part(eyes,'g',{});
        const pupils=eyes.querySelector('ellipse')?.parentElement;
        if(pupils?.nextElementSibling)gaze.append(pupils,pupils.nextElementSibling);
        function paint(t,b,travel){
            const {arrival,duration,turnTime}=track;
            const end=duration-t;
            const up=ease((t-137)/355),down=ease((end-115)/390);
            const rise=up*down,weight=ease((t-96)/85)*ease((end-73)/98);
            const turn=Math.max(0,Math.min(1,(t-arrival)/turnTime));
            const yaw=Math.cos(pi*turn),pivot=Math.sin(pi*turn);
            const look=1-2*ease((t-arrival+90)/(turnTime+36));
            const walk=ease(b/2)*ease((track.beats-b)/2);
            const bounce=Math.sin(pi*b)*walk,roll=Math.sin(pi*b/2)*walk;
            const hip=120-(62-7*rise)*yaw,front=120+(20+24*rise)*yaw;
            const pose={hip,front,yaw,rise,track,b,pivot,turn,roll,reach};
            bed.setAttribute('transform',turn<.5?'translate(240 0) scale(-1 1)':'translate(0 0)');
            fade(bed,1-weight);
            fade(standing,Math.min(1,weight*3));

            const trail=1-2*ease((t-arrival-46)/(turnTime-25));
            swish(trail,rise,t,travel,turn);
            if(rise<.56&&root.previousSibling!==tail)standing.insertBefore(tail,root);
            else if(rise>=.56&&standing.firstChild!==tail)standing.prepend(tail);
            back(pose);far(pose);
            // Keep his long back, deep chest and full rump when he stands.
            const r=1-rise,wb=31+14*pivot;
            const lo=Math.min(hip,front)-wb-r*(yaw>0?10:3);
            const hi=Math.max(hip,front)+wb+r*(yaw>0?3:10);
            const y=24-14*rise+1.15*bounce,belly=77-21*rise+1.2*bounce;
            const radius=32+r*9,edge=36+19*r;
            const middle=(lo+hi)/2,arch=1.6*roll*yaw;
            // A rounded haunch rises and falls against the shoulder.
            line(flank,`M${lo} ${edge}
                C${lo+1} ${y+8} ${lo+17} ${y+arch} ${lo+radius} ${y+arch}
                C${middle-13} ${y-3+arch} ${middle+11} ${y+4-arch} ${hi-radius} ${y+2-arch}
                Q${hi-2} ${y+2-arch} ${hi} ${edge}
                Q${hi} ${belly+5} ${hi-radius} ${belly}
                Q${middle} ${belly-5*rise} ${lo+radius} ${belly}
                Q${lo+1} ${belly+6} ${lo} ${edge}Z`);
            const white=front-24*yaw,neck=21+13*r;
            line(collar,`M${white} ${neck}Q${front} ${neck-2} ${front+23*yaw} ${neck+5}
                L${front+18*yaw} ${belly-2}Q${middle} ${belly-5*rise} ${hip} ${belly-2}
                Q${front-15*yaw} ${belly-7} ${white} ${neck}Z`);
            line(light,`M${lo+9} ${y+12}Q${lo+19} ${y+1+arch} ${lo+44} ${y+2+arch}Q${lo+24} ${y+5} ${lo+19} ${y+11}Z`);
            let marks='';
            for(let i=0;i<5;i++){
                const x=mix(lo+25,hi-31,i/4);
                const lean=(i-2)*2.8+.6*roll;
                marks+=`M${x} ${y+2+i*.48+arch*(1-i/2)}q${5+lean} 9 ${4+lean} ${i%2?19:14}q${6-lean} -9 ${4-lean} ${i%2?-19:-14}Z`;
            }
            line(stripes,marks);
            fade(stripes,1-.93*pivot*pivot);
            haunch(pose);arm(pose);
            // Same face at every point. He raises his head, keeps a little
            // side-to-side rhythm in the shoulders, then leads with his gaze.
            const angle=look*(7-5*rise)+1.3*roll-2*pivot;
            const x=120+look*(62.35+11*rise);
            const eyeY=44-(44-high)*rise+.85*bounce+2*pivot+2*Math.sin(pi*down);
            head.setAttribute('transform',`translate(${x} ${eyeY}) rotate(${angle}) translate(-49 -44)`);
            // Let his eyes find the other player just before his first step.
            const glance=rise*(1-2*ease((t-arrival+205)/turnTime));
            gaze.setAttribute('transform',`translate(${glance} 0)`);
            const open=ease((t-22)/156)*ease((end-62)/229);
            eyes.style.display=open>.43?'inline':'none';
            eyes.setAttribute('transform',`translate(0 ${44*(1-open)}) scale(1 ${open})`);
            lids.style.display=open>.43?'none':'inline';
        }
        return {rig,paint};
    }

    function stop(){
        if(!running)return;
        const {el,rig,raf}=running;
        running=null;
        cancelAnimationFrame(raf);
        rig.remove();
        el.style.removeProperty('translate');
        el.classList.remove('is-walking','pause-sparkles');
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
        const track=crossing(distance),{duration}=track;
        // Leave room for the last word and the balances above his ears.
        // Where that space is tight he lowers his head a little.
        const row=document.querySelectorAll('#player-list :is(.player-lastword,.player-score,.player-gems,.player-name)');
        let high=30;
        for(const item of row){
            const r=item.getBoundingClientRect();
            if(r.width)high=Math.max(high,38+(r.bottom-to.top)*240/from.width);
        }
        const reach=el.closest('[data-closer=stack]')?15:21;
        const {rig,paint}=drawing(el,track,Math.min(44,high),reach);
        el.classList.add('is-walking');
        const start=performance.now(),trip=running={el,rig,raf:null};
        let previous=start,slowFrames=0;
        function step(now){
            if(running!==trip)return;
            const ms=Math.max(0,now-start);
            if(ms>=duration||Comfort.reduced()||!el.isConnected){stop();return}
            // On displays that miss consecutive frames at 24 fps, hold
            // the decorative lights in place until he sits down. A single
            // late frame (e.g. after submitting a word) doesn't count.
            if(slowFrames<2){
                slowFrames=now-previous>1000/24?slowFrames+1:0;
                if(slowFrames===2)el.classList.add('pause-sparkles');
                previous=now;
            }
            const b=Math.max(0,Math.min(track.beats,(ms-track.riseTime)/track.beat));
            const travel=track.at(b);
            el.style.translate=`${dx*(1-travel/distance)}px 0`;
            paint(ms,b,travel);
            trip.raf=requestAnimationFrame(step);
        }
        window.addEventListener('resize',stop);
        document.addEventListener('visibilitychange',stop);
        step(start);
        return duration;
    }
    return {go,stop};
})();
