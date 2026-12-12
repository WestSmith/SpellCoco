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
    function drawShortcut(){
        el('usual').classList.toggle('hidden',!shortcut);
        el('unpin-setup').classList.toggle('hidden',!shortcut);
        if(!shortcut)return;
        const {cfg,mode}=shortcut;
        const label=s=>s?.type==='Guest'?s.guest:s?.type;
        const title=mode==='solo'?'Coco · '+cfg.solo.mood:mode==='host'?'Host online as '+label(cfg.onlineSide)
            :label(cfg.seats[1])+' & '+label(cfg.seats[2]);
        el('usual-desc').textContent=title+' · '+(cfg.lwPreset==='keith'?'Keith Mode':cfg.lwPreset==='custom'?'Custom':'Original');
    }
    function pin(){
        if(UI_MODE==='join')return;
        const cfg=saveSettings()&&lsGet('spellcoco.settings',null);
        if(cfg&&lsSet(key,{mode:UI_MODE,cfg})){
            shortcut={mode:UI_MODE,cfg};drawShortcut();
            el('pin-note').textContent='Saved on this device. Use “Play our usual game” on Home.';
        }else el('pin-note').textContent='Couldn’t save on this device.';
    }
    function unpin(){
        if(lsSet(key,false)){shortcut=null;drawShortcut();el('pin-note').textContent='Shortcut removed.'}
    }
    function quick(){
        if(!shortcut)return;
        // Retain the current device sound and cloud lookup choices.
        restoreSettings({...shortcut.cfg,sound:soundEnabled,cloudAssist:el('cfg-cloud-assist').checked});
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
        el('pin-setup').classList.toggle('hidden',m==='join');
        el('setup-panel').dataset.mode=m;
        el('setup-panel').classList.toggle('simple',simple);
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
                ONLINE_SIDE.type='Guest';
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
        if(ready&&m==='join')el('join-status').textContent='Enter your name and room code.';
    }
    function invite(code) {
        if(!ready)return;
        prepare('join',false);
        el('join-code').value=code;
        el('join-status').textContent='Opening invitation…';
        el('join-guest-name').focus({preventScroll:true});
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
        el('lobby-heading').focus();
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
