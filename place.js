// Keep the real board, dictionary, clock and controls. Nothing in this
// layout is part of a turn, a room message or a save.
const Place = (() => {
    let ready=false;
    function init(){
        const main=document.querySelector('#app');
        const grid=main?.querySelector('#grid');
        if(ready||!grid)return;
        ready=true;
        const find=s=>main.querySelector(s);
        const side=find('.side-panel'),panel=find('.grid-panel'),header=find('header');
        const scores=find('.player-bar-wrap'),list=find('#player-list'),lounge=find('#coco-lounge');
        const actions=find('.action-zone'),controls=find('.action-buttons'),submit=find('#btn-submit');
        const timer=find('#timer-display'),bubble=find('#coco-bubble');
        const checker=find('.dict-checker'),input=find('#dict-check-input');
        const here=()=>game&&!game._dead&&!game.over&&game.tiles.length&&!main.inert;
        const scroll=(el,block='nearest')=>el.scrollIntoView({block,inline:'nearest',behavior:'instant'});
        function make(tag,cls,text){
            const el=document.createElement(tag);
            el.className=cls;
            if(text)el.textContent=text;
            return el;
        }
        function button(id,text,fn){
            const b=make('button','plain',text);
            b.type='button';b.id=id;b.onclick=fn;
            return b;
        }
        // Mark the original v106 locations. A resize may happen while the
        // dictionary's own media query is moving it between columns.
        function marker(el){
            const mark=document.createComment('place');
            el.before(mark);
            return mark;
        }
        function insert(el,parent,next=null){
            if(el===next||(el.parentNode===parent&&el.nextSibling===next))return;
            // Some Chromium releases can leave a child of a size container
            // without a layout box after moveBefore (e.g. the score preview).
            // Restore focus and the text selection after moving the nodes.
            parent.insertBefore(el,next);
        }
        const restore=(el,mark)=>insert(el,mark.parentNode,mark.nextSibling);
        const clockHome=marker(timer),cocoHome=marker(lounge),scoresHome=marker(scores),actionsHome=marker(actions);
        const extra=make('div','mini-turn'),headline=make('div','whose-turn');
        const smallRound=make('span','small-round');
        extra.append(headline);
        side.prepend(extra);
        scores.append(smallRound);
        if(!find('h1'))main.prepend(make('h1','sr-only','SpellCoco'));

        const launch=make('div','jump-row'),guide=make('div','return-row');
        const dictKey=button('jump-dict','Dictionary',openDictionary);
        const scoreKey=button('jump-scores','Scores',openScores);
        const backKey=button('jump-back','Back to word',back);
        const scoreBack=button('scores-back','Back to word',back);
        dictKey.setAttribute('aria-keyshortcuts','D');
        dictKey.setAttribute('aria-controls','dict-check-input');
        dictKey.title='Check a word. Press D while the board has focus.';
        scoreKey.setAttribute('aria-controls','player-list');
        for(const b of [backKey,scoreBack]){
            b.setAttribute('aria-keyshortcuts','Escape');
            b.setAttribute('aria-controls','grid');
        }
        launch.append(scoreKey,dictKey);
        controls.after(launch);
        scores.prepend(scoreBack);
        const hint=make('span','return-hint','Esc returns to your tile.');
        guide.append(backKey,hint);
        checker.querySelector('.quiet-body').append(guide);
        find('#board-keys').append(' D opens the dictionary. Escape in the dictionary or scores returns to your tile.');

        // The keyboard cursor may differ from the last letter of the word.
        // Track it even if a tap on a shortcut takes focus off the board.
        let cursor=null,turn=null,match=null,mode='',frame=0,card=null;
        const tileId=()=>cursor??game.selection.at(-1)??game._gridFocus??0;
        function noticeTurn(){
            const key=game.round+'/'+game.turnIndex;
            const fresh=match!==game;
            if(fresh||turn!==key){
                match=game;turn=key;cursor=null;
                headline.textContent=game.currentPlayer.name+'’s turn';
                const round=game.round+' / '+CONFIG.rounds;
                headline.append(make('span','mini-round','Round '+round));
                smallRound.replaceChildren(make('span','sr-only','Round '),'✦ '+round);
                return true;
            }
            return false;
        }
        grid.addEventListener('focusin',e=>{
            if(e.target.matches('.tile'))cursor=Number(e.target.dataset.id);
        });
        grid.addEventListener('pointerdown',e=>{
            if(e.isPrimary!==false&&e.button===0)cursor=null;
        },true);
        grid.addEventListener('pointerup',e=>{
            if(e.isPrimary!==false&&here())cursor=game.selection.at(-1)??null;
        });
        function openDictionary(){
            if(!here())return;
            cursor=tileId();
            checker.open=true;
            input.focus({preventScroll:true});
            if(input.value)input.select();
            scroll(input,'center');
        }
        function openScores(){
            if(!here())return;
            cursor=tileId();
            const active=list.querySelector('.player-card.active');
            active?.focus({preventScroll:true});
            scroll(scoreBack,'start');
            if(active)scroll(active);
        }
        function back(){
            if(!here())return;
            const id=tileId();
            if(mode!=='stack'){
                side.scrollTop=0;
                panel.scrollTop=0;
                const box=side.getBoundingClientRect();
                // In an exceptionally short window, show as much of the
                // spelling as possible without scrolling past its first line.
                const deficit=submit.getBoundingClientRect().bottom+5-box.bottom;
                if(deficit>0)side.scrollTop=Math.min(deficit,find('#word-area').getBoundingClientRect().top-box.top);
            }
            game.focusTile(id,true);
            const target=grid.children[id];
            if(!target)return;
            if(mode==='stack'){
                // After looking something up below the board, a nearest
                // scroll can leave just the last row of letters visible.
                const board=grid.closest('.grid-frame'),bottom=submit.getBoundingClientRect().bottom+6;
                if(bottom-board.getBoundingClientRect().top<=innerHeight){
                    // Leave Coco just above the board when there is room.
                    const top=Math.max(bottom-innerHeight,lounge.getBoundingClientRect().top-4);
                    window.scrollBy({top,behavior:'instant'});
                }
                else if(bottom-target.getBoundingClientRect().top+6<=innerHeight)scroll(submit,'end');
                else scroll(target,'center');
            }
            target.classList.add('returned');
            target.addEventListener('blur',()=>target.classList.remove('returned'),{once:true});
            srSay((game.selection.length?find('#word-display').textContent+'. ':'')+'Back on the board.');
        }
        // Scope the two keys to this journey. A held Escape must not repeat
        // on the newly focused tile, where Escape normally clears the word.
        let held='';
        window.addEventListener('keydown',e=>{
            if(e.defaultPrevented||e.isComposing||e.altKey||e.ctrlKey||e.metaKey||!here())return;
            const key=e.key.toLowerCase();
            if(!e.repeat)held='';
            const lookup=key==='d'&&grid.contains(e.target);
            const returning=key==='escape'&&(checker.contains(e.target)||list.contains(e.target)||e.target===scoreBack);
            if(!lookup&&!returning&&!(held===key&&e.repeat))return;
            e.preventDefault();e.stopPropagation();
            if(e.repeat)return;
            held=key;
            if(lookup)openDictionary();
            else back();
        },true);
        window.addEventListener('keyup',e=>{if(e.key.toLowerCase()===held)held=''},true);

        // A long speech at high zoom can hide the tile we just returned
        // to. Keep the usual position until it would cover keyboard focus.
        function uncoverFocus(){
            const active=document.activeElement;
            if(active===bubble||bubble.classList.contains('hidden'))return;
            bubble.style.maxHeight='';
            if(!main.contains(active))return;
            const b=bubble.getBoundingClientRect(),a=active.getBoundingClientRect();
            if(!a.width||b.right<a.left-5||b.left>a.right+5||b.bottom<a.top-5||b.top>a.bottom+5)return;
            const above=a.top-13,below=innerHeight-a.bottom-13;
            bubble.classList.add('edge-speech');
            bubble.classList.toggle('speech-bottom',below>above);
            bubble.style.maxHeight=Math.max(44,above,below)+'px';
        }
        new MutationObserver(uncoverFocus).observe(bubble,{childList:true});
        // Probe with CSS order first. Reorder the actual interactive nodes
        // only when a layout changes, so Tab follows the new visual order.
        function arrange(next){
            if(next==='word'){
                insert(scores,side,header);
                insert(actions,side,scores);
                insert(lounge,extra,headline);
            }else{
                restore(lounge,cocoHome);
                if(next==='scores'){
                    insert(actions,side,header);
                    insert(scores,side,actions);
                }else{
                    restore(actions,actionsHome);
                    restore(scores,scoresHome);
                }
            }
        }
        // A fully visible dictionary beneath the board is already a shortcut.
        // Measure at the top of the panel so scrolling never reshuffles controls.
        function shortcut(){
            const below=panel.contains(checker),field=checker.open?find('.dict-checker-row'):checker.querySelector('summary');
            const limit=panel.getBoundingClientRect(),box=field.getBoundingClientRect();
            const near=below&&mode==='usual'&&box.height>0&&
                box.bottom+panel.scrollTop<=Math.min(limit.bottom,innerHeight)-3;
            if(near===launch.classList.contains('hidden'))return;
            if(near&&document.activeElement===dictKey)(checker.open?input:field).focus({preventScroll:true});
            launch.classList.toggle('hidden',near);
            hint.textContent=near?'D from a tile. Esc to return.':'Esc returns to your tile.';
        }
        function measure(){
            frame=0;
            if(!here())return;
            const active=document.activeElement,focused=main.contains(active);
            const top=side.scrollTop,boardTop=panel.scrollTop;
            const caret=active===input?[input.selectionStart,input.selectionEnd,input.selectionDirection]:null;
            const fits=()=>submit.getBoundingClientRect().bottom+side.scrollTop<=
                Math.min(innerHeight,side.getBoundingClientRect().bottom)+.75;
            noticeTurn();
            const stack=getComputedStyle(side).display==='contents';
            const old=mode;
            mode=main.dataset.closer=stack?'stack':'usual';
            restore(timer,clockHome);
            if(!stack&&!fits()){
                mode=main.dataset.closer='scores';
                insert(timer,extra);
                if(!fits())mode=main.dataset.closer='word';
            }
            if(mode!==old)arrange(mode);
            shortcut();
            if(focused&&active.isConnected&&!(active===dictKey&&launch.classList.contains('hidden'))){
                if((active===scoreKey||active===scoreBack)&&mode!=='word'){
                    list.querySelector('.player-card.active')?.focus({preventScroll:true});
                }else if(document.activeElement!==active){
                    active.focus({preventScroll:true});
                }
                if(caret)input.setSelectionRange(...caret);
            }
            side.scrollTop=old===mode?top:0;
            panel.scrollTop=boardTop;
            if(focused&&(mode!==old||caret||grid.contains(active)))scroll(document.activeElement);
            if(!bubble.classList.contains('hidden')){
                const reading=bubble.scrollTop;
                bubble.style.maxHeight='';
                positionSpeech(bubble,lounge);
                uncoverFocus();
                bubble.scrollTop=reading;
            }
        }
        function schedule(){
            if(!frame)frame=requestAnimationFrame(measure);
        }
        // The game redraws both score buttons on every update, including
        // remote selections. Restore the same seat only if it held focus.
        document.addEventListener('focusin',e=>{
            card=e.target.closest('#player-list .player-card');
            if(!bubble.classList.contains('hidden'))queueMicrotask(uncoverFocus);
        });
        new MutationObserver(()=>{
            if(!here())return;
            const next=noticeTurn();
            if(card&&!card.isConnected){
                const seat=card.dataset.seat;
                card=null;
                if(!next&&document.activeElement===document.body)list.querySelector('[data-seat="'+seat+'"]')?.focus({preventScroll:true});
            }
            if(next)schedule();
        }).observe(list,{childList:true});
        const state=new MutationObserver(schedule);
        state.observe(main,{attributes:true,attributeFilter:['inert']});
        state.observe(document.body,{attributes:true,attributeFilter:['class']});
        state.observe(timer,{attributes:true,attributeFilter:['class']});
        if(typeof ResizeObserver!=='undefined'){
            const probe=make('span','place-type');
            probe.setAttribute('aria-hidden','true');
            document.body.append(probe);
            const sizes=new ResizeObserver(schedule);
            for(const node of [probe,header,list,controls,find('#word-area'),find('.round-indicator-row'),
                find('.grid-frame'),find('.dict-checker-row'),find('#ingame-room'),find('#ingame-rejoin'),find('#unlock-audio'),timer]){
                if(node)sizes.observe(node);
            }
        }
        checker.addEventListener('toggle',schedule);
        window.addEventListener('resize',schedule);
        window.addEventListener('pageshow',schedule);
        window.visualViewport?.addEventListener('resize',schedule);
        document.fonts?.addEventListener?.('loadingdone',schedule);
        document.fonts?.ready.then(schedule);
        schedule();
    }
    return {init};
})();
