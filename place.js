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
        // On a WebKit resize the old column's computed display can survive
        // the media change for the whole next turn. Use the board breakpoints
        // directly, including the short landscape layout in play.css.
        const columns=matchMedia('(min-width:840px), (min-width:640px) and (min-height:320px) and (max-height:500px) and (orientation:landscape)');
        const scores=find('.player-bar-wrap'),list=find('#player-list'),lounge=find('#coco-lounge');
        const actions=find('.action-zone'),controls=find('.action-buttons'),submit=find('#btn-submit');
        // The watching seat has a live word in place of Clear and Submit.
        const playAnchor=()=>submit.getClientRects().length?submit:word;
        const abilities=find('.ability-bar'),pointTools=find('#point-tools');
        const timer=find('#timer-display'),bubble=find('#coco-bubble'),ability=find('#btn-hint');
        const checker=find('.dict-checker'),input=find('#dict-check-input'),boardFrame=find('.grid-frame');
        const answer=find('#dict-check-result');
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
        const clockHome=marker(timer),cocoHome=marker(lounge),speechHome=marker(bubble),scoresHome=marker(scores),actionsHome=marker(actions);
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
        input.title='D from a tile opens the dictionary. Escape returns to that tile.';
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
                smallRound.replaceChildren(make('span','round-label','Round '),round);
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
            // Centering a field which is already visible can scroll the
            // top of the board out of sight in a tall desktop window.
            const bounds=input.getBoundingClientRect(),view=panel.getBoundingClientRect();
            if(!panel.contains(checker)||bounds.top<Math.max(view.top,0)||bounds.bottom>Math.min(view.bottom,innerHeight))
                scroll(input,'center');
        }
        // In a single column the disclosure itself is the shortcut. Open
        // and focus in the same gesture so a phone can raise its keyboard.
        checker.querySelector('summary').addEventListener('click',e=>{
            if(mode!=='stack'||checker.open||e.defaultPrevented||!here())return;
            e.preventDefault();
            openDictionary();
        });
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
                const deficit=playAnchor().getBoundingClientRect().bottom+5-box.bottom;
                if(deficit>0)side.scrollTop=Math.min(deficit,find('#word-area').getBoundingClientRect().top-box.top);
            }
            game.focusTile(id,true);
            const target=grid.children[id];
            if(!target)return;
            if(mode==='stack'){
                // After looking something up below the board, a nearest
                // scroll can leave just the last row of letters visible.
                const board=grid.closest('.grid-frame'),bottom=playAnchor().getBoundingClientRect().bottom+6;
                if(bottom-board.getBoundingClientRect().top<=innerHeight){
                    // Leave Coco just above the board when there is room.
                    const top=Math.max(bottom-innerHeight,lounge.getBoundingClientRect().top-4);
                    window.scrollBy({top,behavior:'instant'});
                }
                else if(bottom-target.getBoundingClientRect().top+6<=innerHeight)scroll(playAnchor(),'end');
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

        // Keep the familiar cheek tail whenever possible. Coco's longest
        // score can last over 20 seconds with Extra time. It must not take
        // a click meant for Submit or cover the next player's spelling.
        const word=find('#word-area'),spelling=find('#word-display'),replay=find('#btn-replay');
        const replayHome=marker(replay),links=find('.turn-links'),history=find('#pair-game');
        function placeSpeech(){
            if(bubble.classList.contains('hidden')||!here())return;
            const active=document.activeElement,reading=bubble.scrollTop;
            const rect=el=>el?.getBoundingClientRect();
            const box=rect(side),stack=getComputedStyle(side).display==='contents';
            const left=stack?7:Math.max(7,box.left+6),right=stack?innerWidth-7:Math.min(innerWidth-7,box.right-8);
            const viewTop=stack?4:Math.max(4,box.top),viewEnd=stack?innerHeight-4:Math.min(innerHeight-4,box.bottom);
            const focus=active!==bubble&&main.contains(active)?rect(active):null;
            const visible=r=>r&&r.width>0&&r.height>0&&r.bottom>0&&r.top<innerHeight;
            const board=rect(grid);
            const totals=[...list.querySelectorAll('.player-totals,.player-name,.turn-tag')].map(rect);
            const wordBox=rect(word),score=bubble.classList.contains('score-lines');
            const title=score&&bubble.firstElementChild?.firstChild;
            const total=title?.nodeName==='B';
            const targets=[focus,rect(controls),rect(timer),rect(input),rect(header),
                board.top>=0&&board.bottom<=innerHeight?board:null,wordBox,rect(spelling),board,rect(launch),rect(replay),
                rect(abilities),rect(pointTools),rect(find('#btn-zoomies')),rect(find('#btn-coco')),...totals];
            const face=rect(lounge);
            function clear(avoid=targets){
                const b=rect(bubble);
                return b.top>=viewTop&&b.bottom<=viewEnd&&b.left>=3&&b.right<=innerWidth-3&&
                    !avoid.some(r=>visible(r)&&b.right>r.left-4&&b.left<r.right+4&&b.bottom>r.top-4&&b.top<r.bottom+4);
            }
            bubble.classList.remove('edge-speech','speech-bottom','speech-over','speech-slot','speech-by','speech-rest',
                'speech-total','speech-cheek','speech-cards','speech-up','speech-tight','speech-points');
            // In portrait the board is Coco’s ledge. In short landscape
            // windows he can be above the scores instead. Measure his actual
            // position so the tail follows both seats and text sizes.
            const row=rect(list),above=face.bottom<=row.top+1,wide=matchMedia('(min-width:840px)').matches;
            function nearCoco(allowCards){
                if(!visible(face)||face.top>viewEnd||mode==='word')return false;
                const stage=list.parentElement,onLeft=lounge.classList.contains('side-left');
                const tip=onLeft?face.right-row.left:row.right-face.left;
                stage.style.setProperty('--speaker',tip+'px');
                const headroom=Math.max(viewTop,rect(header).bottom+4);
                const end=above?row.bottom:Math.min(row.bottom,face.top);
                const height=Math.floor(end-Math.max(row.top,headroom)-2);
                const canCover=allowCards&&height>=44&&end<=viewEnd&&!list.contains(active);
                const overflow=()=>bubble.scrollHeight>bubble.clientHeight;
                if(!above){
                    const bottom=stack?rect(boardFrame).top-5:Math.min(face.bottom-2,wordBox.top-3);
                    const last=[...list.querySelectorAll('.player-lastword:not(:empty)')].map(rect);
                    const start=Math.max(headroom,...totals.concat(last).filter(visible).map(r=>r.bottom+3));
                    const room=Math.floor(bottom-(row.bottom<viewTop+44&&!list.contains(active)?headroom:start));
                    stage.style.setProperty('--chin',(bottom-row.bottom)+'px');
                    // A focused card stays visible. If someone has scrolled
                    // the scores away, let the message scroll beside him.
                    if(room>=44&&bottom<=viewEnd&&row.width-tip>110){
                        bubble.classList.add('speech-cheek');
                        bubble.style.setProperty('--say-height',room+'px');
                        if(overflow())bubble.classList.add('speech-tight');
                        if(!overflow())return true;
                        if(!canCover){
                            // When only one enlarged line remains, show a
                            // whole score. Scrolling reveals the original
                            // message and its accessible name never changes.
                            if(total){
                                bubble.classList.add('speech-total');
                                const line=parseFloat(getComputedStyle(bubble).lineHeight);
                                const points=title.textContent.match(/\+\d+ pts$/);
                                if(points&&rect(title).height>line+2){
                                    bubble.dataset.points=points[0];
                                    bubble.classList.add('speech-points');
                                }
                                bubble.style.setProperty('--say-height',Math.min(room,Math.max(44,Math.ceil(line)+9))+'px');
                            }
                            return true;
                        }
                        bubble.classList.remove('speech-cheek','speech-tight','speech-total');
                    }
                }
                if(!canCover)return false;
                // Cover whole rows. With large type, leave the names and
                // turn tag visible if the message fits below them.
                const edge=above?row.top+1:end-1;
                stage.style.setProperty('--lip',(edge-row.top)+'px');
                stage.style.setProperty('--reach',Math.abs(edge-(face.top+.52*face.height))+'px');
                bubble.style.setProperty('--say-height',height+'px');
                bubble.classList.add('speech-cards');
                bubble.classList.toggle('speech-up',above);
                if(overflow())bubble.classList.add('speech-tight');
                if(!above&&height>96){
                    const names=[...list.querySelectorAll('.player-name,.turn-tag')].map(rect).filter(visible);
                    const below=Math.floor(edge-Math.max(...names.map(r=>r.bottom))-3);
                    const ink=[...bubble.children].reduce((h,line)=>h+rect(line).height,0);
                    if(below>=Math.max(44,ink+16)&&below<height)bubble.style.setProperty('--say-height',below+'px');
                }
                return true;
            }
            const narrow=stack||!wide||above;
            if(narrow&&nearCoco(true)){
                bubble.scrollTop=reading;
                return;
            }
            if(mode==='word'){
                // In the shortest two-column window no overlay can clear the
                // board and the shortcuts. Scroll with them, after Submit.
                if(total)bubble.classList.add('speech-total');
                bubble.scrollTop=reading;
                return;
            }else{
                // Try the space beside his whiskers first.
                if(!stack&&mode==='usual'){
                    const stage=rect(list),current=rect(list.querySelector('.active')||list);
                    const base=Math.min(face.bottom-6,rect(actions).top-3,wordBox.top-6);
                    // On very wide screens his resting spot moves inward.
                    // Follow the cat with the point of the speech bubble.
                    const inset=lounge.classList.contains('side-left')?face.left-stage.left:stage.right-face.right;
                    const span=face.width+Math.max(0,inset-8);
                    const beside=(ledge,avoid,bottom=base)=>{
                        if(stage.width-ledge<145||Math.abs(bottom-face.bottom)>=20)return false;
                        bubble.style.setProperty('--ledge',ledge+'px');
                        bubble.style.setProperty('--tip',Math.min(65,ledge-span-6)+'px');
                        bubble.style.setProperty('--baseline',(stage.bottom-bottom)+'px');
                        bubble.classList.add('speech-by');
                        if(clear(avoid))return true;
                        bubble.classList.remove('speech-by');
                        return false;
                    };
                    // Neither the score nor Coco's quip should cover a balance.
                    // The empty prompt can lend him space until the first tap.
                    const inner=Math.ceil(span+20);
                    const outer=Math.max(inner,Math.ceil(current.width+4));
                    if(score&&beside(outer,targets))return;
                    if(beside(inner,targets))return;
                    // At large type a second line can miss the ledge by just
                    // a few pixels. Borrow empty padding above the text only.
                    if(score&&!word.querySelector('.inline-note')&&!find('#btn-undo-swap').offsetWidth){
                        const top=Math.min(...[...word.children].map(rect).filter(visible).map(r=>r.top));
                        const lower=Math.min(face.bottom+9,wordBox.top+12,top-6);
                        if(lower>base&&beside(inner,targets.filter(r=>r!==wordBox),lower))return;
                    }
                    if(spelling.classList.contains('empty')&&game.myTurn&&!game.pendingSwap&&
                        !find('#btn-undo-swap').offsetWidth&&!word.querySelector('.inline-note')){
                        bubble.classList.add('speech-rest');
                        if(clear([focus,rect(controls),rect(timer),rect(input),board,rect(abilities),rect(pointTools),...totals]))return;
                        bubble.classList.remove('speech-rest');
                    }
                    if(!score&&beside(outer,targets))return;
                }
                if(clear())return;
                if(wide){
                    bubble.classList.add('speech-over');
                    if(clear())return;
                    bubble.classList.remove('speech-over');
                }
            }
            // In short, magnified two-column layouts, use the spare half
            // of the ledge before considering a detached announcement.
            if(!narrow&&nearCoco(false)){
                bubble.scrollTop=reading;
                return;
            }
            // At extreme zoom, find a readable strip in the controls
            // column. Give focus and the action buttons first choice, then
            // the letters and clock. Keep the text full size and scrollable.
            const width=Math.min(score&&!stack?680:440,right-left);
            bubble.classList.add('edge-speech','speech-slot');
            bubble.style.setProperty('--say-left',Math.ceil(left+(right-left-width)/2)+'px');
            bubble.style.setProperty('--say-width',Math.floor(width)+'px');
            const style=getComputedStyle(bubble);
            const line=parseFloat(style.lineHeight)||1.35*parseFloat(style.fontSize);
            const wanted=Math.min(Math.max(48,line+20),Math.max(44,innerHeight/3));
            let ranges=[[7,innerHeight-7]];
            const size=([a,b])=>b-a;
            function avoid(r){
                if(!visible(r)||r.left>=right||r.right<=left)return;
                const next=ranges.flatMap(([a,b])=>[[a,Math.min(b,r.top-6)],[Math.max(a,r.bottom+6),b]])
                    .filter(span=>size(span)>=wanted);
                if(next.length)ranges=next;
            }
            for(const r of [...targets,face])avoid(r);
            const [a,b]=ranges.sort((x,y)=>size(y)-size(x))[0];
            bubble.style.setProperty('--say-height',Math.max(1,Math.floor(b-a))+'px');
            if(total&&bubble.scrollHeight>bubble.clientHeight+1){
                bubble.classList.add('speech-total');
                const h=rect(title).height+10;
                if(h<=b-a)bubble.style.setProperty('--say-height',Math.max(44,Math.ceil(h))+'px');
                else bubble.classList.remove('speech-total');
            }
            const y=a===7?a:b-rect(bubble).height;
            bubble.style.setProperty('--say-top',Math.round(y)+'px');
            bubble.scrollTop=reading;
        }
        let speechFrame=0;
        function checkSpeech(){
            if(speechFrame||bubble.classList.contains('hidden'))return;
            speechFrame=requestAnimationFrame(()=>{speechFrame=0;placeSpeech()});
        }
        new MutationObserver(()=>{
            // A new score starts at its first line even when the last
            // speaker had scrolled to the end. Resizing preserves the line.
            bubble.scrollTop=0;
            placeSpeech();
        }).observe(bubble,{childList:true});
        new MutationObserver(()=>{
            if(!bubble.classList.contains('hidden'))placeSpeech();
        }).observe(spelling,{attributes:true,attributeFilter:['class']});
        for(const el of [window,side,panel])el.addEventListener('scroll',checkSpeech,{passive:true});

        // Probe with CSS order first. Reorder the actual interactive nodes
        // only when a layout changes, so Tab follows the new visual order.
        function arrange(next){
            if(next==='word'){
                insert(scores,side,header);
                insert(actions,side,scores);
                insert(lounge,extra,headline);
                controls.after(bubble);
            }else{
                restore(lounge,cocoHome);
                restore(bubble,speechHome);
                if(next==='scores'){
                    insert(actions,side,header);
                    insert(scores,side,actions);
                }else{
                    restore(actions,actionsHome);
                    restore(scores,scoresHome);
                }
            }
        }
        // Use the space under the actual board, including when the browser
        // enlarges type independently. Never make a tile smaller to fit a lookup.
        function fitDictionary(){
            if(!panel.contains(checker)){
                delete checker.dataset.layout;
                delete checker.dataset.space;
                return;
            }
            const style=getComputedStyle(panel);
            const available=innerHeight-boardFrame.getBoundingClientRect().bottom-panel.scrollTop-
                parseFloat(style.rowGap)-parseFloat(style.paddingBottom);
            const line=parseFloat(getComputedStyle(input).fontSize);
            const layout=available<62+1.5*line?'inline':available<123+2*line?'short':'full';
            if(checker.dataset.layout!==layout)checker.dataset.layout=layout;
            // A reading style can enlarge inputs and results independently
            // of both the page root and the disclosure's own type.
            const measure=checker.getBoundingClientRect().width/
                Math.max(line,parseFloat(getComputedStyle(answer).fontSize));
            const space=measure<15.7?'tight':measure<21.4?'brief':'regular';
            if(checker.dataset.space!==space)checker.dataset.space=space;
        }
        // A fully visible dictionary beneath the board is already a shortcut.
        // Measure at the top of the panel so scrolling never reshuffles controls.
        function shortcut(){
            const below=panel.contains(checker),field=checker.open?find('.dict-checker-row'):checker.querySelector('summary');
            // Leave room directly under Submit for abilities or a shared
            // pointer. Keep the return key inside the dictionary on phones.
            if(mode==='stack'){
                if(launch.contains(document.activeElement))(checker.open?input:field).focus({preventScroll:true});
                launch.classList.add('hidden');
                guide.classList.remove('hidden');
                return;
            }
            const limit=panel.getBoundingClientRect(),box=field.getBoundingClientRect();
            // The panel may hug its last row. A 1px border can measure
            // 0.995px at 150% display scaling with 67% browser zoom.
            const near=below&&mode!=='word'&&box.height>0&&
                box.bottom+panel.scrollTop<=Math.min(limit.bottom+.75,innerHeight-1);
            // On a short desktop the keyboard jump should never claim
            // the last visible row ahead of the three everyday actions.
            const after=mode==='word'?bubble:below?abilities:controls;
            if(launch.previousElementSibling!==after)after.after(launch);
            if(near&&document.activeElement===backKey)input.focus({preventScroll:true});
            guide.classList.toggle('hidden',near);
            if(near===launch.classList.contains('hidden'))return;
            if(near&&document.activeElement===dictKey)(checker.open?input:field).focus({preventScroll:true});
            launch.classList.toggle('hidden',near);
        }
        function measure(){
            frame=0;
            if(!here())return;
            const active=document.activeElement,focused=main.contains(active);
            const top=side.scrollTop,boardTop=panel.scrollTop;
            const caret=active===input?[input.selectionStart,input.selectionEnd,input.selectionDirection]:null;
            const fits=()=>playAnchor().getBoundingClientRect().bottom+side.scrollTop<=
                Math.min(innerHeight,side.getBoundingClientRect().bottom)+.75;
            noticeTurn();
            const stack=!columns.matches;
            if(panel.contains(checker)){
                // A user style may change buttons without changing the root.
                const text=getComputedStyle(ability),px=parseFloat(text.fontSize);
                const line=parseFloat(text.lineHeight)||px*1.17;
                const width=Math.round(px*25)+'px';
                if(side.style.getPropertyValue('--action-width')!==width)side.style.setProperty('--action-width',width);
                // Measure the new font before applying the focus margins.
                // Otherwise WebKit can retain the previous height's styles
                // for both panels until the next turn redraws the scores.
                main.classList.toggle('short-window',innerHeight<=800);
                main.toggleAttribute('data-snug',innerHeight<Math.min(840,Math.max(575,px*25+45,line*21)));
            }else{
                main.classList.remove('short-window');
                main.removeAttribute('data-snug');
            }
            const old=mode;
            mode=main.dataset.closer=stack?'stack':'usual';
            restore(timer,clockHome);
            fitDictionary();
            if(!stack&&!fits()){
                mode=main.dataset.closer='scores';
                insert(timer,extra);
                if(!fits())mode=main.dataset.closer='word';
            }
            if(mode!==old)arrange(mode);
            // Use the same Replay button in both layouts. Pair it with history
            // on a roomy desk. Keep it next to Zoomies on a short screen and
            // above the dictionary on phones. Keyboard order follows the move.
            if(links&&mode==='usual'&&!main.hasAttribute('data-snug')&&panel.contains(checker))insert(replay,links,history);
            else restore(replay,replayHome);
            shortcut();
            if(focused&&active.isConnected&&!(active===dictKey&&launch.classList.contains('hidden'))&&
                !(active===backKey&&guide.classList.contains('hidden'))){
                if((active===scoreKey||active===scoreBack)&&mode!=='word'){
                    list.querySelector('.player-card.active')?.focus({preventScroll:true});
                }else if(document.activeElement!==active){
                    active.focus({preventScroll:true});
                }
                if(caret)input.setSelectionRange(...caret);
            }
            side.scrollTop=old===mode?top:0;
            panel.scrollTop=boardTop;
            // A result resize must not immediately scroll the answer away
            // just because Enter left the caret in the field above it.
            if(focused&&(mode!==old||(caret&&!answer.textContent)||grid.contains(active)))scroll(document.activeElement);
            placeSpeech();
        }
        function schedule(){
            if(!frame)frame=requestAnimationFrame(measure);
        }
        // The game redraws both score buttons on every update, including
        // remote selections. Restore the same seat only if it held focus.
        document.addEventListener('focusin',e=>{
            card=e.target.closest('#player-list .player-card');
            // Keep his message under the fingertip between press and release.
            if(e.target!==bubble&&!bubble.classList.contains('hidden'))queueMicrotask(placeSpeech);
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
                boardFrame,find('.dict-checker-row'),answer,ability,pointTools,find('#ingame-room'),find('#ingame-rejoin'),find('#unlock-audio'),timer]){
                if(node)sizes.observe(node);
            }
        }
        checker.addEventListener('toggle',schedule);
        // Check can add a second line below an already focused field. Reveal
        // the verdict once, without moving keyboard focus or chasing scroll.
        new MutationObserver(()=>{
            if(!answer.textContent||!checker.open||!here())return;
            requestAnimationFrame(()=>{
                if(!answer.textContent||!checker.open||!here())return;
                // Safari does not focus a tapped Check button.
                if(document.activeElement!==document.body&&!checker.contains(document.activeElement))return;
                const r=answer.getBoundingClientRect();
                const parent=(panel.contains(checker)?panel:side).getBoundingClientRect();
                const screen=window.visualViewport;
                const top=Math.max(screen?.offsetTop||0,parent.top);
                const bottom=Math.min(screen?screen.offsetTop+screen.height:innerHeight,parent.height?parent.bottom:Infinity);
                if(r.bottom>bottom+1||r.top<top-1)scroll(answer,r.height>bottom-top?'start':'nearest');
            });
        }).observe(answer,{childList:true});
        window.addEventListener('resize',schedule);
        window.addEventListener('pageshow',schedule);
        window.visualViewport?.addEventListener('resize',schedule);
        document.fonts?.addEventListener?.('loadingdone',schedule);
        document.fonts?.ready.then(schedule);
        schedule();
    }
    return {init};
})();

// The globe reports this device's connection. Only the roster can say
// whether the other seat is also here. Neither name is markup.
const RoomTools=(()=>{
    const el=id=>document.getElementById(id);
    const close=()=>el('modal-room')?.classList.add('hidden');
    function refresh(){
        const sheet=el('modal-room');
        if(!sheet||sheet.classList.contains('hidden'))return;
        if(!game||game.over||NET.mode==='local')return close();
        function change(id,str){
            const node=el(id);
            if(node&&node.textContent!==str)node.textContent=str;
        }
        const mine=NET.myIndex,them=1-mine;
        change('room-me',(game.players[mine]?.name||NET.myName||'Player')+' (you)');
        change('room-them',game.players[them]?.name||NET.oppName||'Other player');
        for(const self of [true,false]){
            const id=self?'room-mine':'room-theirs';
            const [state,label]=netDotState(self);
            el(id).className=state;
            change(id,state==='ok'?'Connected':state==='bad'?(self?'Offline':'Away'):
                label==='status unknown'?'Unknown':'Reconnecting…');
        }
        el('room-switch').classList.toggle('hidden',!(NET.async&&NET.code));
        // A new browser can only see moves the room has received.
        const waiting=NET.pendingStart||NET.pendingMove;
        const blocked=waiting||!NET.connected||!NET.open()||navigator.onLine===false;
        el('room-switch').classList.toggle('unsaved',!!blocked);
        const saved='Copy the link and close this tab. Open the link in your other browser and choose your own name.';
        const wait=NET.pendingStart?'the room saves this game':waiting?'your move saves':'you reconnect';
        change('room-switch-note',blocked?'Keep this game open until '+wait+'. You can copy the link now.':saved);
    }
    function open(){
        if(!game||game.over||NET.mode==='local')return;
        el('modal-room').classList.remove('hidden');refresh();
    }
    return {open,close,refresh};
})();

// A pointer is an invitation to look, never a tile selection. Only a
// deliberate second action sends it. This module owns no game or save data.
const Pointing=(()=>{
    const by=id=>document.getElementById(id);
    const button=()=>by('point-button');
    const text=(id,value)=>{const node=by(id);if(node.textContent!==value)node.textContent=value};
    const show=(id,on)=>by(id).classList.toggle('hidden',!on);
    let enabled=true,peer=null,armed=false,stamp='',mark=null,hint='',task=0;
    let last=-Infinity;
    const paired=()=>!!(NET.async&&NET.caps?.point&&NET.connected&&NET.oppPresent===true&&
        NET.open()&&NET.seat===NET.myIndex&&(NET.seat===0||NET.seat===1));
    const ready=g=>!!(g&&!g.over&&!g._dead&&g.tiles?.length===25&&enabled&&peer===true&&
        paired()&&!NET.pendingStart&&!NET.pendingMove&&cleanGameId(g.id)&&Number.isSafeInteger(NET.rev)&&NET.rev>=0);
    const watching=g=>g&&!g._dead&&!g.over&&NET.mode!=='local'&&!g.myTurn;
    // Countdown ticks advance the room revision without moving a tile.
    // Bind the local gesture to its board and check the live revision on the wire.
    const key=g=>[NET.code,g.id,g.turnIndex,g.round,boardCode(g.tiles)].join('|');
    const valid=id=>Number.isInteger(id)&&id>=0&&id<25;
    function clear(){
        if(task)clearTimeout(task);
        task=0;stamp='';armed=false;hint='';
        if(mark){mark.node.remove();mark=null}
        by('app').classList.remove('pointing');
        text('point-live','');
    }
    function sync(g=game){
        const can=ready(g),wait=watching(g);
        if((stamp&&(!can||stamp!==key(g)))||(!wait&&hint))clear();
        if(mark){
            // A live path may replace a tile element without changing the board.
            const tile=by('grid').querySelector('[data-id="'+mark.id+'"]');
            if(tile&&tile!==mark.node.parentElement)tile.appendChild(mark.node);
        }
        show('room-pointers',peer!==null&&paired());
        show('point-tools',!!wait&&(can||!!hint));
        show('point-button',!!wait&&can);
        by('app').classList.toggle('pointing',armed);
        const explaining=wait&&(armed||!can)&&!!hint;
        text('point-label',armed?'Cancel':'Point to a tile');
        text('point-desc',wait&&can&&!armed?(hint||'Show '+g.currentPlayer.name+' a paw print'):'');
        show('point-hint',explaining);
        text('point-hint',explaining?hint:'');
    }
    function left(){
        if(peer===null&&!armed&&!mark&&!hint)return;
        peer=null;clear();sync();
    }
    function announce(){if(paired())NET.send({type:'pointing',enabled})}
    function hello(){left();announce()}
    function allow(on){enabled=!!on;clear();sync();announce()}
    function expire(ms){
        if(task)clearTimeout(task);
        task=setTimeout(()=>{clear();sync()},ms);
    }
    function cancel(focus=false){
        if(!armed)return;
        clear();sync();
        if(focus)button().focus();
    }
    function toggle(e){
        if(armed)return cancel();
        if(!watching(game)||!ready(game))return;
        clear();stamp=key(game);armed=true;
        hint='Choose a tile for '+game.currentPlayer.name;
        text('point-live',hint+'. Escape cancels.');
        sync();
        if(!e.detail)game.focusTile(game._gridFocus||0,true);
        else if(by('grid').getBoundingClientRect().bottom<44)by('grid').scrollIntoView?.({block:'center'});
    }
    function markTile(g,id,mine){
        clear();stamp=key(g);
        const node=document.createElement('span');
        node.id='tile-point';node.setAttribute('aria-hidden','true');
        mark={id,node};
        const letter=g.tiles[id].char;
        if(mine)hint='Pointed to '+letter;
        const who=mine?'You':g.players[1-g.turnIndex].name;
        text('point-live',who+' pointed to '+letter+', row '+(1+Math.floor(id/5))+', column '+(1+id%5)+'.');
        sync(g);expire(3600);
    }
    function tap(g,id){
        if(!valid(id)||!watching(g)||g!==game)return;
        if(!armed||!ready(g)||stamp!==key(g)){
            clear();
            hint='Only '+g.currentPlayer.name+' can spell this turn.';
            text('point-live',hint);
            sync(g);expire(4200);return;
        }
        const now=Date.now();
        if(now-last<1100){
            hint='Just a moment. Try again.';
            text('point-live',hint);sync(g);expire(2500);return;
        }
        last=now;
        NET.send({type:'point',id,gid:g.id,r:g.round,t:g.turnIndex,rev:NET.rev});
        markTile(g,id,true);
    }
    function receive(m){
        if(!paired())return;
        if(m.type==='pointing'){
            if(typeof m.enabled!=='boolean'||Object.keys(m).length!==2)return;
            peer=m.enabled;
            if(!peer)clear();
            sync();return;
        }
        if(m.type!=='point'||Object.keys(m).length!==6||!valid(m.id)||!ready(game)||!game.myTurn||
           m.gid!==game.id||m.r!==game.round||m.t!==game.turnIndex||m.rev!==NET.rev)return;
        markTile(game,m.id,false);
    }
    document.addEventListener('keydown',e=>{
        if(armed&&e.key==='Escape'){e.preventDefault();cancel(true)}
    });
    document.addEventListener('pointerdown',e=>{
        if(armed&&!e.target.closest('#grid,#point-button'))cancel();
    },true);
    document.addEventListener('focusin',e=>{
        if(armed&&!e.target.closest('#grid,#point-button'))cancel();
    });
    document.addEventListener('visibilitychange',()=>{if(document.hidden)cancel()});
    window.addEventListener('blur',()=>cancel());
    return {sync,clear,left,hello,allow,toggle,tap,receive};
})();
