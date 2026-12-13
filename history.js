// Private pair albums. Nothing in these stores is part of Game.serialize(),
// the public roster or an invite. Persist the association before the result,
// so a late ACK, a reload or an offline turn still refers to the right pair.
const Records = (() => {
    const shelf='spellcoco.history.v1', bindings='spellcoco.bindings.v1';
    const seat=n=>n===0||n===1;
    const token=id=>typeof id==='string'&&/^[a-f0-9]{32}$/.test(id);
    const validScore=n=>Number.isSafeInteger(n)&&n>=0&&n<=999999;
    const scope=()=>NET.async?NET.code:NET.mode==='local'?'local':'legacy';
    const empty=()=>({v:1,pairs:[],baseline:null,remember:null});
    const accepted=new Map(),pending=new Set(),withdrawn=new Set();
    const address=id=>scope()+'/'+id;
    function defer(id){
        if(id)pending.add(address(id));
        if(game?.id===id&&game.over)Partners.recap(game);
        return false;
    }
    function confirm(id){pending.delete(address(id))}
    const retryable=id=>pending.has(address(id))&&accepted.get(id)?.scope===scope();
    let active=null, warning='';
    const warn=()=>{warning='History couldn’t be saved. Check free space and make a backup.';return false};
    // A long-running pair can own thousands of boards. Share only validated,
    // read-only snapshots. Check the exact storage value on each access so a
    // withdrawal or restored backup in a different tab is effective at once.
    // Writers always get a separate copy, even on a failed quota write.
    const snapshots=new Map();
    function read(name,initial,check,shared){
        try{
            const raw=localStorage.getItem(name),prior=snapshots.get(name);
            if(shared&&prior&&prior.raw===raw)return prior.value;
            const input=raw===null?initial:JSON.parse(raw);
            const value=check(input)?input:null;
            if(shared)snapshots.set(name,{raw,value});
            return value;
        }catch{return null}
    }
    function validPair(p){
        return token(p?.id)&&['local','online','solo'].includes(p.kind)
            &&Array.isArray(p.names)&&p.names.length===2&&p.names.every(n=>n===cleanNameStr(n))
            &&Array.isArray(p.rows)&&p.rows.every(r=>r&&cleanGameId(r.id)&&validScore(r.a)&&validScore(r.b))
            &&(p.kind!=='online'||(seat(p.mine)&&[p.secret,p.other].every(t=>typeof t==='string'&&/^[a-f0-9]{64}$/.test(t))));
    }
    function book(shared=false){
        return read(shelf,empty(),b=>b?.v===1&&Array.isArray(b.pairs)&&b.pairs.every(validPair),shared);
    }
    function links(shared=false){
        return read(bindings,{v:1,matches:[]},l=>l?.v===1&&Array.isArray(l.matches)
            &&(l.stopped===undefined||Array.isArray(l.stopped)&&l.stopped.every(k=>typeof k==='string'))
            &&l.matches.every(r=>cleanGameId(r?.id)&&seat(r.a)&&token(r.pair)
                &&(r.auto===undefined||typeof r.auto==='string'&&/^[a-f0-9]{16}$/.test(r.auto))
                &&Array.isArray(r.names)&&r.names.length===2&&typeof r.scope==='string'),shared);
    }
    function save(b){
        if(!b||!lsSet(shelf,b))return warn();
        warning='';return true;
    }
    const pairs=kind=>(book(true)?.pairs||[]).filter(p=>!kind||p.kind===kind);
    const get=id=>pairs().find(p=>p.id===id);
    const localKey=()=>randomCode(32,'0123456789abcdef');
    const newPair=(kind,names,classic=false)=>({id:localKey(),kind,names:names.map(cleanNameStr),classic:!!classic,rows:[]});
    function create(p,remember=false){
        const b=book();
        if(!b||!validPair(p)||b.pairs.some(d=>d.id===p.id))return warn();
        if(p.classic&&!b.baseline){
            const s=lsGet('spellcoco.stats',null)||STATS;
            b.baseline={games:cleanInt(s.games,1e9),wins:[cleanInt(s.wins?.Keith,1e9),cleanInt(s.wins?.Shawn,1e9)],draws:cleanInt(s.draws,1e9)};
        }
        if(remember&&p.classic&&p.kind==='local')b.remember=p.id;
        b.pairs.push(p);return save(b);
    }
    function remember(id){
        const b=book();if(!b)return warn();
        if(id&&!b.pairs.some(p=>p.id===id&&p.kind==='local'&&p.classic))return false;
        b.remember=id;return save(b);
    }
    function remembered(){
        const id=book(true)?.remember;
        if(id&&UI_MODE==='local'&&[1,2].every(i=>['Keith','Shawn'].includes(SEATS[i].type))&&SEATS[1].type!==SEATS[2].type){
            const p=get(id);if(p?.kind==='local'&&p.classic)return p;
        }
        return null;
    }
    function binding(id){
        if(!cleanGameId(id)||withdrawn.has(address(id)))return null;
        // Another tab may have withdrawn consent. Always re-read the
        // association before recording a result, even before a storage
        // event can run. Finished album entries outlive the preference.
        const row=links(true)?.matches.find(x=>x.id===id&&x.scope===scope());
        if(row?.auto&&row.auto!==AutoHistory.revision(row.pair)&&!get(row.pair)?.rows.some(r=>r.id===id&&r.local))return null;
        return row||null;
    }
    function pair(id){const x=binding(id);return x&&get(x.pair)}
    function regular(id){return !!pair(id)?.classic}
    // Explicitly stopping a game survives a reload. Only a new manual
    // agreement can put that particular game back in a pair's album.
    function stopped(id){
        const l=links(true);
        return !l||withdrawn.has(address(id))||!!l.stopped?.includes(address(id));
    }
    function knownRoom(code,id){
        return !!links(true)?.matches.some(x=>x.scope===code&&x.pair===id);
    }
    function bind(g,p,a,auto=''){
        if(!cleanGameId(g?.id)||!seat(a)||!p||!get(p.id))return false;
        const l=links();if(!l)return warn();
        const old=binding(g.id);
        if(old){
            if(old.pair!==p.id||old.a!==a)return false;
            if(!auto||old.auto===auto)return true;
        }
        const item={id:g.id,scope:scope(),pair:p.id,a,names:g.players.map(u=>cleanNameStr(u.name))};
        if(auto){
            if(auto!==AutoHistory.revision(p.id)||stopped(g.id))return false;
            item.auto=auto;
        }
        // Only the local device knows which seat is A in this particular match.
        l.matches=l.matches.filter(x=>x.id!==g.id||x.scope!==scope());
        l.matches.push(item);
        if(l.stopped)l.stopped=l.stopped.filter(k=>k!==address(g.id));
        if(!lsSet(bindings,l))return warn();
        withdrawn.delete(address(g.id));return true;
    }
    function unbind(id,expected='',auto=''){
        const l=links(),prior=l?.matches.find(x=>x.id===id&&x.scope===scope());
        // A stale tab cannot end a replacement agreement in this room.
        if(prior&&expected&&(prior.pair!==expected||auto&&prior.auto&&prior.auto!==auto))return true;
        // If localStorage is full, suppress this match in memory too.
        withdrawn.add(address(id));
        const item=accepted.get(id);
        if(item?.scope===scope()){item.notice='';item.replay=false}
        if(!l)return warn();
        if(NET.async&&(prior||expected)){
            l.stopped||=[];
            if(!l.stopped.includes(address(id)))l.stopped.push(address(id));
        }
        l.matches=l.matches.filter(x=>x.id!==id||x.scope!==scope());
        if(!lsSet(bindings,l))return warn();
        warning='';return true;
    }
    function leave(){active=null;accepted.clear()}
    function choose(p,nameA){active=p?{id:p.id,nameA}:null}
    function start(g,previous){
        if(!g||!cleanGameId(g.id))return;
        const old=binding(g.id);
        if(old){
            if(!NET.async&&NET.mode==='local')choose(get(old.pair),old.names[old.a]);
            return;
        }
        if(g.over)return;
        if(NET.async){
            const p=Partners.linked(g);
            if(p&&seat(NET.myIndex))bind(g,p,p.mine===0?NET.myIndex:1-NET.myIndex,Partners.revision(p.id));
            return;
        }
        if(NET.mode!=='local')return;
        const ai=g.players.findIndex(p=>p.isCoco);
        if(ai!==-1){
            let p=pairs('solo')[0];
            if(!p){p=newPair('solo',['You','Coco']);if(!create(p))return}
            bind(g,p,1-ai);return;
        }
        if(previous){
            const prior=binding(previous.id);
            if(!prior){active=null;return}
            choose(get(prior.pair),prior.names[prior.a]);
        }
        const p=active?get(active.id):remembered();
        if(p?.kind!=='local'||(p.classic&&!p.names.every(n=>g.players.some(x=>x.name===n))))return;
        // Consent is carried by a private pair choice. Names here only map
        // already approved slots back after the local random opener shuffle.
        const a=g.players.findIndex(x=>x.name===(active?.nameA||p.names[0]));
        if(seat(a))bind(g,p,a);
    }
    function rowFor(id,p=pair(id)){return p?.rows.find(r=>r.id===id)}
    function rowData(id,ranked,link){
        const order=[link.a,1-link.a].map(i=>ranked.find(p=>p.id===i&&p.name===link.names[i])||ranked.find(p=>p.name===link.names[i]));
        if(!order.every(x=>x&&validScore(x.score))||order[0]===order[1])return null;
        const row={id,a:order[0].score,b:order[1].score,words:order.map(p=>(p.wordsPlayed||[])
            .filter(w=>w.word===cleanWordStr(w.word)&&validScore(w.score)).map(w=>[w.word,w.score]))};
        if(game?.id===id&&game.over){
            const g={over:true,players:game.players,startIndex:game.startIndex,turns:game.turns,lastTurn:game.lastTurn};
            const highlight=Picks.choose(g)||Picks.all(g).sort((a,b)=>b.reply.score-a.reply.score)[0];
            if(highlight){
                row.pick=highlight;
                row.owner=highlight.reply.by===link.a?0:1;
                // The highlight already holds the shared length bonus table.
                // Store each other board just once, with its compact tile path.
                for(const one of Picks.all(g)){
                    const path=one.reply,side=path.by===link.a?0:1;
                    const word=row.words[side].find(w=>w[0]===path.word&&w[1]===path.score&&w.length===2);
                    if(word&&(path.word!==highlight.reply.word||side!==row.owner))
                        word.push(path.board,path.ids.map(i=>String.fromCharCode(65+i)).join(''),path.round);
                }
            }
        }
        return row;
    }
    // Stats and album writes can succeed after a replay was shortened.
    // Keep that notice on this match's in-memory receipt, never on the next game.
    function partial(id){
        const r=accepted.get(id);
        return r?.notice&&r.scope===scope()&&binding(id)?.pair===r.pair?r:null;
    }
    const warningFor=id=>partial(id)?.notice||warning;
    const canRetryReplays=g=>g===game&&!!g?.over&&!g._dead&&!g._staleSave&&
        !retryable(g.id)&&!!partial(g.id)?.replay;
    function retryReplays(g){
        if(!canRetryReplays(g))return false;
        const id=g.id,r=partial(id),link=binding(id),b=book();
        const p=b?.pairs.find(x=>x.id===link?.pair);
        const old=p&&rowFor(id,p);
        if(!r||!old?.local||r.pair!==p.id)return false;
        const full=rowData(id,r.ranked,link);
        // Another tab may have withdrawn consent, replaced the album or
        // already restored this play. Only fill a matching, compact entry.
        // Do not call recordStatsOnce or write any other storage key.
        if(!full?.pick||old.a!==full.a||old.b!==full.b)return false;
        const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
        if(old.pick&&(old.owner!==full.owner||!same(old.pick,full.pick)))return false;
        if(!same(old.words,full.words)||!old.pick){
            const compact=full.words.map(list=>list.map(w=>w.slice(0,2)));
            if(old.words&&!same(old.words,compact))return false;
            Object.assign(old,full);
            if(!lsSet(shelf,b))return false;
        }
        r.notice='';r.replay=false;warning='';
        return true;
    }
    function addResult(id,receipt){
        const {ranked}=receipt;
        const link=binding(id);
        if(!link)return true; // Guests deliberately leave no album.
        const b=book(),p=b?.pairs.find(x=>x.id===link.pair);
        if(!p)return warn();
        const old=rowFor(id,p);
        const r=rowData(id,ranked,link);
        if(!r)return true;
        r.local=true;
        receipt.pair=link.pair;receipt.replay=!!r.pick;
        const scoreOnly='Space is low. Only the score was saved.'+
            (r.pick?' Watch replays here before leaving.':'');
        const featured='Space is low. Only the featured play was saved for replay. Watch the others before leaving.';
        if(old?.local){
            if(old.a!==r.a||old.b!==r.b)return true;
            // A compact accepted receipt may precede the complete recap.
            // Enrich it only. Never replace the result, existing board or ID.
            const count=w=>Array.isArray(w)?w.reduce((n,a)=>n+(Array.isArray(a)?a.length:0),0):0;
            // An earlier reduced save may already have the full word list.
            const hasPaths=row=>Array.isArray(row.words)&&row.words.some(side=>
                Array.isArray(side)&&side.some(w=>Array.isArray(w)&&w.length>2));
            const compact=()=>old.pick&&!hasPaths(old)&&hasPaths(r);
            const earlier=!old.words?scoreOnly:compact()?featured:'';
            let changed=false;
            if(!old.pick&&r.pick){old.pick=r.pick;old.owner=r.owner;changed=true}
            if(count(r.words)>count(old.words)){old.words=r.words;changed=true}
            if(!changed)receipt.notice=earlier;
            else if(save(b))receipt.notice=compact()?featured:'';
            else{
                warning=''; // The old score is still safely in the album.
                receipt.notice=earlier||'The score was saved, but there wasn’t room for more replay detail.';
            }
            return true;
        }
        // An accepted local ending outranks a previously imported scorecard.
        const target=old?Object.assign(old,r):r;
        if(!old)p.rows.push(target);
        if(save(b))return true;
        // Never delete an earlier entry to make room for a new one.
        target.words=target.words.map(list=>list.map(w=>w.slice(0,2)));
        if(save(b)){receipt.notice=featured;return true}
        delete target.pick;delete target.owner;delete target.words;
        if(save(b)){receipt.notice=scoreOnly;return true}
        return false;
    }
    function acknowledge(id,ranked){
        if(!cleanGameId(id)||ranked.length!==2)return true;
        const receipt={scope:scope(),ranked};
        accepted.set(id,receipt);
        if(accepted.size>12)accepted.delete(accepted.keys().next().value);
        return addResult(id,receipt);
    }
    function includeEnding(g){
        const item=accepted.get(g?.id);
        if(!item||item.scope!==scope())return false;
        return recordStatsOnce(item.ranked,g.id);
    }
    function counted(id){
        const row=rowFor(id);
        return !!row?.counted;
    }
    function mark(id){
        if(!binding(id))return true;
        const b=book(),q=b?.pairs.find(p=>p.id===binding(id)?.pair),row=rowFor(id,q);
        if(!row||row.counted)return true;
        row.counted=true;return save(b);
    }
    const validRow=r=>Array.isArray(r)&&r.length===3&&!!cleanGameId(r[0])&&validScore(r[1])&&validScore(r[2]);
    function absorb(pairId,items){
        if(!Array.isArray(items)||!items.length||items.length>64||!items.every(validRow))return false;
        const b=book(),p=b?.pairs.find(x=>x.id===pairId&&x.kind==='online');
        if(!p)return false;
        const ids=new Set(p.rows.map(r=>r.id));
        let changed=false;
        for(const [id,a,c] of items){
            if(ids.has(id)||(game?.id===id&&!game.over))continue;
            p.rows.push({id,a,b:c});ids.add(id);changed=true;
        }
        return !changed||save(b);
    }
    function scores(p){return p.rows.map(r=>[r.id,r.a,r.b])}
    function totals(p){
        const t={games:p.rows.length,a:0,b:0,draws:0};
        for(const r of p.rows)t[r.a===r.b?'draws':r.a>r.b?'a':'b']++;
        return t;
    }
    const wordCounts=new WeakMap();
    function frequency(p,n){
        if(!wordCounts.has(p))wordCounts.set(p,[]);
        const pair=wordCounts.get(p);
        if(pair[n]&&pair[n].rows===p.rows.length)return pair[n].counts;
        const counts=new Map();
        for(const r of p.rows)for(const entry of Array.isArray(r.words?.[n])?r.words[n]:[]){
            if(!Array.isArray(entry)||!cleanWordStr(entry[0])||entry[0].length<4)continue;
            counts.set(entry[0],(counts.get(entry[0])||0)+1);
        }
        pair[n]={counts,rows:p.rows.length};
        return counts;
    }
    function favourites(p,n){
        return [...frequency(p,n)].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));
    }
    function revisit(p,n,word){
        if(!seat(n)||word!==cleanWordStr(word))return null;
        for(const r of p.rows){
            const highlight=Picks.clean(r.pick);
            if(!highlight||!seat(r.owner))continue;
            if(n===r.owner&&highlight.reply.word===word)return highlight;
            if(!Array.isArray(r.words?.[n]))continue;
            const entry=r.words[n].find(e=>Array.isArray(e)&&e[0]===word&&typeof e[3]==='string'&&/^[A-Y]{2,25}$/.test(e[3]));
            if(!entry)continue;
            const [,points,board,letters,round]=entry,ids=Array.from(letters,t=>t.charCodeAt(0)-65);
            const result=Picks.score(board,ids,highlight.bonus);
            if(result?.word!==word||result.score!==points)continue;
            const by=n===r.owner?highlight.reply.by:1-highlight.reply.by;
            const who=n===r.owner?highlight.reply.name:highlight.first?.name||p.names[n];
            const data=Picks.clean({v:1,bonus:highlight.bonus,first:null,supplied:[],
                reply:{...result,board,ids,by,name:who,round}});
            if(data)return data;
        }
        return null;
    }
    function count(g,p,word){
        const id=g?.id,duo=pair(id),link=binding(id);
        const recent=(p?.wordsPlayed||[]).filter(w=>w.word===word).length;
        if(!duo)return recent;
        if(duo.classic)return STATS.wc?.[p.name]?.[word]||recent;
        const before=frequency(duo,p.id===link.a?0:1).get(word);
        return (before||0)+recent;
    }
    function line(p){
        const t=totals(p);
        return p.names[0]+' '+t.a+' – '+t.b+' '+p.names[1]+(t.draws?' · '+t.draws+' draw'+(t.draws===1?'':'s'):'');
    }
    function caption(g){
        if(!g)return '';
        const p=pair(g.id);
        if(p?.classic)return statsRecordLine();
        if(!NET.async&&g.players?.some(x=>x.isCoco)){
            const s=STATS.coco;if(!s)return 'You & Coco';
            const cats=s.wins.Coco||0;
            return 'Solo wins · You '+(s.games-s.draws-cats)+' – '+cats+' Coco'+(s.draws?' · '+s.draws+' tied':'');
        }
        return p?'Pair wins · '+line(p):'';
    }
    return {book,pairs,get,create,newPair,remember,remembered,start,bind,unbind,pair,regular,binding,stopped,knownRoom,
        choose,leave,acknowledge,counted,mark,includeEnding,absorb,scores,totals,line,caption,count,favourites,revisit,defer,confirm,retryable,
        warning:warningFor,canRetryReplays,retryReplays,choice:()=>active,ready:id=>accepted.get(id)?.scope===scope()};
})();

// The album is a view of completed scorecards. Sync sends neither the
// word collections nor these replay objects.
const Album = (() => {
    const el=id=>document.getElementById(id);
    function node(tag,cls,text){
        const n=document.createElement(tag);n.className=cls;
        if(text!=null)n.textContent=text;
        return n;
    }
    function button(cls,text,fn){
        const b=node('button',cls,text);
        b.type='button';b.onclick=fn;return b;
    }
    const games=n=>n+' game'+(n===1?'':'s');
    // Keep a pair's wins and the all-time wins visually comparable while
    // identifying which games contribute to each. Draws count once.
    function standings(label,names,a,b,draws){
        const head=node('h3','album-standings');
        head.append(node('span','eyebrow',label),
            node('span','album-name',names[0]),node('strong','album-count',a+' – '+b),
            node('span','album-name',names[1]));
        if(draws)head.append(node('span','album-draws',draws+(draws===1?' draw':' draws')));
        return head;
    }
    function replayKey(cls,text,story){
        const key=button(cls+' album-replay',text,()=>Stories.open(story));
        key.setAttribute('aria-label','Revisit '+text);
        return key;
    }
    function legacy(container,base){
        if(!STATS.games&&!STATS.coco?.games)return;
        const card=node('section','old-total');
        if(STATS.games){
            card.append(standings('All-time wins on this device',['Keith','Shawn'],STATS.wins.Keith||0,STATS.wins.Shawn||0,STATS.draws));
            if(base&&base.games>0)card.append(node('p','book-info','Includes '+games(base.games)+' from before pairing. Those totals have no individual replays.'));
            else if(!base)card.append(node('p','book-info',games(STATS.games)+' recorded before pairing. These totals stay here.'));
            const best=STATS.bestWord;
            if(best&&cleanWordStr(best.word)){
                const record=node('p','album-record');
                record.append(node('span','','Best word'),node('strong','',best.word),node('b','',best.score+' pts'));
                card.append(record);
            }
            for(const name of ['Keith','Shawn']){
                const favourites=Object.entries(STATS.wc?.[name]||{}).filter(([w,n])=>w===cleanWordStr(w)&&Number.isSafeInteger(n)&&n>1).sort((a,b)=>b[1]-a[1]);
                if(favourites.length)card.append(node('p','book-info',name+' often plays '+favourites.slice(0,3).map(([w,n])=>w+' × '+n).join(' · ')));
            }
        }
        if(STATS.coco?.games){
            const {wins,draws=0,games:count}=STATS.coco,cat=wins.Coco||0;
            card.append(standings('Solo wins on this device',['You','Coco'],count-cat-draws,cat,draws));
        }
        container.append(card);
    }
    function draw(id){
        const slot=el('album-content'),b=Records.book();
        slot.replaceChildren();
        if(!b){slot.append(node('p','book-info','These records can’t be read in this version. Your original data is still on this device.'));return}
        if(!id)legacy(slot,b.baseline);
        if(!b.pairs.length){
            const empty=node('section','album-empty');
            const cat=node('div','album-cat');cat.setAttribute('aria-hidden','true');cat.innerHTML=COCO_LOUNGE;
            empty.append(cat,node('h3','','Your first page is waiting.'),node('p','book-info','In a game with a friend, open Pair history. When you both agree, you can keep close finishes and revisit favourite plays here.'));
            slot.append(empty);
        }else{
            const select=node('select','');select.id='album-select';
            for(const p of b.pairs.filter(d=>!id||d.id===id)){
                const label=p.kind==='solo'?'Solo':p.kind==='local'?'Pass & play':'Online';
                select.add(new Option(p.id.slice(-4)+' · '+p.names.join(' & ')+' · '+label,p.id));
            }
            const label=node('label','book-label','Choose a history');label.htmlFor='album-select';
            const panel=node('div','album-matches');
            if(b.pairs.some(p=>p.id===id))select.value=id;
            select.onchange=()=>page(panel,Records.get(select.value));
            if(!id)slot.append(label,select);slot.append(panel);
            page(panel,Records.get(select.value));
        }
        // A recap opens this pair only. Household totals belong on Home.
    }
    function page(box,p){
        box.replaceChildren();if(!p)return;
        const scores=Records.totals(p);
        const card=node('section','album-scores');
        card.append(standings('Wins · '+games(scores.games)+' together',p.names,scores.a,scores.b,scores.draws));
        if(p.classic)card.append(node('p','book-info','Included in the all-time record on this device.'));
        box.append(card);
        if(!p.rows.length){box.append(node('p','book-info','This page will fill in after the first game.'));return}
        const picks=p.rows.map((r,i)=>({...r,i:i+1,pick:Picks.clean(r.pick)}));
        const best=picks.filter(r=>r.pick).sort((x,y)=>
            Number(!!y.pick.first)-Number(!!x.pick.first)||y.pick.reply.score-x.pick.reply.score)[0];
        if(best){
            const {first,reply}=best.pick;
            const top=button('album-pick','',()=>Stories.open(best.pick));
            const icon=node('span','watch-symbol'),description=node('span','album-story');
            icon.setAttribute('aria-hidden','true');
            description.append(node('span','eyebrow','A play to remember'),node('strong','',(first?first.word+' → ':'')+reply.word),
                node('span','',reply.name+' · '+reply.score+' pts · '+reply.gems+' treat'+(reply.gems===1?'':'s')));
            top.append(description,icon);
            box.append(top);
        }
        const favs=node('section','album-words');
        favs.append(node('h3','','Favourite words'));
        for(const i of [0,1]){
            const list=Records.favourites(p,i).slice(0,4);
            if(!list.length)continue;
            const line=node('div','album-favs'),terms=node('div','album-terms');
            line.append(node('strong','',p.names[i]),terms);
            for(const [word,n] of list){
                const example=Records.revisit(p,i,word);
                const text=word+(n>1?' × '+n:'');
                if(example){
                    const b=replayKey('word-tag',text,example);
                    b.setAttribute('aria-label','Revisit '+word+' · played '+n+(n===1?' time':' times'));
                    terms.append(b);
                }else terms.append(node('span','word-tag',text));
            }
            favs.append(line);
        }
        if(favs.children.length>1)box.append(favs);
        const closest=[...picks].sort((x,y)=>Math.abs(x.a-x.b)-Math.abs(y.a-y.b))[0];
        box.append(node('h3','',closest.a===closest.b?'A perfect tie':'Closest finish'));
        const gap=Math.abs(closest.a-closest.b);
        const message=gap===0?'No points between you':(closest.a>closest.b?p.names[0]:p.names[1])+' by '+gap+' point'+(gap===1?'':'s');
        box.append(node('p','close-score',closest.a+' – '+closest.b+' · '+message));
        if(closest.pick&&closest!==best){
            box.append(replayKey('word-tag',closest.pick.reply.word,closest.pick));
        }
        const past=node('details','album-games');
        past.append(node('summary','',picks.length===1?'Game score':'All '+games(picks.length)));
        // A shared score need not have a board on this device. Load older
        // rows on request and never invent a date for an imported game.
        const list=node('div',''),more=button('word-tag','Show more games',()=>append(true));
        past.append(list,more);
        let offset=0;
        picks.reverse();
        function append(focus){
            let first=null;
            for(const r of picks.slice(offset,offset+25)){
                const row=node('div','album-row');
                const result=node('span','game-result');
                result.append(node('b','',r.a),' – ',node('b','',r.b));
                row.append(result);
                if(r.pick){
                    const play=replayKey('view-play',r.pick.reply.word,r.pick);
                    play.setAttribute('aria-label','Revisit '+r.pick.reply.word+' · '+p.names[0]+' '+r.a+' to '+p.names[1]+' '+r.b);
                    row.append(play);
                }else row.append(node('span','book-info','Score only'));
                list.append(row);first||=row;offset++;
            }
            more.hidden=offset>=picks.length;
            if(focus&&first){first.tabIndex=-1;first.focus()}
        }
        append(false);box.append(past);
    }
    function open(id){
        if(game&&!game.over)return;
        el('modal-album').querySelector('.book-info').textContent=id?'Saved in this browser · '+(Records.get(id)?.kind==='online'?'Online':'Pass & play'):'Saved in this browser.';
        el('modal-album').querySelector('.book-footer').classList.toggle('hidden',!!id);
        draw(id);el('modal-album').classList.remove('hidden');
    }
    function close(){el('modal-album').classList.add('hidden')}
    return {open,close};
})();
