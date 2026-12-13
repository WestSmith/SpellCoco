// A read-only viewer. Everything on the board, including a comparison, comes
// from the finished game. Never call the live solver or alter its dictionary.
const Stories = (() => {
    const key='spellcoco.favourites.v1';
    const el=id=>document.getElementById(id);
    const show=(id,on)=>el(id).classList.toggle('hidden',!on);
    const put=(id,value)=>{if(el(id).textContent!==value)el(id).textContent=value};
    let source=null, current=false, chosen=null, plays=[], story=null, timeline=[], index=0, playing=false, timer=null, comparison=false;
    const same=(a,b)=>a.reply.board===b.reply.board&&a.reply.ids.join()===b.reply.ids.join()
        &&a.reply.score===b.reply.score&&a.reply.name===b.reply.name&&a.first?.board===b.first?.board;
    function saved(){
        const raw=lsGet(key,[]);
        return Array.isArray(raw)?raw.map(Picks.clean).filter(Boolean):[];
    }
    const held=()=>story&&saved().some(s=>same(story,s));
    function mark(){
        const yes=!!held();
        el('pick-save').setAttribute('aria-pressed',String(yes));
        put('pick-save',yes?'Saved':'Save');
        el('pick-save').setAttribute('aria-label',yes?'Saved. Remove from favourites':'Save to favourites on this device');
        show('open-favourites',saved().length>0);
    }
    function save(){
        if(!story)return;
        const list=saved(),remove=held();
        // Don't discard a future or damaged format in order to add a favourite.
        let raw;
        try {raw=JSON.parse(localStorage.getItem(key)??'[]')}catch{}
        if(!Array.isArray(raw)||raw.length!==list.length||!lsSet(key,remove?list.filter(s=>!same(story,s)):[story,...list])){
            put('pick-notice','Your favourites couldn’t be updated. Check storage on this device.');return;
        }
        mark();
        put('pick-notice',remove?'Removed from favourites.':
            current&&Paw.find(source)?'Saved Coco’s pick. Your hidden word is only available in this recap.':
            'Saved on this device.');
    }
    function stringOf(s){return s.first?s.first.word+' → '+s.reply.word:s.reply.word}
    function drawList(){
        const box=el('saved-list');box.innerHTML='';
        for(const data of saved()){
            const b=document.createElement('button');
            b.className='route';
            const label=document.createElement('span'),desc=document.createElement('small');
            label.textContent=stringOf(data);
            desc.textContent=(data.first?data.first.name+' & ':'')+data.reply.name+' · Round '+data.reply.round+' · '+data.reply.score+' pts';
            label.append(desc);b.append(label);b.onclick=()=>open(data);box.append(b);
        }
        if(!box.children.length)box.textContent='No favourites yet. Save a play from a finished game.';
    }
    function library(){drawList();show('modal-favourites',true)}
    function closeLibrary(){show('modal-favourites',false)}
    function recap(g){
        source=g?.over?g:null;
        chosen=g?.over?Picks.choose(g):null;
        plays=g?.over?Picks.all(g):[];
        show('pick-offer',!!chosen);
        if(!chosen){put('pick-intro','');put('pick-pair','');return}
        put('pick-pair',stringOf(chosen));
        refresh();
    }
    // A room can acknowledge the last move after the recap first opens.
    // Recheck only that recap. Archived picks never borrow its discovery.
    function refresh(){
        if(!chosen||!source||source!==game)return;
        const found=!!Paw.find(source);
        put('pick-intro','Round '+chosen.reply.round+(found?' · You also made a hidden word':' · Refill and reply'));
        if(current)entry(found);
    }
    function entry(found){
        show('pick-paw',!!story?.first);
        el('pick-paw').classList.toggle('offered',found);
        put('pick-paw-label',found?'A word you made together':'Six stories to play');
    }
    function under(){
        if(!story?.first||(game&&!game.over))return;
        pause();render();
        Paw.open(current?source:null);
    }
    function link(seat,round){
        const i=plays.findIndex(s=>s.reply.by===seat&&s.reply.round===round);
        return i<0?'':`<button class="view-play" aria-label="View &amp; save ${plays[i].reply.word} as a favourite" onclick="Stories.single(${i})">View &amp; save</button>`;
    }
    function single(i){if(game?.over&&plays[i])open(plays[i])}
    function watch(){if(game?.over&&chosen)open(chosen)}
    function sequence(data,alt=false){
        const list=[];
        function add(stage,p){
            p.ids.forEach((_,i)=>list.push({stage,p,n:i+1,ms:i+1===p.ids.length?2400:520}));
        }
        if(alt)add('best',{...data.reply,...data.reply.best});
        else {
            if(data.first){
                add('first',data.first);
                list.push({stage:'refill',p:data.reply,n:0,ms:2450});
            }
            add('reply',data.reply);
        }
        return list;
    }
    function pause(){playing=false;clearTimeout(timer);timer=null}
    function stop(){
        Paw.close();Challenge.stop();if(story)close();
        plays=[];chosen=source=null;
        show('pick-offer',false);put('pick-pair','');put('pick-intro','');
    }
    function close(){
        Paw.close();pause();story=null;timeline=[];current=false;
        show('modal-pick',false);entry(false);put('pick-notice','');
        if(!el('modal-favourites').classList.contains('hidden')){
            if(!saved().length)closeLibrary();
            else if(el('saved-list').children.length!==saved().length)drawList();
        }
    }
    function open(data) {
        if(game&&!game.over)return;
        const clean=Picks.clean(data);
        if(!clean)return;
        pause();
        story=clean;comparison=false;current=data===chosen&&source===game;
        entry(current&&!!Paw.find(source));
        timeline=sequence(story);index=0;
        playing=!Comfort.reduced();
        const sheet=el('story-sheet');
        sheet.classList.toggle('is-single',!story.first);
        put('pick-heading',story.first?'Coco’s pick':'Round replay');
        put('pick-round','Round '+story.reply.round);
        put('pick-first',story.first?.name||'');
        put('pick-reply',story.reply.name);
        put('pick-notice','');
        mark();show('modal-pick',true);
        sheet.scrollTop=0;render();schedule();
    }
    function schedule(){
        clearTimeout(timer);timer=null;
        if(!playing||!story)return;
        timer=setTimeout(()=>{
            if(index<timeline.length-1)index++;
            if(index===timeline.length-1)pause();
            render();schedule();
        },timeline[index].ms);
    }
    function toggle(){
        if(!story)return;
        if(playing)pause();
        else{
            if(index===timeline.length-1)index=0;
            playing=true;
        }
        render();schedule();
    }
    function step(delta){
        if(!story)return;
        pause();index=Math.max(0,Math.min(timeline.length-1,index+delta));
        render();
    }
    function jump(stage){
        if(!story)return;
        pause();comparison=false;timeline=sequence(story);
        index=Math.max(0,timeline.findLastIndex(f=>f.stage===stage));
        render();
    }
    function compare(){
        if(!story?.reply.best)return;
        pause();comparison=!comparison;
        timeline=sequence(story,comparison);index=timeline.length-1;
        render();
    }
    const points=n=>n+' point'+(n===1?'':'s');
    const treats=n=>n+' treat'+(n===1?'':'s');
    function tell(frame){
        const {first,reply,supplied}=story;
        const {stage,p}=frame;
        if(stage==='best'){
            const delta=p.score-reply.score,gem=p.gems-reply.gems;
            const gain=delta===0?'Same score':delta+' more point'+(delta===1?'':'s');
            const cost=gem===0?'Same treats':Math.abs(gem)+(gem<0?' fewer':' more')+' treat'+(Math.abs(gem)===1?'':'s');
            return [gain+' · '+cost+' compared with '+reply.word+'.','I’d count the treats, too.'];
        }
        if(!first)return [reply.name+' played '+reply.word+' in round '+reply.round+'.','Good choice. I was watching.'];
        const id=supplied[0],before=first.board[3*id],after=reply.board[3*id];
        if(stage==='first')return [first.name+' played '+first.word+'. Watch the '+before+' tile.','Keep an eye on that '+before+'. I am.'];
        if(stage==='refill'){
            const changes=first.ids.map(i=>first.board[i*3]+' → '+reply.board[i*3]);
            return [changes.join('   ·   '),'There. Right where the '+before+' was.'];
        }
        const repeat=reply.ids.filter(i=>reply.board[3*i]===after).indexOf(id);
        const which=repeat===1?'second ':repeat===2?'third ':'';
        const caption=first.name+'’s '+before+' became the '+which+after+' in '+reply.name+'’s '+reply.word+'.';
        const favourite=Array.isArray(COCO_PET_SEEDS[p.name])&&COCO_PET_SEEDS[p.name].includes(p.word);
        const remark=favourite?COCO_TEASE[p.name][1].replace('{W}',p.word)
            :p.name==='Shawn'?'That’s my human. I knew you’d spot it.'
            :p.name==='Keith'?'Fine. That one deserves a slow blink.'
            :p.name==='Coco'?'Obviously I planned that.'
            :'Two turns. One very good spot.';
        return [caption,remark];
    }
    function drawBoard(board,ids,marked=[],fresh=[]){
        const grid=el('pick-board');
        grid.innerHTML='';
        for(let i=0;i<25;i++){
            const tile=new Tile(i,Math.floor(i/5),i%5,board[i*3]);
            tile.multiplier=CODE_MULT[board[i*3+1]]||null;
            tile.hasGem=board[i*3+2]==='*';tile.isSelected=ids.includes(i);
            const t=tile.render(ids.at(-1)===i);
            const cell=document.createElement('div');
            cell.className=t.className;cell.innerHTML=t.innerHTML;
            if(tile.isSelected)cell.dataset.path=ids.indexOf(i)+1;
            if(fresh.includes(i))cell.classList.add('fresh-letter');
            if(marked.includes(i))cell.classList.add('supplied');
            grid.append(cell);
        }
        const positions=ids.map(i=>board[3*i]+' row '+(Math.floor(i/5)+1)+', column '+(i%5+1));
        grid.setAttribute('aria-label',positions.join('. ')||'Refill. '+fresh.map(i=>board[3*i]+' in row '+(Math.floor(i/5)+1)+', column '+(i%5+1)).join('. '));
    }
    function render(){
        if(!story)return;
        // The caption can change height by several lines with large type.
        // Anchor only a visible control, so a reader who has scrolled back
        // to the board during playback stays there.
        const active=document.activeElement,sheet=el('story-sheet');
        const before=active?.closest('.pick-controls,.pick-options')&&active.getBoundingClientRect();
        const view=before&&sheet.getBoundingClientRect();
        const f=timeline[index], {stage,p,n}=f;
        const refill=stage==='refill',alt=stage==='best',finished=n===p.ids.length;
        const path=p.ids.slice(0,n),word=refill?'New letters':p.word.slice(0,n);
        const [caption,remark]=tell(f);
        for(const s of ['first','refill','reply'])el('pick-'+s).setAttribute('aria-pressed',String(stage===s||s==='reply'&&alt));
        put('pick-quip',remark);
        put('pick-word',word);
        el('pick-word').classList.toggle('long',word.length>9);
        put('pick-caption',caption);
        const stats=refill?'After '+story.first.word:points(p.score)+' ·  '+treats(p.gems);
        if(el('pick-points').textContent!==stats){
            // Only the crystal is markup. Put the player's word into a text node.
            put('pick-points',stats);
            if(!refill){
                const gem=document.createElement('span');
                gem.className='ticon';gem.setAttribute('aria-hidden','true');
                el('pick-points').replaceChildren(points(p.score)+' · ',gem,' '+treats(p.gems));
            }
        }
        const supplied=refill?story.supplied:stage==='reply'?story.supplied.filter(i=>path.includes(i)):[];
        drawBoard(p.board,path,supplied,refill?story.first.ids:[]);
        const progress=refill?'Refill':`Letter ${n} of ${p.ids.length}`;
        put('pick-progress',progress);
        el('pick-prev').disabled=index===0;el('pick-next').disabled=index===timeline.length-1;
        put('pick-play',playing?'Pause':index===timeline.length-1?'Again':'Play');
        const canCompare=!!story.reply.best&&(stage==='reply'||alt);
        el('pick-compare').disabled=!canCompare;
        if(active?.disabled&&active.closest('#modal-pick'))el('pick-play').focus({preventScroll:true});
        el('pick-compare').classList.toggle('absent',!story.reply.best);
        if(el('pick-action')){
            put('pick-action',alt?'Back':'Compare');
            put('pick-detail',alt?' to '+story.reply.word:' board best');
        }else put('pick-compare',alt?'Back to '+story.reply.word:'Compare board best');
        el('pick-compare').setAttribute('aria-pressed',String(alt));
        if(!playing||finished||refill){
            const id=path.at(-1);
            const loc=!playing&&id!=null?` Row ${Math.floor(id/5)+1}, column ${id%5+1}.`:'';
            put('pick-status',(alt?'Board best':p.name)+'. '+word+'. '+progress+'.'+loc+' '+stats+'. '+caption);
        }
        if(before&&before.top<view.bottom&&before.bottom>view.top){
            const after=document.activeElement.getBoundingClientRect();
            const top=Math.max(view.top+8,Math.min(before.top,view.bottom-after.height-8));
            if(Math.abs(after.top-top)>1)sheet.scrollTop+=after.top-top;
        }
    }
    function init(){
        if(!document.querySelector('#modal-pick'))return;
        mark();
        el('pick-pet').innerHTML=COCO_LOUNGE;
        el('pick-pet').onclick=()=>{if(soundEnabled){initAudio();playPurr()}};
        el('modal-pick').addEventListener('keydown',e=>{
            if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();step(e.key==='ArrowLeft'?-1:1)}
        });
        document.addEventListener('visibilitychange',()=>{if(document.hidden&&playing){pause();render()}});
        window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener?.('change',e=>{if(e.matches&&playing){pause();render()}});
    }
    function share(){if(story&&(!game||game.over)){pause();render();Challenge.open(story)}}
    return {init,recap,refresh,under,link,share,single,watch,open,close,stop,step,jump,compare,toggle,save,saved,library,closeLibrary,sequence};
})();
