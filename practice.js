// One authored turn on an independent board. Never construct or retire a Game.
const Practice = (() => {
    const letters = 'SOFAY' + 'NPULE' + 'IRRTD' + 'BMOSW' + 'DAZEN';
    const treats = [0,4,5,9,11,15,18,21,23];
    const first = 6;
    const el = id => document.getElementById('practice-' + id);
    // The cue and score share their space with invisible sizing samples.
    // CSS measures them again when text size, typeface or orientation changes.
    const cues = {
        start:'Start on P. Tap each tile or drag between them.',
        right:'Letters must touch. Go right to U.',
        diagonal:'Diagonals count. Go down and right to T.',
        back:'PUT my treat where? Tap T again to go back.',
        treat:'Go down and left to the R with a treat.',
        gold:'The treat turned gold. Use the other R now.',
        other:'Use the other R. See the treat on it?',
        submit:'PURR. Much better. Submit to collect that treat.',
        direct:'Submit for a treat, or tap R to go back.',
        closer:'A little closer. Pick a tile touching yours.',
        undo:'Tap T again to take it back.',
        ready:'That’s my word. Press Submit to play it.'
    };
    const scoreText = (points,treat) => (points ? points + ' points' : '') + (treat ? ' · 1\u00a0treat' : '');

    // PUT, PUR and PURR use plain tiles and the usual letter values. This
    // lesson also works on a cold launch before the dictionary has loaded.
    function turn() {
        const path = [];
        let rewound = false, done = false, nudge = '';
        function guide(word) {
            if (done) return [null,'One treat buys a Shuffle. Pet me for a purr.'];
            switch (word) {
                case '': return [first,cues.start];
                case 'P': return [7,cues.right];
                case 'PU': return rewound ? [11,cues.treat] : [13,cues.diagonal];
                case 'PUT': return [13,cues.back];
                case 'PUR': return path.includes(11) ? [12,cues.gold] : [11,cues.other];
                case 'PURR': return [null,rewound ? cues.submit : cues.direct];
            }
        }
        function view() {
            const word = path.map(i=>letters[i]).join('');
            const [next, cue] = guide(word);
            return { path:[...path], word, next, cue:nudge || cue, done,
                points:word.length>=3 ? calcBasePoints(word) : 0,
                treat:path.includes(11), ready:word==='PURR' && !done };
        }
        function pick(id, dragging=false) {
            if (done || !Number.isInteger(id) || id<0 || id>=25) return;
            const {word,next} = view();
            const i = path.indexOf(id);
            if (i>=0) {
                if (dragging) return; // a deliberate tap on the path backtracks
                if (word==='PUT') rewound=true;
                path.splice(i===path.length-1 ? i : i+1);
                nudge='';
                return 'remove';
            }
            if (path.length && !NEIGHBORS[path.at(-1)].includes(id)) {
                if (!dragging) nudge=cues.closer;
                return;
            }
            // The two Rs are both neighbours of U. Accept either order and
            // allow a confident player to trace PURR in one pass.
            if (id!==next && !(word==='PU' && [11,12,13].includes(id))) {
                if (!dragging) nudge=word==='PUT' ? cues.undo
                    : word==='PURR' ? cues.ready
                    : 'Follow my paw. Try the ' + letters[next] + ' tile.';
                return;
            }
            path.push(id);
            nudge='';
            return 'add';
        }
        function submit() {
            if (!view().ready) return false;
            done=true; nudge='';
            return true;
        }
        return {view, pick, submit};
    }

    let modal, grid, session, buttons, marker, pointer, lastHit;
    function cursor(id, focus=true, preventScroll=false) {
        buttons.forEach((b,i)=>b.tabIndex=i===id ? 0 : -1);
        if (focus) buttons[id].focus({preventScroll});
    }
    function render() {
        const {path,word,next,cue,points,treat,ready,done} = session.view();
        marker.remove();
        buttons.forEach((button,i)=>{
            const step=path.indexOf(i), selected=step>=0;
            button.classList.toggle('selected',selected && step===path.length-1);
            button.classList.toggle('path-tile',selected && step!==path.length-1);
            button.setAttribute('aria-pressed',String(selected));
            if (selected) button.dataset.path=String(step+1); else delete button.dataset.path;
            if (i===next) {
                button.setAttribute('aria-current','step');
                button.appendChild(marker);
            } else button.removeAttribute('aria-current');
            if (done) { button.setAttribute('aria-disabled','true'); button.tabIndex=-1; }
        });
        const summary=scoreText(points,treat);
        el('cue').textContent=cue;
        el('word').textContent=word || 'Your word';
        el('word').classList.toggle('waiting',!word);
        el('score').textContent=summary;
        el('score').classList.toggle('earned',treat);
        el('status').textContent=[word,summary,cue].filter(Boolean).join('. ');
        el('clear').disabled=!path.length;
        el('clear').classList.toggle('hidden',done);
        el('submit').disabled=!ready && !done;
        el('submit').textContent=done ? 'Done' : 'Submit';
        el('skip').textContent=done ? 'Close' : 'Skip';
    }
    function pick(id, dragging=false) {
        if (!session || session.view().done) return;
        const result=session.pick(id,dragging);
        if (result==='add') SFX.tileSelect();
        if (result==='remove') SFX.tileDeselect();
        if (result || !dragging) render();
    }
    function key(e) {
        const tile=e.target.closest('.tile');
        if (!tile || !session || session.view().done) return;
        const id=Number(tile.dataset.id), col=id%5;
        const moves={ArrowLeft:col ? id-1 : id, ArrowRight:col<4 ? id+1 : id,
            ArrowUp:id>=5 ? id-5 : id, ArrowDown:id<20 ? id+5 : id,
            Home:id-col, End:id-col+4};
        if (Object.hasOwn(moves,e.key)) { e.preventDefault(); cursor(moves[e.key]); }
        else if (e.key==='Enter' || e.key===' ') { e.preventDefault(); if(!e.repeat) pick(id); }
        else if (e.key==='Backspace') {
            e.preventDefault();
            const last=session.view().path.at(-1);
            if (last!=null) pick(last);
        }
        // Escape and Tab use the same focus stack as the other dialogs.
    }
    function bindBoard() {
        grid.addEventListener('keydown',key);
        grid.addEventListener('click',e=>{
            if (e.detail!==0 || e.pointerType==='touch' || e.pointerType==='pen' || e.sourceCapabilities?.firesTouchEvents) return;
            const tile=e.target.closest('.tile');
            if (tile) pick(Number(tile.dataset.id)); // assistive activation
        });
        grid.addEventListener('pointerdown',e=>{
            const tile=e.target.closest('.tile');
            if (!tile || !session || session.view().done || e.isPrimary===false || e.button!==0) return;
            e.preventDefault();
            pointer=e.pointerId;
            grid.setPointerCapture?.(pointer);
            lastHit=Number(tile.dataset.id);
            cursor(lastHit,true,true);
            pick(lastHit);
        });
        grid.addEventListener('pointermove',e=>{
            if (pointer==null || pointer!==e.pointerId) return;
            const tile=document.elementFromPoint(e.clientX,e.clientY)?.closest('.tile');
            if (!tile || !grid.contains(tile)) return;
            const id=Number(tile.dataset.id);
            if (lastHit!==id) { lastHit=id; pick(id,true); }
        });
        for (const event of ['pointerup','pointercancel','lostpointercapture']) {
            grid.addEventListener(event,e=>{if (pointer===e.pointerId) pointer=null;});
        }
    }
    function close() {
        modal.classList.add('hidden');
        session=buttons=pointer=null;
        grid.replaceChildren();
    }
    function reset() {
        session=turn(); pointer=null;
        el('pet').setAttribute('aria-label',soundEnabled ? 'Pet Coco to hear a purr' : 'Pet Coco');
        buttons=Array.from(letters,(letter,i)=>{
            const tile=new Tile(i,Math.floor(i/5),i%5,letter);
            tile.hasGem=treats.includes(i);
            if (i===3) tile.multiplier='DL';
            const button=tile.render(false);
            if (i===first) {
                button.setAttribute('data-initial-focus','');
                button.setAttribute('aria-describedby','practice-cue practice-keys');
            }
            return button;
        });
        grid.replaceChildren(...buttons);
        cursor(first,false);render();
    }
    function init() {
        if (modal || !document.querySelector('#modal-practice')) return;
        modal=document.getElementById('modal-practice');
        modal.innerHTML=`<div class="modal-content practice-sheet">
            <div class="practice-head">
                <h2>Practice with Coco</h2>
                <button type="button" id="practice-skip" data-close>Skip</button>
            </div>
            <div class="practice-coach">
                <button type="button" id="practice-pet" aria-label="Pet Coco to hear a purr" title="Pet Coco">${COCO_MARK}</button>
                <div class="practice-lines"><p id="practice-cue"></p></div>
            </div>
            <div id="practice-grid" class="grid" role="group" aria-label="Practice letter board"></div>
            <span class="sr-only" id="practice-keys">Use arrows to move, Enter or Space to pick, Backspace to go back and Escape to leave.</span>
            <div class="practice-result" aria-hidden="true"><span id="practice-word"></span><span id="practice-score"></span></div>
            <div class="practice-score-sample practice-measure" aria-hidden="true" hidden><span>PURR</span><span>${scoreText(calcBasePoints('PURR'),true)}</span></div>
            <div id="practice-status" class="sr-only" role="status" aria-atomic="true"></div>
            <div class="action-buttons">
                <button type="button" class="btn-clear" id="practice-clear">Clear</button>
                <button type="button" class="btn-submit" id="practice-submit">Submit</button>
            </div>
        </div>`;
        for (const text of Object.values(cues)) {
            const sample=document.createElement('p');
            sample.className='practice-measure';
            sample.hidden=true;
            sample.setAttribute('aria-hidden','true');
            sample.textContent=text;
            el('cue').parentElement.append(sample);
        }
        grid=el('grid');
        marker=document.createElement('span');
        marker.className='practice-paw paw';marker.setAttribute('aria-hidden','true');
        el('skip').onclick=close;
        el('clear').onclick=()=>{reset();cursor(first)};
        el('submit').onclick=()=>{
            if (session.view().done) { close(); return; }
            if (session.submit()) { render();SFX.submit();el('submit').focus(); }
        };
        el('pet').onclick=()=>{
            if (soundEnabled) playPurr();
            if (session.view().done) {
                el('cue').textContent='I suppose you can stay. Just one more scratch.';
                el('status').textContent='Coco purrs. ' + el('cue').textContent;
            }
        };
        bindBoard();
    }
    function open() {
        if (!modal) return;
        reset();
        modal.classList.remove('hidden');
    }
    return {init,open,turn};
})();
