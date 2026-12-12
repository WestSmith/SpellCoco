// Only this browser can choose to repeat an agreement. Keep the permission
// outside the portable spellcoco.* backup namespace. It holds no credentials.
// A fresh token distinguishes an old tab from a later off → on decision.
const AutoHistory = (() => {
    const key='spellcoco-device.history.v1';
    const role=n=>n==='Keith'||n==='Shawn';
    const regular=p=>p?.kind==='online'&&p.classic===true&&p.secret!==p.other
        &&p.names.every(role)&&p.names[0]!==p.names[1];
    let profile='',blocked=false;
    function saved(){
        if(blocked)return null;
        const pref=lsGet(key,null);
        if(!role(pref?.as)||typeof pref.token!=='string'||!/^[a-f0-9]{32}$/.test(pref.token))return null;
        const p=Records.get(pref.id);
        return regular(p)&&p.names[p.mine]===pref.as?{p,token:pref.token}:null;
    }
    function set(p){
        if(!p){
            try{localStorage.removeItem(key);blocked=localStorage.getItem(key)!==null}
            catch{blocked=true}
            return !blocked;
        }
        const current=Records.get(p.id);
        if(!regular(p)||!regular(current)||p.secret!==current.secret||p.other!==current.other||p.mine!==current.mine)return false;
        const prior=saved();
        if(prior)return prior.p.id===p.id;
        const token=randomCode(32,'0123456789abcdef');
        if(!lsSet(key,{id:p.id,as:p.names[p.mine],token}))return false;
        blocked=false;
        return saved()?.token===token;
    }
    function pick(name){profile=role(name)?name:''}
    function preferred(){
        const p=saved()?.p;
        return p?p.names[p.mine]:'';
    }
    // A typed guest name, an invite's ?me field, a roster suggestion or
    // automatic reseating must never opt this browser into a profile.
    function resume(code,name){
        if(!role(name))return '';
        const entry=gamesReg()[code];
        if(entry&&Object.hasOwn(entry,'profile'))return entry.profile===name?name:'';
        const p=saved()?.p;
        if(!p||name!==p.names[p.mine])return '';
        return Records.knownRoom(code,p.id)?name:'';
    }
    // A version stamp on an unfinished match is not a permission. It
    // cannot identify or enable a pair on a different browser.
    function revision(id){
        const x=saved();
        return x&&x.p.id===id?x.token.slice(-16):'';
    }
    function seated(g){
        if(!NET.async||!NET.connected||![0,1].includes(NET.seat)||NET.seat!==NET.myIndex
            ||!NET.code||!profile||profile!==NET.myName||!role(NET.oppName)||NET.oppName===profile)return false;
        return !g||NET.gameCode===NET.code&&!!cleanGameId(g.id)&&g.players.length===2&&!g.players.some(x=>x.isCoco)
            &&g.players[NET.seat].name===profile&&g.players[1-NET.seat].name===NET.oppName;
    }
    function fits(p,g,manual=false){
        if(!regular(p)||!seated(g)||profile!==p.names[p.mine])return false;
        if(!g)return true;
        const old=Records.binding(g.id);
        return (manual||!Records.stopped(g.id))
            &&(old?old.pair===p.id&&old.a===(p.mine===0?NET.seat:1-NET.seat):manual||!g.over);
    }
    function attempt(g){
        const x=saved();
        if(!x||!fits(x.p,g))return null;
        return {...x,ws:NET.ws,code:NET.code,seat:NET.seat};
    }
    function current(x,g){
        const now=saved();
        return !!now&&x.token===now.token&&now.p.id===x.p.id&&x.p.secret===now.p.secret&&x.p.other===now.p.other
            &&x.ws===NET.ws&&x.code===NET.code&&x.seat===NET.seat&&fits(now.p,g);
    }
    return {key,regular,saved,set,pick,preferred,resume,attempt,current,fits,revision,seated,profile:()=>profile};
})();

// Each connection starts private. The relay issues a fresh key only to two
// capable, seated sockets. Revocation changes it. A remembered pair also
// proves possession of its two original random halves on each new grant.
const Partners = (() => {
    const el=id=>document.getElementById(id);
    const visible=(id,on)=>el(id).classList.toggle('hidden',!on);
    const put=(id,s)=>{if(el(id).textContent!==s)el(id).textContent=s};
    const blank=()=>({key:null,mine:0,peer:0,linked:null,progress:'',words:[],sent:false});
    let session=blank(),want=0,selection='',house=0,ready=false,request=null,answer=null;
    let automatic=null,tried=false,rememberNext=false,note='',verified='',otherOptions=false;
    const online=()=>NET.async||NET.mode!=='local';
    const active=()=>game&&!game._dead?game:null;
    const mutual=(bit,s=session,g=active())=>s===session&&!!(want&s.mine&s.peer&bit)
        &&(bit!==1||!automatic||AutoHistory.current(automatic,g));
    const linked=(g=active())=>mutual(1,session,g)&&session.linked?Records.get(session.linked):null;
    const revision=id=>automatic?.p.id===id?automatic.token.slice(-16):'';
    const send=(op,data)=>NET.send({type:'bond',op,key:session.key,...data});
    const digest=async raw=>{
        const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('spellcoco:pair:v1:'+raw));
        return Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,'0')).join('');
    };
    function revokeWords(){
        for(const w of remoteWords)if(!localCustomWords.includes(w)&&!customWords.includes(w))trie.remove(w,WordEngine.EXTRA);
        const refresh=remoteWords.size>0;remoteWords.clear();session.words=[];
        if(refresh&&active()&&!game.over)quietUI();
    }
    // A player can use their own list. Keep an unplayed private alternative
    // out of the shared state, including in a game against a cached client.
    function safeAlternative(w,played){
        if(!online()||w===played)return true;
        return (!privateBase&&trie.has(w,WordEngine.BASE))||(!privateExtras&&customWords.includes(w))
            ||(mutual(2)&&(remoteWords.has(w)||session.disclosed?.has(w)));
    }
    function cancelRequests(){
        request=null;answer=null;
        if(NET.pendingWordReq){NET.pendingWordReq=null;visible('modal-wordreq',false)}
    }
    function reset(){
        cancelRequests();revokeWords();
        session=blank();want=0;selection='';house=0;
        automatic=null;tried=rememberNext=false;note='';verified='';
        if(ready)refresh();
    }
    function tryAutomatic(){
        if(tried||!session.key||(want&1))return false;
        const attempt=AutoHistory.attempt(active());
        if(!attempt)return false;
        automatic=attempt;tried=true;
        // Only the existing history permission. Never send a fresh pair
        // secret or turn on dictionary sharing on a remembered player's behalf.
        grant(want|1,attempt.p.id);
        return true;
    }
    function proposal(w){return {w,code:NET.code,ws:NET.ws,conn:NET.conn,gid:active()?.id}}
    function current(x,w){
        return !!x&&x.w===w&&x.code===NET.code&&x.ws===NET.ws&&x.conn===NET.conn&&x.gid===active()?.id&&online()&&NET.open();
    }
    function propose(w){
        if(!online()||!NET.open()||!cleanNetWord(w))return;
        request=proposal(w);NET.send({type:'wordreq',w});
    }
    function canAnswer(w){const x=answer;answer=null;return current(x,w)}
    function approval(m){
        const w=cleanNetWord(m.w);
        if(!w||m.w!==w||!online()||!NET.open())return;
        if(m.type==='wordreq'){
            answer=proposal(w);showWordRequest(w);return;
        }
        if(!current(request,w))return;
        request=null;
        if(m.type==='wordok'){
            addCustomWord(w,true);
            if(game){game.showToast('📖 '+oppName()+' approved “'+w+'”');quietUI()}
        }else if(game)game.showToast(oppName()+' declined “'+w+'”');
    }
    async function introduce(s){
        const existing=active()&&Records.pair(game.id);
        if(existing&&existing.id!==selection)return problem(s,'This game already belongs to another pair. Choose its saved history.');
        const saved=selection&&Records.get(selection);
        if((selection&&saved?.kind!=='online')||(automatic&&automatic.p.id!==saved?.id))throw Error('unknown pair');
        if(saved?.classic&&!AutoHistory.fits(saved,active(),true))return problem(s,'Use your original profiles for this record.');
        const secret=saved?saved.secret:randomCode(64,'0123456789abcdef');
        const proof=saved?await digest(s.key+':'+secret):secret;
        if(!mutual(1,s))return;
        if(saved?.classic&&!AutoHistory.fits(saved,active(),true))return problem(s,'Use your original profiles for this record.');
        const classic=saved?.classic?['','Keith','Shawn'].indexOf(NET.myName):house;
        s.local={secret,proof,saved,classic};
        send('hello',{restore:!!saved,proof,classic});
        if(s.remote)await establish(s);
    }
    const problem=(s,message='Choose the same saved pair on both devices, or start a new history together.')=>{
        if(!mutual(1,s))return;
        s.progress=message;s.failed=true;s.queued=[];rememberNext=false;refresh();
    };
    async function establish(s){
        if(!s.local||!s.remote||s.joining||s.linked||s.failed||!mutual(1,s))return;
        s.joining=true;
        const {secret,saved,classic}=s.local,remote=s.remote;
        if(remote.restore!==!!saved||remote.proof===s.local.proof)return problem(s);
        let p=saved;
        if(saved){
            const expected=await digest(s.key+':'+saved.other);
            if(!mutual(1,s))return;
            if(remote.proof!==expected)return problem(s);
            if(automatic&&remote.classic!==3-classic)return problem(s,'For automatic history, both players need the latest game and their usual profiles.');
            if(saved.classic&&!AutoHistory.fits(saved,active(),true))return problem(s,'Use your original profiles for this record.');
        }else{
            const mine=secret<remote.proof?0:1;
            const names=[cleanNameStr(NET.myName),cleanNameStr(NET.oppName)];
            if(mine===1)names.reverse();
            const id=(await digest([secret,remote.proof].sort().join(':'))).slice(0,32);
            if(!mutual(1,s))return;
            const shared=canLinkHome()&&classic&&remote.classic&&classic!==remote.classic
                &&NET.myName===['','Keith','Shawn'][classic]&&NET.oppName===['','Keith','Shawn'][remote.classic];
            p={...Records.newPair('online',names,shared),id,mine,secret,other:remote.proof};
            if(!Records.create(p))return problem(s,Records.warning());
        }
        if(rememberNext){
            rememberNext=false;
            if(AutoHistory.regular(p)&&canLinkHome())remember(p);
            else note='Automatic history needs both regular profiles. This pair has a separate history.';
        }
        if(active()&&[0,1].includes(NET.myIndex)&&!assign(p,p.mine===0?NET.myIndex:1-NET.myIndex)){
            problem(s,Records.warning()||'This game has a different history.');return;
        }
        selection=p.id;verified=p.id;s.linked=p.id;s.progress='';
        syncScores();
        for(const batch of s.queued||[])Records.absorb(p.id,batch);
        s.queued=[];refresh();
    }
    function syncScores(){
        const p=linked();if(!p)return;
        const rows=Records.scores(p);
        for(let i=0;i<rows.length;i+=64)send('results',{rows:rows.slice(i,i+64)});
    }
    function shareWords(){
        const list=[...new Set(localCustomWords)].filter(w=>w===cleanNetWord(w));
        session.disclosed=new Set(list);
        for(let i=0;i<list.length||i===0;i+=128)send('words',{words:list.slice(i,i+128),last:i+128>=list.length});
    }
    function status(m){
        if(!/^[a-f0-9]{24}$/.test(m.key)||![m.mine,m.peer].every(x=>Number.isInteger(x)&&x>=0&&x<4))return;
        // A positive withdrawal is different from closing a browser. An
        // async game stays paired through absences, but either player can
        // explicitly end that agreement while both are still connected.
        const stopped=(session.peer&1)&&!(m.peer&1);
        if(stopped){
            if(active()&&!game.over&&verified)Records.unbind(game.id,verified,revision(verified));
            verified='';
            rememberNext=false;
            if(automatic){
                automatic=null;want&=2;selection='';house=0;
                note='Your friend stopped history for this game.';
            }
        }
        if(m.key!==session.key){
            revokeWords();session={...blank(),key:m.key};
        }
        const s=session;s.mine=m.mine;s.peer=m.peer;
        if(tryAutomatic())return;
        if(s.mine!==want){send('want',{mask:want});refresh();return}
        if(mutual(1)&&!s.sent){
            s.sent=true;s.progress='Checking your pair…';
            introduce(s).catch(()=>problem(s,'History is unavailable. You can still play.'));
        }
        if(mutual(2)&&!s.disclosed)shareWords();
        refresh();
    }
    function receive(m){
        if(!NET.async||!NET.connected||![0,1].includes(NET.seat))return;
        if(m.op==='closed'){reset();return}
        if(m.op==='status'){status(m);return}
        const s=session;
        if(!s.key||m.key!==s.key)return;
        if(m.op==='hello'&&mutual(1)&&!s.remote&&typeof m.restore==='boolean'
                &&typeof m.proof==='string'&&/^[a-f0-9]{64}$/.test(m.proof)&&[0,1,2].includes(m.classic)){
            s.remote={proof:m.proof,restore:m.restore,classic:m.classic};
            establish(s).catch(()=>problem(s));
        }else if(m.op==='results'&&mutual(1)&&Array.isArray(m.rows)&&m.rows.length<=64){
            if(s.linked){Records.absorb(s.linked,m.rows);refresh()}
            else if(!s.failed){s.queued||=[];if(s.queued.length<64)s.queued.push(m.rows)}
        }else if(m.op==='words'&&mutual(2)&&typeof m.last==='boolean'&&Array.isArray(m.words)
                &&m.words.length<=128&&m.words.every(w=>typeof w==='string'&&w===cleanNetWord(w))){
            if(s.received||s.words.length+m.words.length>25000)return;
            s.words.push(...m.words);
            if(m.last){
                s.received=true;mergeRemoteWords(s.words);s.words=[];
                if(active()&&!game.over)quietUI();
                refresh();
            }
        }
    }
    function grant(mask,id='',classic=0){
        if(!session.key||!Number.isInteger(mask)||mask<0||mask>3)return;
        if((mask&1)&&!(want&1)){selection=id;house=classic;tried=true;note=''}
        if((want&2)&&!(mask&2))revokeWords();
        if((want&1)&&!(mask&1)){
            if(active()&&!game.over&&selection&&(verified||automatic||Records.binding(game.id)?.pair===selection))
                Records.unbind(game.id,selection,revision(selection));
            selection='';verified='';house=0;session.linked=null;rememberNext=false;automatic=null;
            session.queued=[];session.failed=true;session.progress='';
        }
        want=mask;send('want',{mask});refresh();
    }
    function names(){
        if(active())return game.players.map(p=>p.name);
        if(online())return [NET.myName||'You',NET.oppName||'Your friend'];
        const a=seatName(1),b=seatName(2);
        return [a,a===b?b.slice(0,12)+' 2':b];
    }
    function approved(){return active()?Records.pair(game.id):(online()?linked():Records.get(Records.choice()?.id)||Records.remembered())}
    function canLinkHome(){
        if(online())return AutoHistory.seated(active());
        return [SEATS[1],SEATS[2]].every(x=>['Keith','Shawn'].includes(x.type))
            &&['Keith','Shawn'].every(x=>names().includes(x));
    }
    function assign(p,a){
        const g=active();
        if(!online())Records.choose(p,names()[a]);
        if(!g)return true;
        if(!Records.bind(g,p,a,revision(p.id)))return false;
        if(g.over&&Records.ready(g.id)){
            const item=Records.includeEnding(g);
            recap(g);
            return item;
        }
        return true;
    }
    function regularPairs(){
        return Records.pairs('online').filter(AutoHistory.regular);
    }
    function remember(p){
        const ok=AutoHistory.set(p);
        if(ok){
            automatic=AutoHistory.attempt(active());
            if(automatic&&session.linked===p.id&&active()&&!game.over&&Records.binding(game.id)?.pair===p.id)
                Records.bind(game,p,p.mine===0?NET.seat:1-NET.seat,revision(p.id));
        }
        note=!ok?'This game is linked, but automatic history couldn’t be saved.':
            automatic?'':'Automatic history is on in this browser.';
        return ok;
    }
    function stopAutomatic(id){
        if(!id)return;
        if(automatic?.p.id===id||((want&1)&&selection===id))grant(want&2);
        else if(active()&&!game.over&&Records.binding(game.id)?.pair===id)Records.unbind(game.id,id);
        tried=true;rememberNext=false;
    }
    function preference(p,on){
        let ok;
        if(on){
            ok=linked()?.id===p.id?remember(p):AutoHistory.set(p);
            if(ok&&!(want&1)){tried=false;tryAutomatic()}
        }else{
            if(AutoHistory.saved()?.p.id!==p.id)return;
            stopAutomatic(p.id);ok=AutoHistory.set(null);
        }
        note=ok?on?'Automatic history is on in this browser.':'Automatic history is off. Earlier games are safe.':
            on?'Couldn’t save automatic history.':'Off in this tab only. Check storage and try again before reloading.';
        if(ready)put('auto-status',Records.warning()||note);
        if(on&&ok&&automatic)note='';
        refresh();
    }
    function setting(){
        const saved=AutoHistory.saved()?.p;
        const list=regularPairs(),p=saved||(list.length===1?list[0]:null);
        visible('settings-history',!!p);
        if(!p)return;
        const box=el('comfort-auto');
        box.checked=!!saved;
        const id=p.id,as=p.names[p.mine],other=p.names[1-p.mine];
        put('auto-help','As '+as+', save online games with '+other+' after both browsers verify this pair. Only match IDs and scores are exchanged.');
        box.onchange=()=>{
            const current=Records.get(id);
            if(!AutoHistory.regular(current)||current.secret!==p.secret||current.other!==p.other){refresh();return}
            preference(current,box.checked);
        };
    }
    function shortcut(){
        if(!online()||!session.key||!canLinkHome()||AutoHistory.saved()||active()?.over)return false;
        if(want&1)return AutoHistory.regular(linked());
        const id=el('pair-select').value;
        const p=Records.get(id);
        if(!id)return regularPairs().length===0;
        return AutoHistory.regular(p)&&p.names[p.mine]===NET.myName;
    }
    function showShortcut(){
        const quick=!otherOptions&&shortcut();
        visible('pair-quick-box',quick);
        visible('pair-other',!(want&1));
        visible('pair-choices',!quick&&!(want&1));
        visible('pair-keep',!quick||!!(want&1));
        if(!quick)return;
        const p=linked()||Records.get(el('pair-select').value);
        const record=p?'Continue record '+p.id.slice(-4):'Keep our record';
        put('pair-quick-help',record+' as '+NET.myName+' in this browser. You each choose once. Only match IDs and scores are exchanged.');
    }
    function always(){
        if(!shortcut())return;
        const p=linked();
        if(p){remember(p);refresh()}
        else{
            rememberNext=true;
            grant(want|1,el('pair-select').value,['','Keith','Shawn'].indexOf(NET.myName));
        }
        el('pair-history').focus();
    }
    function reconcile(){
        if(automatic&&!AutoHistory.current(automatic,active())){
            stopAutomatic(automatic.p.id);
            note='Automatic history stopped in this tab.';
        }
        if(ready){put('auto-status','');refresh()}
    }
    function identity(){
        if(automatic&&!AutoHistory.current(automatic,active()))reconcile();
        if(!tryAutomatic()&&ready)refresh();
    }
    function options(){
        const select=el('pair-select'),list=Records.pairs(online()?'online':'local')
            .filter(p=>!online()||!p.classic||AutoHistory.fits(p,active(),true));
        select.replaceChildren(new Option('Start a new history',''));
        for(const p of list)select.add(new Option(p.id.slice(-4)+' · '+p.names.join(' & ')+' · '+p.rows.length+(p.rows.length===1?' game':' games'),p.id));
        const regular=online()&&canLinkHome()?list.filter(p=>AutoHistory.regular(p)&&p.names[p.mine]===NET.myName):[];
        select.value=(online()&&want&1?selection:approved()?.id||(regular.length===1?regular[0].id:''))||'';
        el('pair-a').checked=el('pair-b').checked=el('pair-reverse').checked=el('pair-remember').checked=el('pair-classic').checked=false;
        el('pair-name-a').textContent=names()[0]+' agrees';
        el('pair-name-b').textContent=names()[1]+' agrees';
        describe();
    }
    function describe(){
        const val=el('pair-select').value,p=Records.get(val),[a,b]=names();
        const houseOK=canLinkHome(),reverse=el('pair-reverse').checked;
        visible('pair-reverse-row',!online()&&!!p&&!p.classic);
        visible('pair-classic-row',houseOK&&!p);
        visible('pair-remember-row',!online()&&houseOK&&(p?.classic||(!p&&el('pair-classic').checked)));
        if(online())showShortcut();
        const first=reverse?b:a,second=reverse?a:b;
        const text=p?p.classic?'These two profiles continue the original record.':
            first+' plays as '+p.names[0]+'. '+second+' plays as '+p.names[1]+'.':
            'Keep scores, favourite words and a replay from each game on this device.';
        put('pair-slots',text);
        el('pair-apply').disabled=!(el('pair-a').checked&&el('pair-b').checked)||!!(p?.classic&&!houseOK);
    }
    function change(){
        const mask=Number(el('pair-history').checked)+Number(el('pair-words').checked)*2;
        if(!(mask&1)&&(want&1))otherOptions=true;
        if(!(mask&1)&&(want&1)&&selection&&!session.failed&&AutoHistory.saved()?.p.id===selection){
            preference(Records.get(selection),false);return;
        }
        grant(mask,el('pair-select').value,canLinkHome()&&el('pair-classic').checked?['','Keith','Shawn'].indexOf(NET.myName):0);
    }
    function apply(){
        if(online()||el('pair-apply').disabled||!el('pair-a').checked||!el('pair-b').checked)return;
        const id=el('pair-select').value;
        let p=Records.get(id);
        if(id&&(!p||p.kind!=='local'||(p.classic&&!canLinkHome())))return;
        const classic=canLinkHome()&&el('pair-classic').checked;
        if(!p){
            p=Records.newPair('local',names(),classic);
            if(!Records.create(p,classic&&el('pair-remember').checked)){put('pair-state',Records.warning());return}
        }else if(p.classic&&el('pair-remember').checked)Records.remember(p.id);
        const a=p.classic?names().indexOf(p.names[0]):Number(el('pair-reverse').checked);
        if(!assign(p,a)){put('pair-state',Records.warning()||'This game already has a pair.');return}
        refresh();
        put('pair-state','History is on for '+p.names.join(' & ')+'.');
        el('pair-close').focus();
    }
    function optOut(){
        const p=approved();
        if(online()&&p&&AutoHistory.saved()?.p.id===p.id){
            preference(p,false);options();refresh();el('pair-close').focus();return;
        }
        const saved=!(active()&&!game.over)||Records.unbind(game.id);
        if(online()){if(want&1)grant(want&2)}
        else{
            Records.choose(null);
            if(p&&Records.book()?.remember===p.id)Records.remember(null);
        }
        options();refresh();
        put('pair-state',!saved?'History is off in this tab only. Storage couldn’t save your change. Try again before reloading.':
            online()?'This device will stop recording. Your partner’s earlier choice still applies on their device.':
            'History is off. Earlier games are still here.');
        el('pair-close').focus();
    }
    function recap(g){
        if(!ready||!g?.over)return;
        const p=Records.pair(g.id),solo=g.players.some(x=>x.isCoco),line=Records.caption(g);
        visible('pair-recap',true);visible('pair-score',!!line);put('pair-score',line);
        visible('pair-after',!solo);
        put('pair-after',p?'Our history':online()?'Pair history & sharing':'Keep a history together');
        const pending=Records.retryable(g.id);
        put('pair-warning',g._staleSave?'Another tab changed this game. This result was not recorded.':pending?'This result hasn’t been saved yet. Keep this page open.':Records.warning(g.id));
        put('pair-retry',pending?'Retry saving result':'Retry saving replays');
        visible('pair-retry',!g._staleSave&&(pending||Records.canRetryReplays(g)));
    }
    function retry(){
        const g=active();
        if(!g?.over||g._staleSave)return;
        if(Records.retryable(g.id))Records.includeEnding(g);
        else if(Records.canRetryReplays(g)){
            const ok=Records.retryReplays(g);
            recap(g);
            if(ok)put('pair-warning','Replays saved in your history.');
            else if(Records.canRetryReplays(g)){
                put('pair-warning','Couldn’t add the replays. '+Records.warning(g.id));
                return;
            }
        }
        if(!Records.retryable(g.id)&&!Records.canRetryReplays(g))el('btn-rematch').focus();
    }
    function refresh(){
        if(!ready)return;
        const g=active(),live=online(),p=approved();
        setting();
        const solo=g?.players.some(x=>x.isCoco);
        visible('pair-game',!!g&&!g.over&&!solo);
        const notify=live&&!!(session.peer&~want);
        const label=notify?'Partner wants to share':p?'Pair history on':live?'Pair history & sharing':'Pair history';
        put('pair-game',label);put('pair-lobby',label);
        if(g?.over)recap(g);
        if(el('modal-partners').classList.contains('hidden'))return;
        const allowed=live&&!!session.key;
        visible('pair-settings',live?allowed:!p);
        visible('pair-local',!live);visible('pair-online',live);
        visible('pair-forget',!!p&&!g?.over&&(!live||!(want&1)));
        put('pair-forget',live?'Stop recording on this device':'Stop keeping this game');
        if(!live){visible('pair-choices',true);visible('pair-quick-box',false)}
        el('pair-select').disabled=!!(live&&g&&p);
        if(live&&g&&p&&!(want&1))el('pair-select').value=p.id;
        put('pair-heading',live?'Pair & share':'Pair history');
        const intro=live?(allowed?'With '+cleanNameStr(NET.oppName)+'. You can play privately.':
            'You can play privately. Sharing needs both players here with the latest game and relay.'):
            (p?'This game belongs to '+p.names.join(' & ')+'.':'This game stays private unless you both agree.');
        put('pair-intro',intro);
        el('pair-history').checked=!!(want&1);
        el('pair-words').checked=!!(want&2);
        if(live){
            showShortcut();
            put('pair-save-help',session.linked&&session.linked===AutoHistory.saved()?.p.id?
                'Turning this off also stops automatic history in this browser. Earlier games stay here.':
                'Exchange this pair’s match IDs and final scores. Boards and word counts stay here.');
        }
        put('pair-word-count',localCustomWords.length+' personal word'+(localCustomWords.length===1?'':'s')+' for this connection. Your friend could keep a copy. You can still approve one word at a time.');
        const status=[];
        if(live&&allowed){
            if(session.progress&&want&1)status.push(session.progress+(session.failed?' Uncheck Keep our history to choose again.':''));
            else if(mutual(1)&&session.linked)status.push(automatic?'Automatic history on.':'History linked.');
            else if(want&1)status.push('Waiting for your friend to agree to history.');
            else if(session.peer&1)status.push('Your friend wants to keep a history.');
            if(mutual(2))status.push('Dictionary sharing on. '+remoteWords.size+' words received.');
            else if(want&2)status.push('Waiting for your friend to agree to words.');
            else if(session.peer&2)status.push('Your friend wants to share words.');
        }
        if(note)status.push(note);
        if(p)status.push((p.classic&&STATS.games?statsRecordLine():Records.line(p))+'.');
        put('pair-state',Records.warning()||status.join(' '));
    }
    function open(){
        if(active()?.over&&approved()){Album.open(approved().id);return}
        otherOptions=false;
        options();visible('modal-partners',true);refresh();
    }
    function close(){visible('modal-partners',false)}
    function mode(m){if(ready){visible('pair-lobby',m!=='solo');refresh()}}
    function start(g,previous){cancelRequests();Records.start(g,previous);identity()}
    function resume(g){if(Records.binding(g.id))Records.start(g);if(ready)refresh()}
    function init(){
        if(!document.querySelector('#modal-partners'))return;
        ready=true;
        el('pair-quick').onclick=always;
        el('pair-other').onclick=()=>{
            otherOptions=true;refresh();
            el(el('pair-select').disabled?'pair-history':'pair-select').focus();
        };
        window.addEventListener('storage',e=>{
            if(!e.key||[AutoHistory.key,'spellcoco.history.v1','spellcoco.bindings.v1'].includes(e.key))reconcile();
        });
        window.addEventListener('pageshow',reconcile);
        for(const id of ['pair-history','pair-words'])el(id).onchange=change;
        for(const id of ['pair-a','pair-b'])el(id).onchange=describe;
        for(const id of ['pair-select','pair-reverse','pair-classic'])el(id).onchange=()=>{
            el('pair-a').checked=el('pair-b').checked=false;
            if(id==='pair-select')el('pair-classic').checked=el('pair-reverse').checked=false;
            describe();
        };
        refresh();
    }
    return {init,mode,open,close,apply,optOut,refresh,recap,retry,start,resume,reset,receive,grant,linked,identity,
        propose,approval,canAnswer,safeAlternative,syncScores,revision};
})();
