// A normal click, including assistive activation, is always a short pet.
// The long pet exists only when a prepared, seamless recording is present.
function enableLongPets(){
    const sample=document.getElementById('pet-sample');
    if(sample&&sample.dataset.loop!=='true')return;
    let press=null;
    function end(cancelled=false){
        const h=press;
        if(!h)return;
        clearTimeout(h.delay);
        press=null;h.live=false;
        if(h.started){
            h.end();
            if(petVoice?.hold===h)stopRecordedPurr(true);
        }else if(!cancelled&&h.key)h.el.click();
    }
    const cancel=()=>end(true);
    for(const id of ['pet-home','coco-lounge']){
        const el=document.getElementById(id);
        el.title='Pet Coco. Hold him or hold Space for a longer purr.';
        el.setAttribute('aria-description',el.title);
        let swallow=false;
        function start(key,pointer){
            if(press||el.classList.contains('purring'))return;
            swallow=false;
            if(soundEnabled){initAudio();preparePurr()}
            const h=press={key,pointer,el,live:true,end(){
                el.classList.remove('purring','long-pet');
                if(press===h)press=null;
            }};
            h.delay=setTimeout(()=>{
                if(!h.live||!el.getClientRects().length||document.hidden)return cancel();
                h.started=true;swallow=true;
                el.classList.add('purring','long-pet');
                if(soundEnabled&&soundVolume)playPurr(h);
            },380);
        }
        el.addEventListener('pointerdown',e=>{
            if(!e.isPrimary||e.button!==0)return;
            start(false,e.pointerId);
            if(press?.el===el)el.setPointerCapture?.(e.pointerId);
        });
        el.addEventListener('contextmenu',e=>{if(press?.el===el)e.preventDefault()});
        el.addEventListener('click',e=>{
            if(swallow&&e.detail){e.preventDefault();e.stopImmediatePropagation()}
            swallow=false;
        },true);
        el.addEventListener('keydown',e=>{
            if(e.key!==' ')return;
            e.preventDefault();e.stopImmediatePropagation();
            if(!e.repeat)start(true);
        },true);
        // WebKit can blur a keyboard-focused button on pointerdown. The
        // captured pointer still owns that pet until release or cancellation.
        el.addEventListener('blur',()=>{if(press?.el===el&&press.key)cancel()});
        el.addEventListener('lostpointercapture',e=>{if(e.pointerId===press?.pointer)cancel()});
    }
    document.addEventListener('keyup',e=>{if(e.key===' '&&press?.key){e.preventDefault();end()}},true);
    document.addEventListener('keydown',e=>{if(e.key==='Escape'){cancel();stopRecordedPurr(true)}},true);
    document.addEventListener('pointerup',e=>{if(e.pointerId===press?.pointer)end()},true);
    document.addEventListener('pointercancel',cancel,true);
    window.addEventListener('blur',cancel);
    const leave=()=>{cancel();stopRecordedPurr()};
    window.addEventListener('pagehide',leave);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)leave()});
}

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
            setTimeout(()=>cat.classList.remove('purring'),typeof petTime==='function'?petTime():1500);
        };
        const saved=lsGet(key,null),cfg=lsGet('spellcoco.settings',null);
        // A returning household gets its familiar local setup immediately.
        // Remember a copy once, so a visiting player can't change the shortcut.
        if(saved===null&&cfg?.seats&&['Keith','Shawn'].every(n=>[cfg.seats[1]?.type,cfg.seats[2]?.type].includes(n))){
            shortcut={mode:'local',cfg};
            lsSet(key,shortcut);
        }else if(saved?.cfg?.seats?.[1]&&saved.cfg.seats[2]&&saved.cfg.solo&&saved.cfg.onlineSide&&['host','solo','local'].includes(saved.mode))shortcut=saved;
        else if(saved===null)lsSet(key,false);
        // Only translate a saved solo shortcut in memory. A cached, older
        // document can still load this script while its assets refresh.
        if(shortcut?.mode==='solo'&&typeof savedSoloMood==='function'){
            shortcut.cfg.solo={...shortcut.cfg.solo,mood:savedSoloMood(shortcut.cfg.solo)};
        }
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
            },{status:true});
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
        if(el('mood-playful'))put(el('customize'),m==='solo'?'Game setup':'All players & settings');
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
        if(ready&&m==='join')el('join-code').focus();
    }
    function invite(code) {
        if(!ready)return;
        prepare('join',false);
        setMode('join');
        el('join-code').value=code;
        el('join-status').textContent='Opening invitation…';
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

// The room owns the names. A read-only lookup never claims a seat. In a
// full room the player explicitly chooses one of the two existing names.
const RoomJoin=(()=>{
    const el=id=>document.getElementById(id);
    const panel=()=>el('online-join-panel');
    const field=()=>el('join-code');
    const say=text=>{if(el('join-status').textContent!==text)el('join-status').textContent=text};
    let revision=0, checked='', owner='', checking=false, requested=false;
    let cancelPeek=null, retryTimer=null, retryDelay=3000, lastView='';
    function stopPeek(){
        ++revision;
        cancelPeek?.();cancelPeek=null;
        clearTimeout(retryTimer);retryTimer=null;
        checking=false;
    }

    function codeOf(value){
        let raw=value.trim();
        if(!/^[a-z0-9]+$/i.test(raw)){
            // Extract only the code. Never navigate to a pasted URL, pass on
            // extra query fields, or accept an identity from the clipboard.
            try{
                const link=new URL(raw), path=s=>s.replace(/\/(?:index\.html)?$/,'');
                if(!/^https?:$/.test(link.protocol)||link.protocol!==location.protocol||
                    link.hostname!==location.hostname||path(link.pathname)!==path(location.pathname)||
                    link.username||link.password||link.searchParams.getAll('game').length!==1)return '';
                raw=link.searchParams.get('game');
            }catch{return ''}
        }
        return /^[a-z0-9]{4,40}$/i.test(raw)?raw.toUpperCase():'';
    }
    function updateLabel(){
        const label=panel().dataset.step==='code'?'Find room':
            ONLINE_SIDE.type==='Guest'?'Join':'Join as '+ONLINE_SIDE.type;
        if(el('join-go').textContent!==label)el('join-go').textContent=label;
    }
    function step(next){
        if(next!=='return')lastView='';
        panel().dataset.step=next;
        field().readOnly=next==='waiting'||next==='joined';
        updateLabel();
        if(Home.simple())el('lobby-heading').textContent=next==='return'?'Rejoin game':'Join a room';
    }
    function reset(editing=false){
        stopPeek();
        checked=owner='';requested=false;retryDelay=3000;
        if(UI_MODE!=='join')return;
        if(!editing)field().value='';
        panel().classList.remove('has-regular','retry');
        for(const name of ['Keith','Shawn'])el('join-'+name).classList.remove('hidden');
        for(const i of [0,1]){
            const button=el('join-as-'+i);
            button.onclick=null;button.disabled=false;
        }
        el('join-change').onclick=null;
        say('');step(Home.simple()?'code':'name');
    }
    function edit(){
        if(field().readOnly)return;
        reset(true);
        // A reload must not reopen the previous invitation after an edit.
        if(location.search)history.replaceState(null,'',location.pathname);
    }
    function readingCode(){
        const code=codeOf(field().value);
        if(code)field().value=code;
        else{
            say('Enter a room code or paste the full SpellCoco invite link.');
            field().focus();
        }
        return code;
    }
    function join(code){
        if(!Home.guestReady())return;
        if(onlineMyName()===owner){inspect(code);return}
        stopPeek();
        step('waiting');say('Joining as '+onlineMyName()+'…');
        asyncEnter(code);
    }
    function resume(code,name,profile){
        stopPeek();
        // A roster name is enough to resume play, never to import a pair
        // or its private history. Use only this browser’s existing choice.
        ONLINE_SIDE.type=profile||'Guest';
        if(!profile)ONLINE_SIDE.guest=name;
        ONLINE_SIDE.picked=true;
        renderOnlineSide();
        step('waiting');say('Rejoining as '+name+'…');
        asyncEnter(code,profile);
    }
    function choose(code,names,connected,busy=''){
        const view=JSON.stringify([names,connected,busy]);
        if(view===lastView)return;
        const first=panel().dataset.step!=='return';
        const focused=document.activeElement;
        lastView=view;
        const single=names.length===1;
        const occupied=connected?.filter(Boolean).length||0;
        step('return');
        panel().classList.toggle('retry',!!busy);
        say(busy?busy+' is still connected. Close your old game tab after your move saves. Already closed it? Try again in a minute.':
            single?(occupied?names[0]+' is connected.':names[0]+' opened this room. Are you returning or joining as a new player?'):
            occupied===2?'Both players are connected.':
            occupied===1?names[connected.indexOf(false)]+' can rejoin.':'Choose your name.');
        el('join-switch').textContent=connected&&!occupied?'':occupied===2?
            'Close your old tab after your move saves. Your name will become available here.':
            'Still connected elsewhere? Close that tab after your move saves.';
        names.forEach((name,i)=>{
            const b=el('join-as-'+i);
            b.disabled=connected?.[i]===true;
            b.className=busy?(busy===name?'primary':'hidden'):occupied===1&&!b.disabled?'primary':'plain';
            if(b.disabled){
                b.onclick=null;
                b.textContent=name+' ';
                const note=document.createElement('span');
                note.textContent='Already connected';
                b.appendChild(note);
                return;
            }
            b.textContent=(busy===name?'Try again as ':'Rejoin as ')+name;
            b.onclick=()=>{
                if(b.disabled||lastView!==view||UI_MODE!=='join'||panel().dataset.step!=='return'||codeOf(field().value)!==code)return;
                ONLINE_TAPPED=true;
                resume(code,name,AutoHistory.resume(code,name));
            };
        });
        if(single){
            const other=el('join-as-1');
            other.disabled=false;
            other.className=occupied?'primary':'plain';other.textContent='Join as a new player';
            other.onclick=()=>{
                stopPeek();
                ONLINE_SIDE.type='Guest';ONLINE_SIDE.guest='';ONLINE_TAPPED=false;
                renderOnlineSide();
                panel().classList.remove('retry');
                showPlayer(code,names[0],false);
            };
        }
        const change=el('join-change');
        change.textContent=busy&&!single?'Choose another player':'Use a different code';
        change.onclick=()=>{
            if(busy&&!single){choose(code,names,null);el('join-status').focus();return}
            field().value='';edit();field().focus();
        };
        // A live update must never move focus to a different player.
        if(first||(focused?.disabled&&el('join-return').contains(focused)))el('join-status').focus();
    }
    function showPlayer(code,host,submit){
        checked=code;owner=host;
        step('name');
        const other=host==='Shawn'?'Keith':host==='Keith'?'Shawn':'';
        if(other){
            panel().classList.add('has-regular');
            el('join-'+host).classList.add('hidden');
        }
        say(host+' is in the room.');
        if(submit){join(code);return}
        if(document.activeElement===field()||document.activeElement===el('join-go')||
            document.activeElement===el('lobby-heading')||document.activeElement===document.body||
            document.activeElement===el('join-as-1'))
            el(ONLINE_SIDE.type!=='Guest'?'join-go':other?'join-'+other:'join-guest-name').focus();
    }
    function inspect(code,invite=false,denied=''){
        stopPeek();
        const version=revision;
        checking=true;requested=!invite&&!Home.simple();
        if(panel().dataset.step!=='return'){
            // An invitation might be for a full game. Don't flash the
            // first-time player controls while the roster is in flight.
            if(invite)step('waiting');
            say('Checking room…');
        }
        cancelPeek=asyncPeek(code,roster=>{
            if(revision!==version||UI_MODE!=='join'||codeOf(field().value)!==code)return;
            checking=false;
            const names=Array.isArray(roster?.names)?roster.names.filter(Boolean).slice(0,2).map(cleanNameStr):[];
            const returning=panel().dataset.step==='return';
            if(!roster&&returning){
                pause('Connection lost. Checking again…');
                if(!document.hidden)retryTimer=setTimeout(refresh,retryDelay);
                retryDelay=Math.min(30000,retryDelay*2);
                return;
            }
            if(!names.length){
                if(returning)reset(true);
                else if(invite)step('name');
                say(roster?'No room found. Check the code or ask for a new link.':'Couldn’t reach this room. Check your connection and try again.');
                if(returning||!invite)field().focus();
                return;
            }
            // A saved default could be the name of the sole host. Never
            // claim that seat on the basis of a preference for another game.
            if(returning||names.length===2||onlineMyName()===names[0]){
                retryDelay=3000;
                const live=roster.connected;
                const supported=Array.isArray(live)&&live.length===names.length&&live.every(b=>typeof b==='boolean');
                choose(code,names,supported?live:null,!supported&&names.includes(denied)?denied:'');
                if(document.hidden){pause('Checking players…');return}
                return supported;
            }
            showPlayer(code,names[0],requested);
        },{watch:true,timeout:6000});
    }
    function choosing(){return UI_MODE==='join'&&panel().dataset.step==='return'}
    function pause(message){
        if(!choosing())return;
        stopPeek();lastView='';
        const focused=el('join-return').contains(document.activeElement);
        for(const i of [0,1])el('join-as-'+i).disabled=true;
        say(message);
        if(focused)el('join-status').focus();
    }
    function refresh(){
        if(!choosing()||document.hidden||checking)return;
        const code=codeOf(field().value);
        if(code)inspect(code);
    }
    document.addEventListener('visibilitychange',()=>document.hidden?pause('Checking players…'):refresh());
    window.addEventListener('pagehide',()=>pause('Checking players…'));
    window.addEventListener('pageshow',e=>{if(e.persisted)refresh()});
    window.addEventListener('offline',()=>pause('Offline. Waiting for a connection…'));
    window.addEventListener('online',refresh);
    function submit(){
        if(UI_MODE!=='join'||field().readOnly)return;
        if(panel().dataset.step==='return'){el('join-status').focus();return}
        const code=readingCode();
        if(!code)return;
        if(checking){if(panel().dataset.step==='name')requested=true;return}
        if(checked===code)join(code);
        else inspect(code);
    }
    function refused(m){
        const code=NET.code, name=NET.myName;
        // A denied lobby socket must not silently claim a seat on focus
        // when the player returns from closing the old browser.
        NET.cleanup();NET.mode='join';unlockIdentity();
        field().value=code;
        const names=Array.isArray(m.names)?m.names.filter(Boolean).slice(0,2):[];
        // Another player may have arrived after the last lookup. Refresh
        // both names before offering a choice. Older relays still support retry.
        if(names.length){reset(true);inspect(code,true,m.busy?name:'');return}
        reset(true);
        say('Couldn’t confirm the players. Check the room code and try again.');
        el('join-status').focus();
    }
    function joined(){if(UI_MODE==='join')step('joined')}
    function failed(){
        if(UI_MODE!=='join'||game)return;
        NET.cleanup();NET.mode='join';unlockIdentity();reset(true);
    }
    return {reset,edit,inspect,submit,resume,refused,joined,failed,updateLabel};
})();
