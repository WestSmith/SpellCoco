// Under Coco’s paw. This viewer has no persistence, room or solver actions.
// Only complete endings can supply a personal story. Rebuilding the examples
// uses the same path scorer and the length bonuses from their original deals.
const Paw = (() => {
    function collection(){
        const bonus=[0,0,0,0,0,0,10,15,20,25,30,40,50,50,50,50,50,50,50,50,50,50,50,50,50,50];
        // Computer-played games, in order. Each entry is a shared square and
        // successive pre-play snapshots [seat, round, board, path].
        return [
            [8,[
                [0,1,'R.*A..N..A..O..A..N.*O.*C.*P.*E..U..X.*L.*O..E.*A..U..O.*R..E..RL.A..R..T..',[6,7,2,8,14,13,18,19]],
                [1,2,'R.*A.*E..AW.O..A..A.*I..A..P.*E..U..X.*R..R.*El*A..U..A..I.*E..R..A.*R..T..',[9,8,13,17,21,16]],
                [0,2,'R.*A.*E..AW*O..A..A.*I..T..I..E..U..X.*G..R.*El*E..S..A..I.*E..P..A.*R..T..',[16,12,7,8]]
            ]],
            [18,[
                [0,4,'O.*Yw.X.*O..G..O.*V..N..E..T.*O..T..Y..L..Z.*I..N.*SL.P..M..M..N..Q.*M.*N.*',[17,18,13,8,7,11]],
                [1,4,'O.*Yw.X.*O..GL.O.*V..E..I..T.*O..E..Y..I..Z.*I..N.*R..A..M..M..N..Q.*M.*N.*',[0,6,11,17,23,18,24]],
                [0,5,'I..Y.*X.*O..G..O.*I..E..I..T.*O.*S..Y..I..Z.*Iw*N.*E..WL.M..M..N..Q.*U..W..',[11,15,16,17,18,12]]
            ]],
            [12,[
                [0,3,'M..W.*H.*I..I.*I..P..A..D..Ww.Il.E..H..T..C..X.*O.*O.*T..M..O.*T..I..O.*E.*',[9,3,8,13,12]],
                [1,4,'M..W.*H.*E..I.*I..P..A..M..O..Il.E..U..H..Cw.X.*O.*O.*T..M..O.*T..I..O.*E.*',[16,12,18,14,9,8,3]],
                [0,4,'M..W.*H.*I..I.*I..P..A..F..S..Il*E..G..H..Vw.X.*T..O.*W..M..O.*T..I..O.*E.*',[2,7,12,8,3,9,13]]
            ]],
            [17,[
                [0,3,'R..V.*M.*E..A..D.*T.*V.*HW*C..A..Y..V..O..Ol*I..E..S..U.*X..U..W..A..Y..O.*',[9,8,14,13,17,16,11]],
                [1,4,'R..V.*M.*E..A.*D.*T.*V.*W..R..A..I..V..N..ML.I..U..T..U.*X..U..W..Aw.Y.*O.*',[22,16,17,18,14,13]],
                [0,4,'R..V.*M.*E.*A.*DL*T.*V.*W..R..A..I..V..O..S..I..N..A..Kw.X..U..W..A..Y.*O.*',[21,17,11,7,3,9,14]],
                [1,5,'R..V.*M.*O..A.*D.*T.*N..W..A..A.*Ll.V..O..O..I..N..R..K.*X..U..N..AW.Y.*O.*',[17,23,24,18,22,16]]
            ]],
            [12,[
                [0,3,'O..M.*C.*V..L.*N..T..G..U..E..I.*H..H..I..Y.*E.*G..O.*I.*OL.E..E..K..Hw.I.*',[11,15,10,16,12,6]],
                [1,4,'O..M.*C.*V.*L.*N..A..G..U..E..E..E..O..I..Y.*S..D..O.*I.*O..E.*E..Kw.H..Il*',[2,6,7,12,8,4,9]],
                [0,4,'O..M.*N..V.*A..N.*I..U..O..E..E..E..M.*I..Y.*S..D..O.*I.*O..E.*E..Kw.H..Il*',[0,1,2,6,12,17,16,10]],
                [1,5,'T.*E..O..V.*A..N.*U..U..O..E..P..E.*E..I..Y.*S.*G..R..I.*Ol.E.*E..K..H..Iw*',[16,20,21,22,18,12,17]]
            ]],
            [16,[
                [1,2,'R.*N.*N..V..S.*S..D.*A.*Q.*O.*T..Z..R.*I..E..K..C..L..P..U.*A..HW.IL.O..E..',[16,21,22,17,13,7,6,5]],
                [0,3,'R.*N.*N..V..S.*O..E..O..Q.*O.*TW*Z..R.*G.*E..K..O..H..P..U.*A..Y..X..O..El.',[18,17,16,10,5,1]],
                [1,3,'R.*J..N.*V..S.*M..E..O..Q.*O.*S..Z..R.*G.*E..K..C..JW.O..U.*A.*Y..X..O..El.',[10,16,12,18,19,13,14]],
                [0,4,'R.*J..N.*V..S.*M.*E..O..Q.*O.*L..Z..S..N..U..Kw*O..J.*A..Y..A.*Y..X..OL.E..',[17,16,15,21]]
            ]]
        ].map(([square,plays])=>({square,bonus:[...bonus],frames:plays.map(([by,round,board,ids])=>({
            by,name:by?'Bea':'Ari',round,board,ids,...Picks.score(board,ids,bonus)
        }))}));
    }

    // Choose familiar, friendly words. The full board dictionary and every
    // played word remain untouched, as do the separate household word lists.
    const words=new Set(`AIR ANT ARC ART ASH ATE BAT BAY BEAM BEAN BEE BEST BIRD BLUE BOAT BOX BOW BUN
        CAP CAR CAT CATS CHIRP CLOUD COCO COCOA COD COW COZY CUP CURL DAY DEAR DEN DOG EAR EAT ELM ERA EYE
        FAN FIG FIN FIR FOG FRIEND FUN FUR GEM GIFT GINGER GOLD HAPPY HAT HEART HOME HOP HUG HUGS ICE INK
        JAM JOY KEY KIT KITE KITTEN KITTY LAP LEAF LIGHT LOVE LOVED LUCK MAP MAT MEW MEWS MILK MOON MOUSE
        MUG MUSIC NAP NET NEW NOD NOSE NUT OAK OAR OAT ODE ONE ORE OUR OURS OWL PAL PALS PATH PAW PAWS PEN
        PET PETS PIE PLAY POEM POND POP PURR RAIN RAY RED RING RISE ROSE ROW RUN SEA SHARE SKY SLEEP SMILE
        SNOW SNUG SOFT SONG STAR SUN SWEET TABBY TAIL TEA TEAM TEN TIE TIGER TOE TOGETHER TOP TOY TREAT TWO
        WARM WIN WIND WINK WISH WORD WOW YARN YES YOU`.split(/\s+/));
    const favourites=new Set(['CAT','PAW','HUG','STAR','HOME','COCO']);
    function find(g){
        if(!g||g!==game||!g.over||!Records.ready(g.id))return null;
        return Picks.discovery(g,w=>words.has(w),favourites);
    }

    const $=id=>document.getElementById('paw-'+id);
    const panel=()=>document.getElementById('modal-paw');
    const show=(id,on)=>{$(id).hidden=!on};
    const put=(id,text)=>{if($(id).textContent!==text)$(id).textContent=text};
    const locationOf=id=>'row '+(1+Math.floor(id/5))+', column '+(1+id%5);
    const number=(n,word)=>n+' '+word+(n===1?'':'s');
    const result=m=>number(m.score,'point')+' · '+number(m.gems,'treat');
    const active=()=>!!frames;
    let grid,chapter,observer,library=[],frames=null,personal=null,session=null;
    let which=0,step=0,high=0,spot,secret,notice='',viewKey='',playing=false,showing=false;
    let tiles=[],pointer=null,lastHit,focusSpot,petTimer;

    function guide(on){
        document.getElementById('modal-paw-guide').classList.toggle('hidden',!on);
    }
    function release(){
        if(pointer!==null&&grid.hasPointerCapture?.(pointer))grid.releasePointerCapture(pointer);
        pointer=null;
    }
    function close(){
        if(!active())return;
        release();guide(false);panel().classList.add('hidden');
        clearTimeout(petTimer);$('pet').classList.remove('purring');
        observer?.disconnect();
        // A story from a match belongs only to that open recap. Clear even
        // hidden text and old tile controls when leaving it.
        for(const id of ['grid','trace','announce','owner','spelling','value','instruction','old','new',
            'origin','copy','counter','square','source','next','how']){
            $(id).replaceChildren();
        }
        grid.removeAttribute('aria-label');
        $('check').removeAttribute('aria-label');
        library=[];tiles=[];frames=personal=session=secret=chapter=null;
        playing=showing=false;notice=viewKey='';
    }
    function open(g){
        if(!grid||active()||(game&&!game._dead&&!game.over))return;
        personal=find(g);
        library=collection();
        if(personal)library.unshift(personal);
        panel().classList.remove('hidden');
        density();
        openStory(0,true);
        observer?.observe($('measure'));
    }
    function openStory(i,initial=false){
        if(!active()&&!initial)return;
        release();
        which=(i+library.length)%library.length;
        chapter=library[which];spot=chapter.square;frames=chapter.frames;
        secret=frames.map(m=>m.board[3*spot]).join('');
        session=null;high=0;viewKey='';
        const yours=chapter===personal, n=which+1-Number(!!personal);
        const count=library.length-Number(!!personal);
        put('counter',yours?'Your game':'Story '+n+' of '+count);
        put('source',yours?'Your game':'Coco’s pick');
        put('square','Row '+(1+Math.floor(spot/5))+' · Column '+(1+spot%5));
        put('origin',yours?'These are the recorded turns of the game you just finished. This discovery is available while the recap is open. The six other stories are examples.':
            'Ari and Bea are sample players. These boards, refills and paths come from completed computer games.');
        go(0,initial?'start':'reset');
    }
    function tracing(){
        const group=$('trace');
        group.replaceChildren();
        group.classList.toggle('complete',showing);
        for(let i=0;i<frames.length;i++){
            const b=document.createElement('button');
            b.type='button';b.textContent=i<=high?secret[i]:'?';
            b.disabled=i>high;
            b.setAttribute('aria-label',i>high?'Hidden letter '+(i+1):
                secret[i]+', turn '+(i+1)+', '+(i===frames.length-1&&!session?.view().theirs?'your turn':frames[i].name));
            if(i===step)b.setAttribute('aria-current','step');
            b.onclick=()=>go(i,'trace');
            group.append(b);
        }
    }
    function showTiles(m){
        const sig=which+'/'+step;
        if(viewKey===sig)return;
        viewKey=sig;
        tiles=Array.from({length:25},(_,i)=>{
            const t=new Tile(i,Math.floor(i/5),i%5,m.board[3*i]);
            t.multiplier=CODE_MULT[m.board[3*i+1]]||null;
            t.hasGem=m.board[3*i+2]==='*';
            const b=t.render(false);
            if(i===spot){
                b.classList.add('paw-spot');
                const ring=document.createElement('span');
                ring.setAttribute('aria-hidden','true');ring.className='paw-ring';
                const text=document.createElement('span');
                text.className='sr-only';text.textContent=', marked square';
                b.append(ring,text);
            }
            return b;
        });
        grid.replaceChildren(...tiles);focusSpot=spot;
    }
    function draw(move){
        grid.classList.toggle('live',playing);
        grid.tabIndex=playing?-1:0;
        const ids=move?.ids||[];
        grid.setAttribute('aria-label',playing?'Letter board. Include '+secret[step]+' at '+locationOf(spot)+'.':
            'Played path. '+ids.map(i=>frames[step].board[i*3]+' '+locationOf(i)).join('. '));
        put('how',playing?'Use the arrows to move. Enter or Space selects a letter. Backspace takes one off. Escape clears a path. Ctrl or Command plus Enter submits.':
            'The marked square is at '+locationOf(spot)+'.');
        for(const [i,b] of tiles.entries()){
            const n=ids.indexOf(i);
            b.tabIndex=playing&&i===focusSpot?0:-1;
            b.disabled=!playing;
            b.setAttribute('aria-pressed',String(n>=0));
            b.classList.toggle('selected',n>=0&&n===ids.length-1);
            b.classList.toggle('path-tile',n>=0&&n<ids.length-1);
            if(n>=0)b.dataset.path=n+1;else delete b.dataset.path;
        }
    }
    function chooseTile(id,preventScroll=false){
        if(!Number.isInteger(id)||id<0||id>24||!playing)return;
        focusSpot=id;tiles.forEach((b,i)=>b.tabIndex=id===i?0:-1);
        tiles[id].focus({preventScroll});
    }
    function spell(move){
        const el=$('spelling');
        el.className='';
        if(!move?.word){el.classList.add('empty');el.textContent='Use the '+secret[step];return}
        if(move.word.length>8)el.classList.add('long');
        const index=move.ids.indexOf(spot);
        if(index<0){el.textContent=move.word;return}
        const marked=document.createElement('mark');
        marked.textContent=move.word[index];
        el.replaceChildren(move.word.slice(0,index),marked,move.word.slice(index+1));
    }
    function compare(el,who,move){
        const label=document.createElement('span'),word=document.createElement('b'),extra=document.createElement('small');
        label.textContent=who;word.textContent=move.word;extra.textContent=result(move);
        el.replaceChildren(label,document.createTextNode(' '),word,extra);
    }
    function nextName(){
        if(playing||showing||!frames)return;
        const last=step+2===frames.length,seen=session?.view().theirs;
        const narrow=$('actions').clientWidth<14*parseFloat(getComputedStyle(document.documentElement).fontSize);
        const full=last?(seen?'See the last turn':'Try the last turn'):'Follow the '+secret[step];
        const brief=last?(seen?'See play':'Your turn'):'Follow '+secret[step];
        put('next',narrow?brief:full);
    }
    function render(){
        if(!frames)return;
        const frame=frames[step],view=session?.view(),mine=view?.mine,who=frame.name;
        const move=playing?view.current:showing&&view.showMine?mine:frame;
        const label=showing&&view.showMine?'Your word':playing?'Your turn':who+' · Round '+frame.round;
        put('owner',label);spell(move);
        const valid=move?.word&&isValidWord(move.word),problem=playing&&(notice||view.cue);
        $('value').classList.toggle('issue',!!problem);
        if(problem)put('value',notice?(!move.ids.includes(spot)?'Include the '+secret[step]:'Try another word'):'Touching tiles only');
        else if(playing&&!valid)put('value',move?.ids.length>1?'Keep spelling':'');
        else{
            const gem=document.createElement('span'),desc=document.createElement('span');
            gem.className='ticon';gem.setAttribute('aria-hidden','true');desc.className='sr-only';
            desc.textContent=move.gems===1?' treat':' treats';
            $('value').replaceChildren(number(move.score,'point')+' · '+move.gems,gem,desc);
        }
        draw(move);
        let prompt;
        if(playing){
            prompt=notice||view.cue||('Find a word using the outlined '+secret[step]+'. You can start anywhere.');
            $('clear').disabled=!move.ids.length;
            $('check').disabled=move.ids.length<2;
            $('check').setAttribute('aria-label','Submit'+(move.word?' '+move.word:''));
        }else if(showing){
            const match=mine&&mine.word===frame.word;
            const line=match?'You both found '+mine.word+'! ':mine?'Your word fits too. ':'';
            const subject=chapter===personal?'You spelled ':'They spelled ';
            prompt=line+'That square spelled '+secret+', one turn at a time.';
            if(secret==='COCO')prompt=mine?.word==='JOY'?subject+'COCO. You added JOY.':'Four turns on one square spelled his name.';
            const different=!!mine&&mine.ids.join()!==frame.ids.join();
            show('compare',different);
            if(different){
                compare($('old'),who+'’s play',frame);compare($('new'),'Your play',mine);
                $('old').setAttribute('aria-pressed',String(!view.showMine));$('new').setAttribute('aria-pressed',String(view.showMine));
            }
            put('more',which===library.length-1?(personal?'Your game':'First story'):'Next story');
        }else{
            prompt=step===0?'Find the outlined '+secret[0]+'. Watch what replaces it.':
                secret[step-1]+' became '+secret[step]+'. '+who+' used it in '+frame.word+'.';
            nextName();$('prev').disabled=step===0;
        }
        put('instruction',prompt);
        put('announce',$('counter').textContent+'. Turn '+(step+1)+' of '+frames.length+'. '+
            [label,move.word,$('value').textContent,prompt].filter(Boolean).join('. '));
        show('replay',!playing&&!showing);show('try',playing);show('done',showing);
    }

    function visible(el){
        const r=el.getBoundingClientRect(),col=panel().querySelector('.paw-column').getBoundingClientRect();
        return r.height&&r.top>=Math.max(0,col.top)&&r.bottom<=Math.min(innerHeight,col.height?col.bottom:innerHeight);
    }
    function go(n,focus='nav'){
        if(!frames||n<0||n>=frames.length)return;
        release();
        step=n;high=Math.max(high,n);notice='';
        const frame=frames[step],last=step===frames.length-1;
        if(last&&!session)session=Challenge.turn({v:1,board:frame.board,ids:frame.ids,bonus:chapter.bonus});
        showing=last&&!!session?.view().theirs;
        playing=last&&!showing;
        const names=frames[0].name+' and '+frames[1].name;
        const ordinary=chapter===personal?'You made a word together. Follow the same square through your turns.':
            'Two players spelled a secret word together. Follow one square through their turns.';
        put('copy',showing?(secret==='COCO'?names+' took turns. Neither played COCO, but they spelled it together.':
            'Each letter came from the same square. Tap one to revisit that turn.'):
            playing?'Take the last turn before you see what '+frame.name+' found.':ordinary);
        showTiles(frame);tracing();render();
        const column=panel().querySelector('.paw-column');
        const current=$('trace').querySelector('[aria-current]');
        if(focus==='start'||focus==='reset'){
            $('sheet').scrollTop=column.scrollTop=0;
            const target=visible($('title'))?$('title'):current;
            if(focus==='start'){
                panel().querySelector('[data-initial-focus]')?.removeAttribute('data-initial-focus');
                target.setAttribute('data-initial-focus','');
            }else ($('next')&&visible($('next'))?$('next'):target).focus({preventScroll:true});
            return;
        }
        if(focus==='trace'){
            current.focus();
            return;
        }
        if(playing)chooseTile(session.view().current.ids.at(-1)??spot,true);
        else{
            const btn=showing?$('more'):focus==='back'&&!$('prev').disabled?$('prev'):$('next');
            btn.focus({preventScroll:true});
        }
        if(getComputedStyle(column).display==='contents'){
            const start=playing?$('turn'):$('trace');
            start.scrollIntoView({block:'start',behavior:'instant'});
        }else{
            const r=column.getBoundingClientRect(),control=playing?$('check'):document.activeElement;
            const top=$('trace').getBoundingClientRect().top,end=control.getBoundingClientRect().bottom;
            if(end>r.bottom-6||top<r.top)column.scrollTop+=Math.min(Math.max(end-r.bottom+8,0),top-r.top-8);
        }
        if(!visible(document.activeElement))document.activeElement.scrollIntoView({block:'nearest',behavior:'instant'});
    }
    function add(id,drag=false){
        if(!playing||id==null)return;
        notice='';
        if(session.pick(id,drag)||!drag)render();
    }
    function clearPath(){
        if(!playing)return;
        session.reset();notice='';render();chooseTile(spot);
    }
    function attempt(){
        if(!playing)return;
        const v=session.view().current;
        if(v.ids.length<2)return;
        if(!v.ids.includes(spot)){
            notice='Include the outlined '+secret[step]+' in your word.';render();return;
        }
        if(!session.submit()){
            notice=dictFileLoaded?v.word+' isn’t in this device’s word list. Try another path.':
                'The full dictionary isn’t ready. Try another path or show their play.';
            render();return;
        }
        session.reveal();go(step,'done');
    }
    function skip(){
        if(!playing)return;
        session.reset();session.reveal();go(step,'done');
    }
    function keys(e){
        if(!playing||e.isComposing||!e.target.matches('.tile')||e.altKey)return;
        const id=Number(e.target.dataset.id),col=id%5;
        const next={ArrowUp:id>=5?id-5:id,ArrowDown:id<20?id+5:id,
            ArrowLeft:col?id-1:id,ArrowRight:col<4?id+1:id,Home:id-col,End:id-col+4};
        if(Object.hasOwn(next,e.key)){e.preventDefault();chooseTile(next[e.key])}
        else if(e.key==='Backspace'){e.preventDefault();add(session.view().current.ids.at(-1))}
        else if(e.key==='Escape'&&(e.repeat||session.view().current.ids.length)){
            e.preventDefault();if(!e.repeat)clearPath();
        }else if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();if(!e.repeat)attempt()}
        else if(e.repeat&&(e.key==='Enter'||e.key===' '))e.preventDefault();
    }
    function wireGrid(){
        grid.addEventListener('keydown',keys);
        grid.addEventListener('click',e=>{
            // Assistive technology and native keyboard clicks do not have
            // a pointer gesture. Do not also take a synthetic click after a tap.
            if(!playing||e.detail!==0||e.pointerType==='touch'||e.pointerType==='pen'||e.sourceCapabilities?.firesTouchEvents)return;
            const b=e.target.closest('.tile');
            if(b)add(Number(b.dataset.id));
        });
        grid.addEventListener('pointerdown',e=>{
            const b=e.target.closest('.tile');
            if(!playing||!b||e.isPrimary===false||e.button!==0||pointer!==null)return;
            e.preventDefault();pointer=e.pointerId;grid.setPointerCapture?.(pointer);
            lastHit=Number(b.dataset.id);chooseTile(lastHit,true);add(lastHit);
        });
        grid.addEventListener('pointermove',e=>{
            if(!playing||pointer!==e.pointerId)return;
            const b=document.elementFromPoint(e.clientX,e.clientY)?.closest('.tile');
            if(!b||!grid.contains(b))return;
            const id=Number(b.dataset.id);
            if(lastHit!==id){lastHit=id;add(id,true)}
        });
        for(const name of ['pointerup','pointercancel','lostpointercapture'])
            grid.addEventListener(name,e=>{if(pointer===e.pointerId)pointer=null});
    }
    function density(){
        const wide=matchMedia('(min-width:790px),(min-width:640px) and (orientation:landscape)').matches;
        const height=innerHeight/parseFloat(getComputedStyle(document.documentElement).fontSize);
        panel().dataset.space=wide?height<17?'small':height<25?'middle':height<33?'short':'regular':'tall';
        nextName();
    }
    function init(){
        if(grid||!document.querySelector('#paw-grid'))return;
        grid=$('grid');
        const probe=document.createElement('span');
        probe.id='paw-measure';probe.setAttribute('aria-hidden','true');panel().append(probe);
        if(window.ResizeObserver)observer=new ResizeObserver(()=>{if(active())density()});
        window.addEventListener('resize',()=>{if(active())density()});
        for(const s of document.querySelectorAll('.paw-stamp'))s.innerHTML=COCO_PAW;
        panel().querySelector('.paw-tribute span').innerHTML=COCO_PAW+COCO_PAW;
        $('pet').innerHTML=COCO_LOUNGE;
        $('pet').onclick=()=>{
            if($('pet').classList.contains('purring'))return;
            if(soundEnabled){initAudio();playPurr()}
            $('pet').classList.add('purring');
            put('announce',soundEnabled?'Coco purrs.':'Coco gives you a slow blink.');
            petTimer=setTimeout(()=>$('pet').classList.remove('purring'),typeof petTime==='function'?petTime():1500);
        };
        $('help').onclick=()=>guide(true);
        $('next').onclick=()=>go(step+1);
        $('prev').onclick=$('review').onclick=()=>go(step-1,'back');
        $('more').onclick=$('newer').onclick=()=>openStory(which+1);
        $('older').onclick=()=>openStory(which-1);
        $('again').onclick=()=>{session.reset();go(frames.length-1)};
        $('check').onclick=attempt;
        $('clear').onclick=clearPath;
        $('reveal').onclick=skip;
        for(const id of ['old','new'])$(id).onclick=()=>{session.choose(id==='new');render()};
        wireGrid();
    }
    return {collection,find,open,close,guide,init,active};
})();
