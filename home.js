// Home owns navigation. No Game exists until an explicit start or a room welcome.
const Home = (() => {
    const el=id=>document.getElementById(id);
    const key='spellcoco.usual.v1';
    let simple=false, previous=null, ready=false, pending=null, permit=null, shortcut=null;
    const chooser = () => el('modal-start');
    function init() {
        if(!document.querySelector('#welcome')) return;
        ready=true;
        el('pet-home').innerHTML=COCO_LOUNGE;
        // The platform paw emoji can be almost black on the night sky.
        // Use the two familiar ginger prints from the game.
        el('tribute-paws').innerHTML=COCO_PAW.repeat(2);
        el('pet-home').onclick=()=>{
            const cat=el('pet-home');
            if(cat.classList.contains('purring'))return;
            if(soundEnabled){initAudio();playPurr()}
            cat.classList.add('purring');
            setTimeout(()=>cat.classList.remove('purring'),1500);
        };
        const saved=lsGet(key,null),cfg=lsGet('spellcoco.settings',null);
        // A returning household gets its familiar local setup immediately.
        // Remember a copy once, so a visiting player can't change the shortcut.
        if(saved===null&&cfg?.seats&&['Keith','Shawn'].every(n=>[cfg.seats[1]?.type,cfg.seats[2]?.type].includes(n))){
            shortcut={mode:'local',cfg};
            lsSet(key,shortcut);
        }else if(saved?.cfg?.seats?.[1]&&saved.cfg.seats[2]&&saved.cfg.solo&&saved.cfg.onlineSide&&['host','solo','local'].includes(saved.mode))shortcut=saved;
        else if(saved===null)lsSet(key,false);
        chooser().addEventListener('keydown',e=>{
            if(e.key==='Escape'&&!el('lobby').classList.contains('hidden')&&!e.defaultPrevented){e.preventDefault();back()}
        });
        drawShortcut();
        // Pickers update on click, while text/number fields commit on change.
        const panel=el('setup-panel');
        // When the last visible row opens, show some of the settings just
        // revealed. The Start button can cover the end of a short sheet.
        for(const section of panel.querySelectorAll('.settings-acc'))section.addEventListener('toggle',()=>{
            if(!section.open||!section.offsetHeight)return;
            const summary=section.querySelector('summary'),launch=section.closest('.launch-sheet');
            const edge=Math.min(launch.getBoundingClientRect().bottom,panel.querySelector('.start-row').getBoundingClientRect().top);
            const row=summary.getBoundingClientRect();
            if(row.top>launch.getBoundingClientRect().top+24&&edge-row.bottom<120)
                summary.scrollIntoView({block:'start',inline:'nearest'});
        });
        for(const event of ['click','input','change'])panel.addEventListener(event,e=>{
            if(e.target.closest('#home-shortcut'))return;
            if(e.target.closest('input,.side-btn,.choice-btn,.lw-preset-btn,.lw-tier-add-btn,.lw-tier-remove')){
                drawShortcut(UI_MODE,e.type==='input'?e.target:null);
            }
        });
        document.addEventListener('visibilitychange',refreshTurns);
        window.addEventListener('online',refreshTurns);
        const views = document.querySelectorAll('.choice-btn,.side-btn,.lw-preset-btn');
        const mark=b=>b.setAttribute('aria-pressed',String(b.classList.contains('active')));
        const changes=new MutationObserver(rows=>rows.forEach(r=>mark(r.target)));
        views.forEach(b=>{mark(b);changes.observe(b,{attributes:true,attributeFilter:['class']})});
        for(const id of ['host-status','join-status','dict-check-result'])el(id).setAttribute('role','status');
        for(const id of ['join-guest-name','online-guest-name','solo-guest-name','seat1-guest-name','seat2-guest-name']){
            const input=el(id);
            input.addEventListener('focus',()=>{if(simple)input.select()});
        }
    }
    function refreshTurns(){
        if(!ready||Challenge.active()||navigator.onLine===false||document.hidden||game||!el('welcome').getClientRects().length)return;
        const entries=Object.entries(gamesReg()).filter(([c,e])=>e&&/^[A-Z0-9]{4,40}$/.test(c)).slice(0,8);
        for(const [code,old] of entries){
            // The relay may still be behind this device's durable move.
            const pending=()=>lsGet('spellcoco.pending.'+code,null)||lsGet('spellcoco.start.'+code,null);
            if(pending())continue;
            asyncPeek(code,m=>{
                if(game||pending()||!m||![0,1].includes(m.active)||!Array.isArray(m.names))return;
                const list=gamesReg(), row=list[code];
                if(!row||row.t!==old.t||row.me!==old.me)return;
                const seat=row.seat??m.names.indexOf(row.me);
                if(![0,1].includes(seat)||!row.me||m.names[seat]!==row.me)return;
                const turn=m.over?'over':m.active===seat?'me':'them';
                if(row.turn===turn)return;
                row.turn=turn;row.t=Date.now();
                if(lsSet('spellcoco.games',list)&&!el('my-games').contains(document.activeElement))renderMyGames();
            },true);
        }
    }
    // Replacing a button’s text during an input blur can cancel the click that
    // caused it on WebKit. Keep focused and pressed controls intact.
    function put(node,value){if(node.textContent!==value)node.textContent=value}
    const label=s=>s?.type==='Guest'?s.guest:s?.type;
    const presetName=cfg=>cfg.lwPreset==='keith'?'Keith Mode':cfg.lwPreset==='custom'?'Custom':'Original';
    function describe({cfg,mode}){
        const mood=String(cfg.solo?.mood||'cozy')||'cozy';
        const title=mode==='solo'?label({...cfg.solo,type:cfg.solo?.you})+' vs Coco · '+mood[0].toUpperCase()+mood.slice(1)
            :mode==='host'?'Host as '+label(cfg.onlineSide)
            :label(cfg.seats[1])+' & '+label(cfg.seats[2]);
        return title+' · '+presetName(cfg);
    }
    // Compare the rules used by this game, ignoring sound, cloud checks and
    // unused seats. They can change without replacing the shortcut.
    function gameChoices(mode,cfg){
        const player=s=>[s?.type,label(s)];
        const who=mode==='solo'?[player({...cfg.solo,type:cfg.solo?.you}),cfg.solo?.mood]:
            mode==='host'?player(cfg.onlineSide):[player(cfg.seats[1]),player(cfg.seats[2])];
        return JSON.stringify([who,+cfg.startGems,+cfg.boardGems,cfg.cocoEnabled!==false,
            cfg.cocoEnabled!==false&&+cfg.cocoCost,+cfg.hintCost,+cfg.zoomiesCost,
            ['DL','TL','2W','3W'].map(key=>cfg.mults?.[key]!==false),
            cfg.lwPreset,cfg.lwPreset==='custom'&&[!!cfg.lwStack,cfg.customTiers]]);
    }
    function drawShortcut(m=UI_MODE,editing=null){
        const save=el('pin-setup'),remove=el('unpin-setup'),box=el('home-shortcut');
        const cfg=currentSettings();
        // The actual name/tier commits on change. Preview an edit immediately
        // so that the Update button can be reached before the input loses focus.
        if(editing?.closest('.guest-name-row')){
            const guest=sanitizeGuestName(editing.value);
            if(m==='solo')cfg.solo={...cfg.solo,guest};
            else if(m==='host')cfg.onlineSide.guest=guest;
            else if(m==='local'){
                const n=editing.id==='seat1-guest-name'?1:2;
                cfg.seats={...cfg.seats,[n]:{...cfg.seats[n],guest}};
            }
        }else if(editing?.classList.contains('lw-tier-num')){
            const index=[...document.querySelectorAll('.lw-tier-num')].indexOf(editing);
            cfg.customTiers=cfg.customTiers.map((t,i)=>i===index?{...t,bonus:Math.max(1,parseInt(editing.value)||1)}:t);
        }
        const same=shortcut?.mode===m&&gameChoices(m,cfg)===gameChoices(m,shortcut.cfg);
        const saved=shortcut?describe(shortcut):'';
        put(el('preset-label'),presetName(cfg));
        el('usual').classList.toggle('hidden',!shortcut);
        put(el('usual-desc'),saved);
        box.classList.toggle('hidden',m==='join'&&!shortcut);
        box.classList.toggle('pinned',!!shortcut);
        remove.classList.toggle('hidden',!shortcut);
        save.classList.toggle('hidden',same||m==='join');
        put(save,shortcut?'Update':'Save');
        save.setAttribute('aria-label',shortcut?'Update our usual game with these players and rules':'Save as our usual game');
        put(el('shortcut-state'),shortcut?(same?'':'On Home · ')+saved:'Save these players and rules to Home.');
        put(el('pin-note'),same?'On Home':shortcut&&m!=='join'?'This setup is different.':'');
        box.classList.toggle('changed',!!shortcut&&!same&&m!=='join');
    }
    function pin(){
        if(UI_MODE==='join')return;
        const cfg=saveSettings()&&lsGet('spellcoco.settings',null);
        if(cfg&&lsSet(key,{mode:UI_MODE,cfg})){
            const note=shortcut?'Updated on Home':'Saved on Home';
            shortcut={mode:UI_MODE,cfg};drawShortcut();
            el('pin-note').textContent=note;
            el('shortcut-title').focus({preventScroll:true});
            el('home-shortcut').scrollIntoView({block:'nearest',inline:'nearest'});
        }else el('pin-note').textContent='Couldn’t save on this device.';
    }
    function unpin(){
        if(!lsSet(key,false)){el('pin-note').textContent='Couldn’t remove this shortcut.';return}
        shortcut=null;drawShortcut();
        el('pin-note').textContent='Shortcut removed.';
        el(UI_MODE==='join'?'start-comfort':'pin-setup').focus({preventScroll:true});
    }
    function quick(){
        if(!shortcut)return;
        // Retain the current device sound and cloud lookup choices.
        // The custom tier editor mutates its own array. Never lend it the saved one.
        restoreSettings({...JSON.parse(JSON.stringify(shortcut.cfg)),sound:soundEnabled,cloudAssist:el('cfg-cloud-assist').checked});
        renderOnlineSide();renderSeatPickers();
        if(shortcut.mode==='host'){mode('host',true);return}
        setMode(shortcut.mode);
        startGame();
    }
    function panel(id,heading) {
        if(!ready)return;
        if(!el('welcome').classList.contains('hidden'))previous=document.activeElement;
        el('welcome').classList.add('hidden');el('lobby').classList.remove('hidden');
        for(const view of ['friend-routes','setup-panel'])el(view).classList.toggle('hidden',view!==id);
        el('lobby-heading').textContent=heading;
        chooser().setAttribute('aria-labelledby','lobby-heading');
        chooser().querySelector('.modal-content').scrollTop=0;
        el('lobby-heading').focus({preventScroll:true});
    }
    function changed(m){
        if(!ready)return;
        el('pin-note').textContent='';
        drawShortcut(m);
        el('setup-panel').dataset.mode=m;
        el('setup-panel').classList.toggle('simple',simple);
        el('setup-panel').classList.toggle('known-profile',simple&&!!AutoHistory.preferred());
    }
    function friends(){panel('friend-routes','Play a friend')}
    const titles={solo:'Play Coco',local:'Pass & play',host:'Invite a friend',join:'Join a room'};
    function prepare(m,full) {
        simple=!full;
        if(simple){
            if(m==='solo'){
                SOLO.you='Guest';
                if(SOLO.guest==="Coco's Guest")SOLO.guest='You';
            }else if(m==='local'){
                for(const i of [1,2]){
                    SEATS[i].type='Guest';
                    if(SEATS[i].guest==="Coco's Guest")SEATS[i].guest='Player '+i;
                }
            }else{
                ONLINE_SIDE.type=AutoHistory.preferred()||'Guest';
                if(!ONLINE_SIDE.guest||ONLINE_SIDE.guest==="Coco's Guest")ONLINE_SIDE.guest=m==='host'?'Player 1':'';
            }
            renderSeatPickers();renderOnlineSide();
        }
        panel('setup-panel',full?'Game setup':titles[m]);
        changed(m);
    }
    function mode(m,full=false){
        if(ready)prepare(m,full);
        setMode(m);
        if(ready&&m==='join')el('join-status').textContent=ONLINE_SIDE.type==='Guest'?'Enter your name and room code.':'Enter the room code.';
    }
    function invite(code) {
        if(!ready)return;
        prepare('join',false);
        el('join-code').value=code;
        el('join-status').textContent='Opening invitation…';
        el(ONLINE_SIDE.type==='Guest'?'join-guest-name':'join-code').focus({preventScroll:true});
    }
    function guestReady(){
        const input=el('join-guest-name');
        if(ONLINE_SIDE.type!=='Guest')return true;
        if(!input.value.trim()){
            el('join-status').textContent='What should your friend call you?';
            input.focus();return false;
        }
        ONLINE_SIDE.guest=sanitizeGuestName(input.value);
        ONLINE_TAPPED=true;
        return true;
    }
    function expand(){
        simple=false;changed(UI_MODE);el('lobby-heading').textContent='Game setup';
        chooser().querySelector('.modal-content').scrollTop=0;
        el('lobby-heading').focus({preventScroll:true});
    }
    function back(){
        setMode('local');simple=false;
        if(location.search)history.replaceState(null,'',location.pathname);
        el('welcome').classList.remove('hidden');el('lobby').classList.add('hidden');
        chooser().setAttribute('aria-labelledby','welcome-title');
        renderMyGames();checkSavedGame();
        (previous?.isConnected&&el('welcome').contains(previous)?previous:el('welcome-title')).focus();
    }
    function cancel(){el('modal-replace').classList.add('hidden');pending=null}
    function rawSave(){
        try{return localStorage.getItem('spellcoco.save')}catch{return null}
    }
    function ask(kind){
        const isDiscard=kind==='discard';
        pending={kind,raw:rawSave()};
        el('replace-heading').textContent=isDiscard?'Discard this game?':'Start a new game?';
        const readable=!!lsGet('spellcoco.save',null)?.state?.players;
        el('replace-text').textContent=!readable?'A saved game couldn’t be read. Replacing it will erase that copy.':(isDiscard?'You’ll lose this unfinished game.':'Your unfinished game on this device will be replaced.')+' Online rooms and past results stay safe.';
        el('replace-ok').textContent=isDiscard?'Discard':'Replace game';
        el('modal-replace').classList.remove('hidden');
    }
    function protectSave(kind='replace'){
        if(!ready)return false;
        const current=rawSave();
        if(current===null)return false;
        if(current===permit){permit=null;return false}
        ask(kind);return true;
    }
    function confirm(){
        const action=pending;cancel();
        if(!action)return;
        if(rawSave()!==action.raw){checkSavedGame();return}
        if(action.kind==='discard'){discardSavedGame();return}
        permit=action.raw;
        try{if(action.kind==='rematch')startRematch();else launchGame()}finally{permit=null}
    }
    function leave(){location.assign(location.pathname)}
    return {init,refreshTurns,quick,pin,unpin,friends,mode,invite,guestReady,back,expand,changed,rawSave,protectSave,confirmDiscard:()=>ask('discard'),cancel,confirm,leave,simple:()=>simple};
})();
