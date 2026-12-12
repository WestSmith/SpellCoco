// Each connection starts private. The relay issues a fresh key only to two
// capable, seated sockets. Revocation changes it. A remembered pair also
// proves possession of its two original random halves on each new grant.
const Partners = (() => {
    const el=id=>document.getElementById(id);
    const visible=(id,on)=>el(id).classList.toggle('hidden',!on);
    const put=(id,s)=>{if(el(id).textContent!==s)el(id).textContent=s};
    const blank=()=>({key:null,mine:0,peer:0,linked:null,progress:'',words:[],sent:false});
    let session=blank(),want=0,selection='',house=0,ready=false,request=null,answer=null;
    const online=()=>NET.async||NET.mode!=='local';
    const mutual=(bit,s=session)=>s===session&&!!(want&s.mine&s.peer&bit);
    const linked=()=>mutual(1)&&session.linked?Records.get(session.linked):null;
    const active=()=>game&&!game._dead?game:null;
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
        if(ready)refresh();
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
        if(selection&&saved?.kind!=='online')throw Error('unknown pair');
        const secret=saved?saved.secret:randomCode(64,'0123456789abcdef');
        const proof=saved?await digest(s.key+':'+secret):secret;
        if(!mutual(1,s))return;
        s.local={secret,proof,saved,classic:house};
        send('hello',{restore:!!saved,proof,classic:house});
        if(s.remote)await establish(s);
    }
    const problem=(s,message='Choose the same saved pair on both devices, or start a new history together.')=>{
        if(!mutual(1,s))return;
        s.progress=message;s.failed=true;s.queued=[];refresh();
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
            if(saved.classic&&(saved.names[saved.mine]!==NET.myName||saved.names[1-saved.mine]!==NET.oppName))return problem(s,'Use your original profiles for this record.');
        }else{
            const mine=secret<remote.proof?0:1;
            const names=[cleanNameStr(NET.myName),cleanNameStr(NET.oppName)];
            if(mine===1)names.reverse();
            const id=(await digest([secret,remote.proof].sort().join(':'))).slice(0,32);
            if(!mutual(1,s))return;
            const shared=classic&&remote.classic&&classic!==remote.classic
                &&NET.myName===['','Keith','Shawn'][classic]&&NET.oppName===['','Keith','Shawn'][remote.classic];
            p={...Records.newPair('online',names,shared),id,mine,secret,other:remote.proof};
            if(!Records.create(p))return problem(s,Records.warning());
        }
        if(active()&&[0,1].includes(NET.myIndex)&&!assign(p,p.mine===0?NET.myIndex:1-NET.myIndex)){
            problem(s,Records.warning()||'This game has a different history.');return;
        }
        selection=p.id;s.linked=p.id;s.progress='';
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
        if((session.peer&1)&&!(m.peer&1)&&active()&&!game.over&&session.linked
                &&Records.binding(game.id)?.pair===session.linked)Records.unbind(game.id);
        if(m.key!==session.key){
            revokeWords();session={...blank(),key:m.key};
        }
        const s=session;s.mine=m.mine;s.peer=m.peer;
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
        if((mask&1)&&!(want&1)){selection=id;house=classic}
        if((want&2)&&!(mask&2))revokeWords();
        if((want&1)&&!(mask&1)){
            selection='';house=0;session.linked=null;
            if(active()&&!game.over&&Records.binding(game.id))Records.unbind(game.id);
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
        if(online())return ['Keith','Shawn'].includes(ONLINE_SIDE.type)&&ONLINE_SIDE.type===NET.myName
            &&['Keith','Shawn'].includes(NET.oppName)&&NET.oppName!==NET.myName;
        return [SEATS[1],SEATS[2]].every(x=>['Keith','Shawn'].includes(x.type))
            &&['Keith','Shawn'].every(x=>names().includes(x));
    }
    function assign(p,a){
        const g=active();
        if(!online())Records.choose(p,names()[a]);
        if(!g)return true;
        if(!Records.bind(g,p,a))return false;
        if(g.over&&Records.ready(g.id)){
            const item=Records.includeEnding(g);
            recap(g);
            return item;
        }
        return true;
    }
    function options(){
        const select=el('pair-select'),list=Records.pairs(online()?'online':'local');
        select.replaceChildren(new Option('Start a new history',''));
        for(const p of list)select.add(new Option(p.id.slice(-4)+' · '+p.names.join(' & ')+' · '+p.rows.length+(p.rows.length===1?' game':' games'),p.id));
        select.value=(online()&&want&1?selection:approved()?.id)||'';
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
        const first=reverse?b:a,second=reverse?a:b;
        const text=p?p.classic?'These two profiles continue the original record.':
            first+' plays as '+p.names[0]+'. '+second+' plays as '+p.names[1]+'.':
            'Keep scores, favourite words and a replay from each game on this device.';
        put('pair-slots',text);
        el('pair-apply').disabled=!(el('pair-a').checked&&el('pair-b').checked)||!!(p?.classic&&!houseOK);
    }
    function change(){
        const mask=Number(el('pair-history').checked)+Number(el('pair-words').checked)*2;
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
        visible('pair-choices',!live||!(want&1));
        el('pair-select').disabled=!!(live&&g&&p);
        if(live&&g&&p&&!(want&1))el('pair-select').value=p.id;
        put('pair-heading',live?'Pair & share':'Pair history');
        const intro=live?(allowed?'With '+cleanNameStr(NET.oppName)+'. You can play with both options off.':
            'You can play privately. Sharing needs both players here with the latest game and relay.'):
            (p?'This game belongs to '+p.names.join(' & ')+'.':'This game stays private unless you both agree.');
        put('pair-intro',intro);
        el('pair-history').checked=!!(want&1);
        el('pair-words').checked=!!(want&2);
        put('pair-word-count',localCustomWords.length+' personal word'+(localCustomWords.length===1?'':'s')+' for this connection. Your friend could keep a copy. You can still approve one word at a time.');
        const status=[];
        if(live&&allowed){
            if(session.progress&&want&1)status.push(session.progress);
            else if(mutual(1)&&session.linked)status.push('History linked.');
            else if(want&1)status.push('Waiting for your friend to agree to history.');
            else if(session.peer&1)status.push('Your friend wants to keep a history.');
            if(mutual(2))status.push('Dictionary sharing on. '+remoteWords.size+' words received.');
            else if(want&2)status.push('Waiting for your friend to agree to words.');
            else if(session.peer&2)status.push('Your friend wants to share words.');
        }
        if(p)status.push(Records.line(p)+'.');
        put('pair-state',Records.warning()||status.join(' '));
    }
    function open(){
        if(active()?.over&&approved()){Album.open(approved().id);return}
        options();visible('modal-partners',true);refresh();
    }
    function close(){visible('modal-partners',false)}
    function mode(m){if(ready){visible('pair-lobby',m!=='solo');refresh()}}
    function start(g,previous){cancelRequests();Records.start(g,previous);if(ready)refresh()}
    function resume(g){if(Records.binding(g.id))Records.start(g);if(ready)refresh()}
    function init(){
        if(!document.querySelector('#modal-partners'))return;
        ready=true;
        for(const id of ['pair-history','pair-words'])el(id).onchange=change;
        for(const id of ['pair-a','pair-b'])el(id).onchange=describe;
        for(const id of ['pair-select','pair-reverse','pair-classic'])el(id).onchange=()=>{
            el('pair-a').checked=el('pair-b').checked=false;
            if(id==='pair-select')el('pair-classic').checked=el('pair-reverse').checked=false;
            describe();
        };
        refresh();
    }
    return {init,mode,open,close,apply,optOut,refresh,recap,retry,start,resume,reset,receive,grant,linked,
        propose,approval,canAnswer,safeAlternative,syncScores};
})();
