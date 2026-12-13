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
        const speed=202+36*ease((distance-430)/390); // drawing units per second
        const beat=1000*unit/speed;
        const riseTime=590,turnTime=900,foldTime=590;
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
        const outward=fore?20:13;
        const half=120+(near?-outward:outward);
        const finish=(fore?82:178)+(near?-5:5);
        return {
            x:mix(mix(x,half,across),finish,around),
            lift:8*(Math.sin(pi*across)+Math.sin(pi*around))
        };
    }

    // He flexes the elbow behind the wrist and the knee in front of the
    // hock. Draw from the shoulder and hip all the way to the planted toe.
    function leg(parent,fore,near,order,rest){
        const group=part(parent,'g',{'data-paw':(near?'near-':'far-')+(fore?'front':'back')});
        const fur=near?'#f4b363':'#da8b43',sock=near?'#fff9eb':'#f7dcbd';
        const mass=path(group,fur);
        const limb=path(group,'none','#a55b2c',2.3);
        const crease=fore?null:path(group,'#c06a2f');
        const foldedHeel=fore?null:path(group,'none','#a86237',2);
        const thigh=fore?null:path(group,'none','#a55b2c',2.3);
        const band=fore?rest.querySelector('[data-markings="arm"]').cloneNode():null;
        if(band)group.insertBefore(band,limb);
        const foot=path(group,sock);
        const seam=path(group,'none','#dfae87',1.7);
        return ({yaw,pivot,track,b,turn,reach,front,rear,withers,hip,breath})=>{
            const u=fore?front:rear,side=near?1:-1;
            const heading=yaw>=0?1:-1;
            const view=x=>110+(120-x)*heading;
            group.setAttribute('transform',heading>0?'translate(230 0) scale(-1 1)':'translate(10 0)');
            const step=footfall(track,order,b);
            const planted=(fore?158:62)-side*5+step.dx;
            const around=pivotFoot(near,fore,turn,planted);
            const tuck=fore?(near?70:40):(near?137:146);
            const tip=mix(tuck,view(around.x),u);
            const folded=1-ease(u*1.42);
            const tucked=!fore&&near?folded:0;
            const droop=near&&fore?1-ease(u*1.72):0;
            const hang=21*droop;
            const y=77+hang-step.lift-(near?0:1)-around.lift;
            const spread=(fore?16:14)*side*pivot;
            const root=view(120+yaw*(fore?32:-56)-spread);
            const lean=Math.abs(yaw);
            const anchor=mix(fore?(near?91:70):164,root,u);
            const d=tip-anchor;
            // When he ducks under the scores the elbow still has to bend
            // below the shoulder, even at the highest point of a step.
            const top=mix(fore?45:41,fore?21+.32*withers:18+.62*hip,u);
            const wrist=mix(fore?(near?73:54):154,tip+lean*(fore?3:10)-d*(fore?.09:.22),u);
            const wy=mix(fore?(near?77:65):64,y-(fore?18:21),u);
            const joint=mix(fore?83:153,anchor+lean*(fore?7:-10)+d*(fore?.37:.31),u);
            const jy=mix(fore?61:58,Math.min(wy-(fore?11:14),42+breath-(fore?0:6)),u);
            // The rear sock lies lengthwise under his folded thigh. Its
            // heel tucks in behind the hock as he stands.
            const outside=tip+9.7+16*tucked,inside=tip-10.5;
            const heel=tip+4+19*tucked;
            // The overhanging arm starts on the original lines of the
            // sleeping cat. Lift the toes, then straighten the wrist.
            const reachLine=(d,points)=>{
                if(!droop)return d;
                let i=0;
                return d.replace(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/g,n=>mix(+n,points[i++],droop));
            };
            const sole=reachLine(`M${inside} ${y-6}Q${inside} ${y} ${tip-4} ${y}H${heel}Q${outside} ${y} ${outside} ${y-6}`,
                [60,82,58,99,72,98,72,76,98,78,89]);
            const right=reachLine(`C${outside} ${y-9} ${wrist+7} ${wy+5-3*tucked} ${wrist+8} ${wy}`,[79,84,80,79,81.3,76]);
            const left=reachLine(`C${wrist-8} ${wy+11-11*tucked} ${inside} ${y-14+tucked} ${inside} ${y-6}`,[62,74,61,77,60,82]);
            // The outer line ends within the upper leg. The coat continues
            // without a hard line across the shoulder or a second oval hip.
            const delta=fore?12:18;
            const a=anchor-delta,z=anchor+delta;
            const aft=fore?
                reachLine(`C${wrist+8} ${wy-3} ${joint+10} ${jy+6} ${joint+10} ${jy}Q${z} ${top+10} ${z+1} ${top}`,
                    [82.2,74,83,71.7,84,70,95,53,103,50]):
                `C${wrist+10+6*tucked} ${wy-7+3*tucked} ${anchor+19} ${jy+10} ${z} ${jy}`;
            const bow=fore?
                reachLine(`M${a+3} ${top+6}Q${a} ${top+11} ${joint-10} ${jy-2}Q${wrist-9} ${wy-4} ${wrist-8} ${wy}`,
                    [94,44,84,43,75,52,68,61,64.7,68.5]):
                `M${joint-12} ${jy}C${joint-12} ${jy+12} ${wrist-11} ${wy-2+2*tucked} ${wrist-8} ${wy}`;
            const upper=fore?bow.slice(0,bow.indexOf('Q')).replace('M','L'):
                `C${z+4} ${top-2} ${joint-10} ${top-2} ${joint-12} ${jy}`;
            line(mass,sole+right+aft+upper+bow.slice(bow.indexOf(fore?'Q':'C'))+left);
            line(limb,sole+right+(fore?aft+bow:`M${wrist-8} ${wy}`)+left);
            if(!fore){
                line(thigh,`M${wrist+8} ${wy}`+aft+bow);
                fade(thigh,1-.88*tucked);
                line(foldedHeel,`M${wrist-8} ${wy}q11 -1 21 1`);
                fade(foldedHeel,tucked);
                fade(crease,1-.56*tucked);
                line(crease,`M${joint-12} ${jy+1}Q${joint-12} ${top+4} ${anchor+5} ${top+2}
                    Q${joint-15} ${top+1} ${joint-13} ${jy+1}Z
                    M${z} ${jy+1}Q${z+3} ${top+7} ${anchor+8} ${top+3}
                    Q${z+6} ${top+6} ${z+1} ${jy+1}Z`);
            }
            if(band){
                // This marking rides the upper arm, above the bend.
                const angle=Math.atan2(anchor-joint,jy-top)*180/pi;
                band.setAttribute('transform',`translate(${mix(80,.80*joint+.20*anchor,u)} ${mix(61,jy-4,u)}) rotate(${angle*u*.65}) scale(${1-.09*u}) translate(-80 -61)`);
            }
            const cuff=fore?1:3-3*tucked;
            const notch=1-tucked;
            line(foot,reachLine(`M${inside+1} ${y-6}Q${inside+1} ${y-1} ${tip-4} ${y-1}H${heel}
                Q${outside-1} ${y-1} ${outside-1} ${y-6}C${outside-1} ${y-9} ${wrist+6} ${wy+5-3*tucked} ${wrist+7} ${wy+cuff}
                Q${wrist+3} ${wy+cuff+2*notch} ${wrist+1} ${wy+cuff}l-2 ${2*notch}Q${wrist-5} ${wy+cuff+2*notch} ${wrist-6.7} ${wy+cuff-1.5*notch}
                C${wrist-7} ${wy+11-11*tucked} ${inside+1} ${y-14+tucked} ${inside+1} ${y-6}Z`,
                [62,80,59,98,72,97,72,76,96,77.2,88.5,78.4,84,79.4,79,80.3,76,
                 78,76,75,75,-3,-.8,68,73,65.3,70,64,74,63,77,62,80]));
            line(seam,reachLine(`M${tip-4} ${y-.8}q-1 -2 0 -4m5 4q-1 -2 0 -4`,
                [66,95,-2,-4,0,-6,6,7,-2,-3,0,-6]));
            if(near&&fore){
                const raise=(reach-21)*droop;
                if(raise)group.setAttribute('transform',group.getAttribute('transform')+` translate(0 ${raise})`);
            }
        };
    }

    // Use the resting drawing's coordinates, with his nose at x=49.
    // A shoulder, a flexible spine, then a broad rump. He straightens
    // the front legs first and lowers his hindquarters first to lie down.
    function coat(parent,rest,shoulder){
        const group=part(parent,'g',{'data-coat':''});
        const back=path(group,'#f4b363','#9b5125',2.6);
        back.setAttribute('data-flank','');
        const light=path(group,'#ffcd88');
        const ink=rest.querySelector('[data-markings="flank"]');
        // Six fixed marks cut from the actual tabby drawing. Each has a
        // home on his shoulder blade, spine or haunch. Move the marks
        // with those bones, never substitute a second pattern.
        const tabby=part(shoulder.parentNode,'g',{});
        const marks=ink.getAttribute('d').match(/M[^M]+/g).map(d=>
            part(tabby,'path',{d,fill:ink.getAttribute('fill'),'data-stripe':''}));
        const bib=path(group,'#fff6e6');
        // In a three-quarter view the nearer shoulder begins to overlap
        // the haunch. The paws keep their depth and their own footing.
        const chest=path(shoulder,'#f4b363','#9b5125',2.6);
        const white=path(shoulder,'#fff6e6');
        return ({front,rear,yaw,pivot,withers,hip,ribs,breath})=>{
            const size=Math.abs(yaw),side=yaw<0?-1:1;
            group.setAttribute('transform',side<0?'translate(220 0) scale(-1 1)':'');
            const projection=parent.getAttribute('transform')+' '+group.getAttribute('transform');
            tabby.setAttribute('transform',projection);
            const across=(a,b)=>mix(b,a,size);
            const p=(a,b,c,d,e,f,k=ribs)=>[
                across(mix(a,c,k),e),across(mix(b,d,k),f+breath)
            ];
            const f=withers,h=hip,m=(f+h)*.5;
            const w=front,r=rear;
            const neck=p(56,52,46,30+f,71,32,w);
            const spine=`M${neck}
                Q${p(65,27,49,f+2,72,4,w)} ${p(100,27,79,f,110,4,w)}
                C${p(111.5,27,101,f-2,126,4,w)} ${p(123,24.75,107,m+1,134,7)} ${p(135.5,23.5,124,m-1,140,13)}
                C${p(148,22.25,141,m-3,145,18)} ${p(161.5,22,149,h-2,149,25,r)} ${p(177,26,167,h-1,149,32,r)}
                C${p(197,30,191,h+1,149,42,r)} ${p(213,44,203,h+13,143,50,r)} ${p(213,59,203,h+28,138,53,r)}`;
            const breast=p(72,77,66,52+f*.4,79,51,w);
            const soft=50+breath;
            line(back,`${spine}
                C${p(213,75,201,soft-11,132,56,r)} ${p(195,87,196,soft-4,120,59,r)} ${p(170,91,183,soft-3,110,59,r)}
                C${p(151,94,170,soft-2,100,59,r)} ${p(130,94,163,soft-12,94,57,r)} ${p(115,91,149,soft-8,88,55,r)}
                C${p(108,90,135,soft-2,84,54,r)} ${p(105,82,130,soft+8,81,53)} ${p(112,77,107,soft+9,80,52)}
                Q${p(91,77,87,soft+10,79,51)} ${breast}
                Q${p(47,76,44,51,71,45,w)} ${neck}Z`);
            line(light,`M${p(80,33,59,f+10,82,21,w)}C${p(101,24,88,f-5,79,2,w)} ${p(143,22,111,m+5,109,2)} ${p(162,25,156,m+1,133,14)}
                Q${p(120,26,121,m+6,110,12)} ${p(100,40,92,f+10,92,25,w)}
                Q${p(92,44,71,f+6,88,28,w)} ${p(80,33,59,f+10,82,21,w)}Z`);
            // The dark arcs on the hindquarter curve round the hip. As
            // he faces us they pass out of sight behind his chest.
            const pin=(i,x,y,X,Y,u)=>{
                const px=across(mix(x,X,u),110),py=mix(y,Y,u)+pivot*15;
                marks[i].setAttribute('transform',`translate(${px-x} ${py-y})`);
            };
            pin(0,99,28,96,f+1,w);
            pin(1,112,27,110,m+2.7,(2*w+r)/3);
            pin(2,140,25,137,m-.5,(w+2*r)/3);
            pin(3,159,24,157,h+.5,r);
            pin(4,191,33,182,h+5,r);
            pin(5,205,46,192,h+15,r);
            // The neckline is under the muzzle. The white bib rolls around
            // the chest, tapering into the softer fur under his belly.
            // The white edge turns inwards along the underside of the
            // ribcage as his belly recedes behind the near shoulder.
            const under=(lift,...args)=>{
                const pt=p(...args);
                pt[1]-=lift*4*size*(1-size);
                return pt;
            };
            const chin=p(54,55,48,f+24,83,24,w);
            line(bib,`M${chin}
                Q${p(60,32,58,f+18,110,11,w)} ${p(85,32,55,f+20,137,24,w)}
                C${p(72,51,64,f+25,138,43,w)} ${p(94,66,72,soft-9,133,51)} ${under(4,113,69,101,soft-4,119,56)}
                Q${under(7.5,127,72,122,soft-1,112,58)} ${under(6,143,67,144,soft-6,110,57)}
                Q${under(9,156.5,71.5,124,soft+7,107,57)} ${under(5.9,170,76,105,soft+7,103,56)}
                Q${under(3.4,119.5,76,85,soft+7,98,56)} ${p(69,76,67,51+f*.4,91,50,w)}
                Q${p(49,76,46,49,82,42,w)} ${chin}Z`);
            const depth=ease((pivot-.78)/.14);
            fade(shoulder,depth);
            if(depth){
                shoulder.setAttribute('transform',projection);
                line(chest,back.getAttribute('d'));
                line(white,bib.getAttribute('d'));
            }
        };
    }

    // Opaque white cheeks, rose nose and a rounded, olive-green eye.
    // Start with the same portrait as the ledge. As his nose swings around,
    // the far eye disappears behind the bridge and one ear leads the other.
    function portrait(parent){
        const head=part(parent,'g',{'data-head':''});
        head.innerHTML=COCO_HEAD;
        const [face,ears,tufts,tabby,blaze,lids,eyes,nose,mouth,whiskers]=head.children;
        // Extra control points at the brow and under the muzzle let them
        // emerge into silhouette. At rest these lie on the original curves.
        line(face,'M20 42Q20 42 20 42Q14 31 13 15Q13 9 18 11Q31 15 39 21Q50 18 60 22Q69 14 81 12Q86 11 85 17Q85 30 78 41Q83 62 64 70Q50 79 32 70Q27.75 68 24.875 65.25Q22 62.5 20.5 59Q19 55.5 18.875 51.25Q18.75 47 20 42Z');
        line(mouth,'M49 60L49 62M42 63Q46 65 49 62Q53 65 56 63');
        const distant=whiskers.cloneNode();distant.setAttribute('data-whiskers','far');
        head.insertBefore(distant,whiskers);
        const rim=whiskers.cloneNode();
        whiskers.setAttribute('data-whiskers','near');
        nose.setAttribute('data-nose','');
        rim.setAttribute('stroke','#a45a2e');
        head.insertBefore(rim,whiskers);
        const contour=path(head,'none','#914a23',2.4);
        head.insertBefore(contour,nose);
        face.setAttribute('stroke','none');
        const poses=[];
        // The muzzle rounds the corner of the cheek before the head
        // finishes turning. The arc has the same slope at both ends.
        function profileArc(p){
            const q=Math.max(0,(p-.51)/.49);
            return q+3.7*q*q*(1-q)*(1-q);
        }
        function profile(node,angle,target){
            const source=node.getAttribute('d').split(/([\d.]+)/);
            const half=angle.match(/[\d.]+/g).map(Number);
            const side=target.match(/[\d.]+/g).map(Number);
            poses.push(p=>{
                const shape=source.slice();
                const arc=profileArc(p);
                for(let i=0;i<side.length;i++){
                    const j=2*i+1,start=+source[j];
                    shape[j]=p<=.51?mix(start,half[i],p/.51):mix(half[i],side[i],arc);
                }
                line(node,shape.join(''));
            });
        }
        profile(face,'M18.98 40.98Q19.49 35.37 26.12 32.82Q22.67 25.39 22.69 14.49Q22.69 10.02 27.18 12.02Q37.12 15.51 43.08 21Q50 19.02 56.43 21.49Q63.9 14 76.41 11.49Q81.92 9.98 80.92 15.98Q80.92 26.43 75.45 36.92Q84.02 57.41 62.47 68.47Q45.92 76.45 27.92 68.47Q23.7975 66.98 20.7312 64.1025Q17.665 61.225 15.655 56.96Q16.45 53.715 17.2813 49.72Q18.1125 45.725 18.98 40.98Z',
            'M19 40Q20 29 32 24Q32 20 34 16Q35 13 38 15Q42 18 45 20Q48 19 50 20Q57 13 67 10Q72 8 72 14Q73 25 68 34Q91 48 64 65Q45 73 28 69Q23 68 21 66Q15 66 15 62Q11 60 12 54Q18 46 19 40Z');
        profile(ears,'M28.12 28.88Q25.67 21.96 25.67 16Q31.61 16.98 38.1 22.47ZM58.37 26.55Q66.86 18.53 76.92 15.49Q75.92 26.49 71.41 33.47Z',
            'M36 22Q36 20 37 16Q39 17 43 21ZM50 29Q57 20 68 14Q68 26 64 33Z');
        profile(tufts,'M27.65 19.98L34.61 22.45L30.14 22.96L31.12 25.43ZM74.92 20.49L69.9 30L69.9 26L64.39 25Z',
            'M37 18L40 20L38 20L38 21ZM67 20L63 31L62 27L56 25Z');
        profile(tabby,'M29.98 24.51Q32.94 30 37.92 32.49L34.94 23.51ZM39.9 22.02L43.41 30.51L45.9 21.51ZM50.88 22L50.43 33.49Q55.37 27 57.86 22.49ZM19.49 43.96L25.9 46.94L19.49 47.94ZM71.88 43.94L58.31 48.47L72.9 48.94Z',
            'M29 27Q29 29 31 32L33 25ZM35 24L37 31L40 22ZM43 22L45 32Q45 26 49 21ZM22 42L23 43L21 45ZM63 39L47 46L65 44Z');
        profile(blaze,'M34.25 29.55L35.74 32.51L39.78 27.51C38.7 36.55 37.72 45.51 44.72 50.49Q60.35 57.02 77.2856 49.1346Q75.448 61.512 60.51 68.47Q44.94 75.47 27.92 66.47Q19.43 62.49 16.41 54.02Q26.8 51.94 29.78 44.92Q31.74 39.92 34.25 29.55Z',
            'M22 33L23 37L28 30C25 40 25 47 33 51Q53 57 77.5 42.7Q83.3 53.1 64 65Q44 74 27 69Q13 67 12 54Q17 49 19 41Q20 36 22 33Z');
        profile(nose,'M26.15 53.47Q30.13 51.47 35.64 53.47Q32.64 57.96 30.13 57.96Q28.13 57.96 26.15 53.47Z',
            'M9 53Q12 51 17 53Q15 57 13 57Q11 56 9 53Z');
        profile(mouth,'M30.13 57.96L31.15 59.96M27.72 60.45Q29.68 61.43 31.15 59.96Q35.15 63.47 39.17 59.94',
            'M13 57L15 60M15 60Q15 60 15 60Q19 63 24 58');
        profile(whiskers,'M24.82 56.98Q15.37 55 3.96 56M25.35 59.98Q14.43 60.49 6.47 65M44.13 55.96Q60.7 51.94 77.72 52.94M45.13 59.47Q62.68 58.45 75.72 63.98',
            'M22 54Q22 54 22 54M22 59Q22 59 22 59M25 54Q48 48 78 52M26 58Q51 58 74 68');
        const oval=(g,fill,attrs)=>part(g,'ellipse',{fill,...attrs});
        eyes.replaceChildren();
        function eye(far){
            const iris=part(eyes,'g',{'data-eye':far?'far':'near'}),x=far?34:64;
            if(far)head.insertBefore(iris,blaze);
            oval(iris,'#a9b875',{cx:0,cy:.4,rx:6.85,ry:6.85,stroke:'#523529','stroke-width':1.55});
            line(path(iris,'none','#dbe295',1.6),'M-4 3.6Q0 8 4 3.6');
            const pupil=oval(iris,'#27232a',{cx:0,cy:0,rx:4.1,ry:5.15});
            const glint=part(iris,'circle',{cy:-2.5,r:1.85,fill:'#fff'});
            return (p,open,glance,light)=>{
                const side=ease((p-.555)/.087);
                const k=far?1-ease((Math.min(.51,p)-.25)/.49):1-.13*p-.01*side;
                const px=far?mix(x,16,Math.min(p,.51))+side*5:
                    mix(mix(x,33,Math.min(p,.51)),34,profileArc(p));
                const py=44-p*(far?1:1.6-.35*side);
                const dx=mix(far?.6:-.6,-1.3-.15*side,p)+glance;
                iris.style.display=open>.43&&(!far||p<.642)?'inline':'none';
                iris.setAttribute('transform',`translate(${px} ${py}) scale(${k} ${open})`);
                pupil.setAttribute('cx',dx);glint.setAttribute('cx',dx-2.1*light);
            };
        }
        const far=eye(true),near=eye(false);
        let last;
        return ({t,end,arrival,turnTime,high,look,pivot,front,roll,bounce})=>{
            const at=t-arrival;
            const p=ease((t-145)/425)*(1-ease((at+98)/(turnTime*.47)))+
                .4*ease((at-465)/314)*ease((end-294)/367);
            const show=look>0?-1:1;
            const angle=look*(7-4*front)+1.25*roll-2*pivot;
            const x=120+look*(62.35+7*front);
            const eyeY=44-(44-high)*front+.85*bounce+3*pivot+1.2*Math.sin(pi*front);
            head.setAttribute('transform',`translate(${x} ${eyeY}) rotate(${angle}) scale(${show} 1) translate(-49 -44)`);
            // Lead the shoulders with a glance. As he faces straight ahead,
            // keep the catchlights still across the change of direction.
            const light=ease(Math.abs(look)*2.1);
            const glance=-ease((t-28)/125)*(1-p)*(1-ease((at+200)/350))-
                show*1.15*ease((at-223)/188)*(1-ease((at-482)/254));
            const open=ease((t-22)/156)*ease((end-62)/229);
            if(p!==last){
                for(const pose of poses)pose(p);
                // Foreshorten the far whiskers over several frames, letting
                // them disappear behind the muzzle just before the far eye.
                const strokes=whiskers.getAttribute('d').match(/M[^M]+/g);
                const reach=1-ease((p-.425)/.153);
                line(distant,strokes.slice(0,2).join(''));
                distant.style.display=reach>.03?'inline':'none';
                fade(distant,ease(reach/.65));
                distant.setAttribute('transform',`translate(${(1-reach)*25} ${(1-reach)*29.5}) scale(${reach} ${.5+.5*reach})`);
                // Keep the same white roots as the portrait. From the side
                // a whisker catches the light most at its base and tapers
                // to a fine point beyond the cheek.
                const taper=ease((p-.51)/.36);
                const close=strokes.slice(2).map(d=>{
                    if(!taper)return d;
                    const [x,y,c,h,a,b]=d.slice(1).split(/[ Q]/).map(Number);
                    return `M${x} ${y-.87*taper}Q${c} ${h-.73*taper} ${a} ${b}Q${c} ${h+.73*taper} ${x} ${y+.87*taper}q${-1.64*taper} ${-.87*taper} 0 ${-1.74*taper}Z`;
                }).join('');
                const width=1.7-1.5*taper;
                line(whiskers,close);line(rim,close);
                whiskers.setAttribute('fill',taper?'#fff8e9':'none');
                rim.setAttribute('fill',taper?'#a45a2e':'none');
                whiskers.setAttribute('stroke-width',width);
                rim.setAttribute('stroke-width',width+.86-.26*taper);
                rim.setAttribute('transform',`translate(0 ${.24*taper})`);
                fade(rim,.48*p+.22*taper);
                // Let the ruff meet the neck. The line from behind the
                // ear to the jaw recedes as he turns to the side.
                const curves=face.getAttribute('d').split('Q');
                const [a,k]=curves.slice(8,10).map(s=>s.split(' ').map(Number));
                const u=1-ease((p-.58)/.34);
                const behind=[0,1].map(i=>mix(k[i+2],k[i],u));
                const to=[0,1].map(i=>mix(behind[i],mix(k[i],a[i+2],u),u));
                const upper=curves.slice(0,9).join('Q');
                const chin=curves.slice(10).join('Q').replace('Z','');
                line(contour,`${upper}M${to}Q${behind} ${k[2]} ${k[3]}Q${chin}`);
                last=p;
            }
            eyes.style.display=open>.43?'inline':'none';
            lids.style.display=open>.43?'none':'inline';
            far(p,open,glance,light);near(p,open,glance,light);
        };
    }

    // His tail unwinds around his rear paws before rising. Both curves
    // share a tangent and the white patch follows the end of the curve.
    function tailShape(group,over,rest){
        const edge=path(group,'none','#9b5125',17),fur=path(group,'none','#f4b363',12.7);
        const guide=rest.querySelector('[data-markings="tail"]');
        const bands=guide.getAttribute('d').match(/M[^M]+/g).map(d=>
            part(group,'path',{d,fill:guide.getAttribute('fill'),'data-tail-stripe':''}));
        const tip=path(group,'none','#fff9eb',12.7);
        const join=path(over,'none','#f4b363',13.5);
        join.setAttribute('stroke-linecap','butt');
        const blend=part(over,'circle',{fill:'#f4b363',r:9.65});
        return (direction,rise,time,travel,turn,hip)=>{
            const side=direction,sway=rise*Math.sin(time/470);
            const x=v=>120+side*(v-120);
            // Keep his white tip curled forward until the hips have moved
            // clear. Unwind from the base, then let the tip follow through.
            const tuck=ease(rise);
            const lift=ease((travel+9)/95)*rise*(1-ease(turn/.43));
            const follow=ease((travel-3)/102)*(1-ease((turn-.025)/.42));
            const dip=-19*(1-side*side);
            const root=[x(mix(34,41,rise)),mix(47,hip+24,rise)];
            const mid=[x(mix(45,11,tuck)-13*lift),78-31*tuck-28*lift+dip+3*sway];
            const end=[x(114-78*tuck-88*follow+2*sway),84-19*tuck-37*follow+4*sway+1.8*dip];
            const d1=side*(22-21*tuck-18*lift),d2=9+5*tuck-25*lift+2*sway+.42*dip;
            const p1=[x(mix(17,22,rise)),mix(58,hip+20,rise)];
            const p2=[mid[0]-d1,mid[1]-d2];
            const p3=[mid[0]+d1,mid[1]+d2];
            const p4=[end[0]-side*(23-5*tuck-24*follow),end[1]+3+3*tuck-24*follow];
            const arc=`M${root}C${p1} ${p2} ${mid}C${p3} ${p4} ${end}`;
            line(edge,arc);line(fur,arc);
            const at=(a,b,c,d,t)=>[0,1].map(i=>{
                const v=1-t;
                return v*v*v*a[i]+3*v*v*t*b[i]+3*v*t*t*c[i]+t*t*t*d[i];
            });
            const point=u=>u<1?at(root,p1,p2,mid,u):at(mid,p3,p4,end,u-1);
            // Only the fur crosses the join. The outer dark contour stops
            // under the haunch so there is never a circle inside his coat.
            line(join,`M${root}Q${point(.22)} ${point(.45)}`);
            fade(join,ease((Math.abs(side)-.95)/.05));
            blend.setAttribute('cx',root[0]);
            blend.setAttribute('cy',root[1]);
            fade(blend,1-ease((rise-.86)/.04));
            // Follow the tangent even when the tip changes direction.
            // The five curved rings are the actual five in the curled tail.
            const ring=(i,u,x0,y0,angle,gx,gy)=>{
                // At rest the curled tail is slightly flattened against
                // the ledge. The small offsets line up all five bands.
                const [a,b]=point(u),[c,d]=point(u+.01);
                const dir=side<0?-1:1;
                const theta=dir*Math.atan2(d-b,(c-a)*dir)*180/pi;
                bands[i].setAttribute('transform',`translate(${a+side*gx*(1-tuck)} ${b+gy*(1-tuck)}) rotate(${tuck*(theta-dir*angle)}) scale(${-dir} 1) translate(${x0-230} ${-y0})`);
            };
            ring(0,.67,30,68,43,1.3,-.51);ring(1,.968,41,76,23,-1.94,-1.13);
            ring(2,1.16,55,81,15,-.7,-.65);ring(3,1.39,71,84,7,-.47,-.78);ring(4,1.6,89,85,1,2.89,-.78);
            line(tip,`M${point(1.84)}Q${point(1.925)} ${end}`);
        };
    }

    function drawing(el,track,high,reach){
        const rest=el.querySelector('svg.coco-at-rest');
        const rig=part(el,'svg',{viewBox:rest.getAttribute('viewBox'),class:'coco-stride',
            'aria-hidden':'true',fill:'none','stroke-linecap':'round','stroke-linejoin':'round'});
        const standing=part(rig,'g',{});
        const tail=part(standing,'g',{});
        const back=leg(standing,false,false,1,rest),far=leg(standing,true,false,2,rest);
        const body=part(standing,'g',{transform:'translate(230 0) scale(-1 1)'});
        const haunch=leg(standing,false,true,3,rest);
        const shoulder=part(standing,'g',{transform:body.getAttribute('transform')});
        const drawCoat=coat(body,rest,shoulder);
        const arm=leg(standing,true,true,0,rest);
        const root=part(standing,'g',{});
        const swish=tailShape(tail,root,rest);
        const face=portrait(rig);
        function paint(t,b,travel){
            const {arrival,duration,turnTime}=track;
            const end=duration-t;
            const down=ease((end-102)/365);
            const front=ease((t-110)/365)*down;
            const rear=ease((t-194)/391)*ease((end-204)/386);
            const ribs=(front+rear)/2;
            const turn=Math.max(0,Math.min(1,(t-arrival)/turnTime));
            const yaw=Math.cos(pi*turn),pivot=Math.sin(pi*turn);
            const look=1-2*ease((t-arrival+64)/(turnTime+69));
            const walk=ease(b/2)*ease((track.beats-b)/2);
            const bounce=Math.sin(pi*b)*walk,roll=Math.sin(pi*b/2)*walk;
            const squat=(high-30)*.57;
            const withers=6+squat+1.7*roll+1.4*bounce;
            const hip=2.5+squat-1.25*roll+.95*bounce;
            const pose={hip,front,rear,ribs,withers,yaw,track,b,pivot,turn,roll,reach,breath:bounce+squat*.36};
            const trail=1-2*ease((t-arrival-46)/(turnTime-25));
            swish(trail,rear,t,travel,turn,hip);
            if(rear<.88&&root.previousSibling!==tail)standing.insertBefore(tail,root);
            else if(rear>=.88&&standing.firstChild!==tail)standing.prepend(tail);
            back(pose);far(pose);drawCoat(pose);haunch(pose);arm(pose);
            face({t,end,arrival,turnTime,high,look,pivot,front,roll,bounce});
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
        // A previously cached portrait can lack the hooks for this
        // drawing. Keep the original resting pose usable in that case.
        const reduced=Comfort.reduced()||document.hidden||
            !el.querySelector('svg.coco-at-rest [data-markings="flank"]')||
            !el.querySelector('svg.coco-at-rest [data-markings="arm"]')||
            !el.querySelector('svg.coco-at-rest [data-markings="tail"]');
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
        let high=16;
        for(const item of row){
            const r=item.getBoundingClientRect();
            if(r.width)high=Math.max(high,39+(r.bottom-to.top)*240/from.width);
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
