// A challenge travels entirely in the link fragment. Never serialize the
// story, a game, a player, current location parameters or a dictionary.
const Challenge = (() => {
    const prefix='#challenge=';
    const base=new URL('./',document.currentScript?.src || location.origin+location.pathname);
    const el=id=>document.getElementById('challenge-'+id);

    function clean(p) {
        if (p?.v!==1 || Object.keys(p).sort().join()!=='board,bonus,ids,v'
            || !Picks.score(p.board,p.ids,p.bonus)) return null;
        return {v:1,board:p.board,ids:[...p.ids],bonus:[...p.bonus]};
    }
    function packet(data) {
        const story=Picks.clean(data);
        if (!story) return null;
        const {board,ids}=story.reply;
        return clean({v:1,board,ids,bonus:story.bonus});
    }
    function fragment(p) {
        // This small alphabet is entirely ASCII. Encoding keeps the answer
        // out of link text. It is not a secret from anyone holding the URL.
        return prefix + btoa(JSON.stringify(p)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
    }
    function link(p) {
        const valid=clean(p);
        if (!valid || !/^https?:$/.test(base.protocol) || base.origin!==location.origin) return null;
        return base.origin+base.pathname+fragment(valid);
    }
    function read(hash) {
        if (typeof hash!=='string' || hash.length>640 || !hash.startsWith(prefix)) return null;
        const encoded=hash.slice(prefix.length);
        if (!/^[A-Za-z0-9_-]+$/.test(encoded)) return null;
        try {
            const raw=atob(encoded.replaceAll('-','+').replaceAll('_','/'));
            const p=clean(JSON.parse(raw));
            // Reject duplicate keys, padding tricks, extra bytes and alternate
            // spellings. Accept exactly what this version would have copied.
            return p && fragment(p)===hash ? p : null;
        } catch {return null}
    }
    const count=(n,noun)=>n+' '+noun+(n===1?'':'s');
    const points=s=>count(s.score,'point')+' · '+count(s.gems,'treat');
    function rules(bonus) {
        const entries=[];
        for(let i=2;i<bonus.length;i++) {
            const first=i;
            while(i+1<bonus.length && bonus[i+1]===bonus[first]) i++;
            if(bonus[i]) entries.push(first+(first===i?'':'–'+i)+' letters +'+bonus[i]);
        }
        return entries.length ? entries.join(' · ') : 'No extra points for length';
    }

    // This turn deliberately has no Game, opponent, refill or storage. A
    // guess uses the local word list, never the answer as a validation oracle.
    function turn(packet) {
        const data=clean(packet);
        if(!data) return null;
        const {board,bonus}=data;
        let path=[], phase='trying', cue='', mine=null, theirs=null, showMine=false;
        const play=ids=>({ids:[...ids], ...Picks.score(board,ids,bonus)});
        const typed=()=>path.map(id=>board[id*3]).join('');
        function view() {
            const current=theirs ? (showMine ? mine : theirs) : mine ||
                (path.length>=2 ? play(path) : {word:typed(),ids:[...path]});
            return {phase,cue,current,mine,theirs,showMine};
        }
        function pick(id, drag=false) {
            if(phase!=='trying' || cleanTileId(id)==null) return;
            const i=path.indexOf(id);
            if(i>=0) {
                if(drag) return;
                path.splice(i===path.length-1 ? i : i+1);
                cue='';
                return 'remove';
            }
            if(path.length && !NEIGHBORS[path.at(-1)].includes(id)) {
                if(!drag) cue='Try a tile touching your last letter.';
                return;
            }
            cue='';path.push(id);
            return 'add';
        }
        function submit() {
            if(phase!=='trying' || path.length<2) return false;
            if(!isValidWord(typed())) {
                cue=dictFileLoaded ? 'I can’t find that in this device’s word list.'
                    : 'I can’t find that yet. The full list may still be loading.';
                return false;
            }
            mine=play(path);
            phase='played';
            cue='Got yours. I’ve kept theirs under my paw.';
            return true;
        }
        function reveal() {
            if(theirs) return;
            if(!mine && path.length>=2 && isValidWord(typed())) mine=play(path);
            theirs=play(data.ids);
            phase='revealed';
            if(!mine) cue='Here’s the word they played. Follow the numbers.';
            else if(mine.ids.join()===theirs.ids.join()) cue='You saw it too. Even the path matches!';
            else if(mine.word===theirs.word) cue='Same word, different path. Nicely spotted.';
            else if(mine.score===theirs.score && mine.gems===theirs.gems) cue='A tie, right down to the treats.';
            else if(mine.score===theirs.score) cue='A tie! Now, who found more treats?';
            else {
                const diff=Math.abs(mine.score-theirs.score);
                cue=(mine.score>theirs.score?'You found ':'They found ')+diff+' more point'+(diff===1?'':'s')+'.';
            }
        }
        function choose(yours) {if(mine && theirs) showMine=yours}
        function reset() {phase='trying';cue='';path=[];mine=theirs=null;showMine=false}
        return {view,pick,submit,reveal,choose,reset};
    }

    let modal,grid,buttons,session,pointer,lastHit;
    const active=()=>!!session;
    const show=(id,on)=>el(id).classList.toggle('hidden',!on);
    const put=(id,text)=>{if(el(id).textContent!==text) el(id).textContent=text};
    function cursor(id,focus=true,preventScroll=false) {
        buttons.forEach((b,i)=>b.tabIndex=i===id?0:-1);
        if(focus) buttons[id].focus({preventScroll});
    }
    function draw(ids,editable) {
        grid.classList.toggle('show-steps',!editable);
        const board=session.data.board;
        const labels=ids.map(i=>board[3*i]+' row '+(Math.floor(i/5)+1)+', column '+(i%5+1));
        grid.setAttribute('aria-label',editable?'Challenge letter board':'Played path. '+labels.join('. '));
        buttons.forEach((b,i)=>{
            const n=ids.indexOf(i);
            b.classList.toggle('selected',n>=0 && n===ids.length-1);
            b.classList.toggle('path-tile',n>=0 && n<ids.length-1);
            b.setAttribute('aria-pressed',String(n>=0));
            if(n>=0)b.dataset.path=n+1;else delete b.dataset.path;
            if(editable)b.removeAttribute('aria-disabled');
            else {b.tabIndex=-1;b.setAttribute('aria-disabled','true')}
        });
    }
    function render() {
        const {phase,cue,current,mine,theirs,showMine}=session.turn.view();
        const trying=phase==='trying', both=!!(mine && theirs);
        const message=cue || 'Tap touching letters or drag. Diagonals count.';
        const detail=current.score!=null ? points(current) : '';
        draw(current.ids,trying);
        put('cue',message);
        put('word',current.word || 'Your word');
        el('word').classList.toggle('waiting',!current.word);
        put('score',detail);
        // Keep the reveal button below the submit row even after a good
        // guess. A second tap in the same spot must never uncover a word.
        show('attempt',!theirs);
        show('clear',trying);
        show('again',phase==='played');
        show('compare',both);
        show('reveal',!theirs);
        show('retry',!!theirs);
        el('clear').disabled=!current.ids.length;
        el('submit').disabled=!trying || current.ids.length<2;
        put('submit',trying?'Submit':'Submitted');
        if(both) {
            put('your-label','Yours · '+count(mine.gems,'treat'));
            put('their-label','Theirs · '+count(theirs.gems,'treat'));
            put('mine',mine.word+' · '+mine.score);
            put('theirs',theirs.word+' · '+theirs.score);
            el('mine').parentElement.setAttribute('aria-pressed',String(showMine));
            el('theirs').parentElement.setAttribute('aria-pressed',String(!showMine));
        } else {
            for(const id of ['mine','theirs','your-label','their-label'])put(id,'');
        }
        const owner=theirs&&!showMine ? 'Their play' : 'Your word';
        put('status',[owner,current.word,detail,message].filter(Boolean).join('. '));
    }
    function pick(id,drag=false) {
        if(!session?.turn) return;
        const change=session.turn.pick(id,drag);
        if(change==='add') SFX.tileSelect();
        if(change==='remove') SFX.tileDeselect();
        if(change || !drag)render();
    }
    function bind() {
        grid.addEventListener('keydown',e=>{
            const b=e.target.closest('.tile');
            if(!b || !session?.turn || b.hasAttribute('aria-disabled')) return;
            const id=Number(b.dataset.id),col=id%5;
            const next={ArrowUp:id>=5?id-5:id,ArrowDown:id<20?id+5:id,
                ArrowLeft:col?id-1:id,ArrowRight:col<4?id+1:id,Home:id-col,End:id-col+4};
            if(Object.hasOwn(next,e.key)) {e.preventDefault();cursor(next[e.key])}
            else if(e.key==='Backspace') {e.preventDefault();pick(session.turn.view().current.ids.at(-1))}
            // Native buttons provide Enter, Space and assistive activation via click.
            else if(e.repeat && (e.key==='Enter'||e.key===' ')) e.preventDefault();
        });
        grid.addEventListener('click',e=>{
            if(e.detail!==0 || e.pointerType==='touch' || e.pointerType==='pen' || e.sourceCapabilities?.firesTouchEvents)return;
            const b=e.target.closest('.tile');
            if(b) pick(Number(b.dataset.id));
        });
        grid.addEventListener('pointerdown',e=>{
            const b=e.target.closest('.tile');
            if(!b || !session?.turn || b.hasAttribute('aria-disabled') || e.isPrimary===false || e.button!==0)return;
            e.preventDefault();
            pointer=e.pointerId;
            grid.setPointerCapture?.(pointer);
            lastHit=Number(b.dataset.id);
            cursor(lastHit,true,true);
            pick(lastHit);
        });
        grid.addEventListener('pointermove',e=>{
            if(pointer==null || pointer!==e.pointerId)return;
            const tile=document.elementFromPoint(e.clientX,e.clientY)?.closest('.tile');
            if(!tile || !grid.contains(tile))return;
            const id=Number(tile.dataset.id);
            if(lastHit!==id){lastHit=id;pick(id,true)}
        });
        for(const name of ['pointerup','pointercancel','lostpointercapture']) {
            grid.addEventListener(name,e=>{if(pointer===e.pointerId)pointer=null});
        }
    }
    function reset() {
        session.turn.reset();
        render();cursor(0);
    }
    async function copy() {
        const preview=session;
        if(!preview?.link)return;
        try {
            await navigator.clipboard.writeText(preview.link);
            if(session===preview)put('notice','Link copied. Nothing has been sent.');
        } catch {
            if(session!==preview)return;
            el('link').focus();el('link').select();
            put('notice','Select and copy the link above.');
        }
    }
    function stop() {
        if(!session)return;
        modal.classList.add('hidden');
        grid.replaceChildren();
        grid.removeAttribute('aria-label');
        el('link').value='';
        for(const id of ['word','score','status','mine','theirs','your-label','their-label','notice','rules'])put(id,'');
        session=buttons=pointer=null;
    }
    function close() {
        if(session?.hash && session.hash===location.hash) {
            try {history.replaceState(history.state,'',location.pathname+location.search)} catch {}
        }
        stop();
    }
    function showSheet(data,url,hash) {
        const preview=!!url;
        session={data,link:url,hash};
        modal.dataset.mode=!data?'error':preview?'preview':'play';
        put('title',!data?'Missing board':preview?'Challenge preview':'Can you see what I saw?');
        show('preview',preview);
        show('controls',data && !preview);
        show('frame',!!data);
        show('result',!!data);
        if(!data)put('cue','I can’t open this board. Ask for the full challenge link.');
        else {
            const {board,ids,bonus}=data;
            buttons=Array.from({length:25},(_,i)=>{
                const tile=new Tile(i,Math.floor(i/5),i%5,board[3*i]);
                tile.multiplier=CODE_MULT[board[3*i+1]]||null;
                tile.hasGem=board[3*i+2]==='*';
                return tile.render(false);
            });
            grid.replaceChildren(...buttons);
            if(preview) {
                const play=Picks.score(board,ids,bonus);
                draw(ids,false);
                put('word',play.word);el('word').classList.remove('waiting');
                put('score',points(play));
                put('cue','I’ll show the board first and keep the word under my paw.');
                put('rules',rules(bonus));
                el('link').value=url;
            } else {
                session.turn=turn(data);
                buttons[0].setAttribute('aria-describedby','challenge-cue challenge-keys');
                cursor(0,false);render();
            }
        }
        modal.classList.remove('hidden');
        el('sheet').scrollTop=0;
    }
    function open(data) {
        if(!modal || active() || (game && !game.over))return false;
        const p=packet(data),url=link(p);
        if(!url)return false;
        showSheet(p,url);
        return true;
    }
    function receive() {
        // Explicit invitations win. Never interrupt setup, a live board or a
        // different dialog when someone follows a second link in this tab.
        if(game || NET.async || new URLSearchParams(location.search).has('game')
            || !document.querySelector('#welcome:not(.hidden)'))return;
        if(session?.hash && session.hash!==location.hash)stop();
        if(active() || !location.hash.startsWith(prefix)
            || document.querySelector('.modal:not(.hidden):not(#modal-start)'))return;
        showSheet(read(location.hash),null,location.hash);
    }
    function init() {
        if(modal || !document.querySelector('#modal-start'))return;
        modal=document.createElement('div');
        modal.id='modal-challenge';modal.className='modal hidden';
        modal.innerHTML=`<div class="modal-content" id="challenge-sheet">
            <div class="challenge-heading">
                <div><div class="eyebrow">SpellCoco ✦ Challenge</div>
                <h2 id="challenge-title" data-initial-focus></h2></div>
                <button type="button" id="challenge-close" data-close>Close</button>
            </div>
            <div class="challenge-coach">
                <span aria-hidden="true">${COCO_MARK}</span>
                <p id="challenge-cue"></p>
            </div>
            <div id="challenge-frame">
                <div class="grid" id="challenge-grid" role="group"></div>
                <span class="sr-only" id="challenge-keys">Move with arrows. Enter or Space picks a tile. Backspace takes a letter back. Escape closes the challenge.</span>
            </div>
            <div id="challenge-result"><strong id="challenge-word"></strong><span id="challenge-score"></span></div>
            <div id="challenge-controls">
                <div id="challenge-attempt">
                    <button type="button" class="btn-clear" id="challenge-clear">Clear</button>
                    <button type="button" class="btn-clear" id="challenge-again">Try again</button>
                    <button type="button" class="btn-submit" id="challenge-submit">Submit</button>
                </div>
                <div id="challenge-compare" role="group" aria-label="Compare paths">
                    <button type="button"><small id="challenge-your-label"></small><span id="challenge-mine"></span></button>
                    <button type="button"><small id="challenge-their-label"></small><span id="challenge-theirs"></span></button>
                </div>
                <div class="challenge-actions">
                    <button type="button" id="challenge-retry">Try again</button>
                    <button type="button" id="challenge-reveal">Reveal their play</button>
                </div>
                <span class="sr-only" id="challenge-status" role="status" aria-atomic="true"></span>
            </div>
            <div id="challenge-preview">
                <p>Only this board, the marked play and length bonuses go in the link. No names or room access. Anyone with the link can reveal the play.</p>
                <p id="challenge-rules"></p>
                <label for="challenge-link">Anonymous link</label>
                <textarea readonly rows="2" id="challenge-link" spellcheck="false"></textarea>
                <button type="button" class="btn-submit" id="challenge-copy">Copy link</button>
                <p id="challenge-notice" role="status"></p>
            </div>
        </div>`;
        document.body.append(modal);
        grid=el('grid');bind();
        el('close').onclick=close;
        el('copy').onclick=copy;
        el('link').onclick=()=>el('link').select();
        el('clear').onclick=el('again').onclick=el('retry').onclick=reset;
        el('submit').onclick=()=>{
            const valid=session.turn.submit();
            render();
            if(valid){SFX.submit();el('again').focus()}
            else SFX.invalid();
        };
        el('reveal').onclick=()=>{
            session.turn.reveal();render();
            (session.turn.view().mine?el('theirs').parentElement:el('retry')).focus();
        };
        for(const id of ['mine','theirs']) {
            el(id).parentElement.onclick=()=>{session.turn.choose(id==='mine');render()};
        }
        window.addEventListener('hashchange',receive);
        receive();
    }
    return {init,open,active,stop,packet,link,read,turn};
})();
