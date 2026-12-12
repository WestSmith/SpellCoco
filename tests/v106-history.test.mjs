import test from 'node:test';
import assert from 'node:assert/strict';
import {client,state,plain,room} from './helpers.mjs';

// No approvedHousehold fixture here. Exercise the actual opt-in, including
// both client state machines, the live worker and its socket attachments.
const initial=()=>{
    const s=state();s.id='PAIR1234';s.players[0].score=93;s.players[1].score=85;return s;
};
const local=()=>{
    const c=client();c.load(initial());
    c.ctx.console={warn(){}};
    c.run('const duo=Records.newPair("local",["Keith","Shawn"],true);Records.create(duo);Records.bind(game,duo,0)');
    return c;
};
const finish=c=>c.run('game.over=true;recordStatsOnce([...game.players].sort((a,b)=>b.score-a.score),game.id)');
const detail=c=>plain(c.run('({pair:Records.binding(game.id)?.pair,linked:Partners.linked()?.id,rows:Records.pairs().map(p=>p.rows.length),games:STATS.games})'));
async function online(){
    const s=initial(), h=room(s),cs=[client(),client()],wire=[];
    for(const [i,c] of cs.entries()){
        c.ctx.i=i;
        c.load(s,'Object.assign(NET,{mode:"host",async:true,seat:i,myIndex:i,connected:true,code:"ROOMTEST",gameCode:"ROOMTEST",myName:inputState.players[i].name,oppName:inputState.players[1-i].name})');
        c.run('ONLINE_SIDE.type=NET.myName; AutoHistory.pick(NET.myName)');
        c.sent.length=0;
    }
    async function pump(){
        for(let round=0;round<12;round++){
            for(const [i,c] of cs.entries()){
                for(const msg of c.sent.splice(0))if(msg.type==='bond'){
                    wire.push({i,...msg});
                    await h.r.onMessage(h.sockets[i],JSON.stringify(msg));
                }
                for(const msg of h.sockets[i].messages.splice(0))if(msg.type==='bond'){
                    c.ctx.packet=msg;c.run('asyncOnData(packet)');
                }
            }
            await new Promise(resolve=>setTimeout(resolve,1));
        }
    }
    async function hello(){
        for(const [i,socket] of h.sockets.entries())await h.r.onHello(socket,{name:s.players[i].name,dev:i?'b':'a',bond:1});
        await pump();
    }
    async function agree(classic=true,restore=false,mask=1){
        for(const [i,c] of cs.entries()){
            c.ctx.args=[mask,restore?c.run('Records.pairs()[0].id'):'',classic?i+1:0];
            c.run('Partners.grant(...args)');
        }
        await pump();
    }
    await hello();return {cs,hello,pump,agree,wire};
}

// Start with one explicitly linked pair, and open an unrelated unbound board.
// No identity or score is put on the wire by the test itself.
async function regular(count=2){
    const t=await online();
    await t.agree(true,false,3);
    for(const [i,c] of t.cs.entries()){
        c.run('addCustomWord("PERSONAL");game.over=true');finish(c);
        if(i<count)assert(c.run('AutoHistory.set(Partners.linked())'));
        c.run('Partners.reset(); game.over=false; game.id="NEWBOARD"; NET.code=NET.gameCode="NEWROOM"');
    }
    t.wire.length=0;return t;
}
test('two remembered browsers recheck fresh proofs and exchange only the pair scorecard',async()=>{
    const {cs,hello,wire}=await regular();
    await hello();
    const id=detail(cs[0]).pair;
    assert(id&&detail(cs[1]).pair===id);
    assert(wire.filter(x=>x.op==='want').every(x=>x.mask===1));
    assert.equal(wire.filter(x=>x.op==='hello'&&x.restore).length,2);
    const first=wire.filter(x=>x.op==='hello').map(x=>x.proof);
    assert.equal(wire.filter(x=>x.op==='results').length,2);
    for(const x of wire.filter(x=>x.op==='results')){
        assert.equal(x.rows.length,1);assert.equal(x.rows[0].length,3);assert.equal(x.rows[0][0],'PAIR1234');
    }
    assert(!JSON.stringify(wire).includes('PERSONAL'));
    for(const c of cs)for(const k of ['id','secret','other'])assert(!JSON.stringify(wire).includes(c.run('Records.pairs()[0].'+k)));
    wire.length=0;await hello();
    assert.equal(wire.filter(x=>x.op==='hello'&&!first.includes(x.proof)).length,2);
    for(const c of cs){
        assert.equal(detail(c).pair,id);
        assert(c.run('Records.binding(game.id).auto'));
        c.run('Partners.reset()');finish(c);finish(c);
        assert.deepEqual(detail(c),{pair:id,rows:[2],games:2});
    }
});
test('a one-off agreement is not a standing permission, and one saved preference needs the other player',async()=>{
    for(const n of [0,1]){
        const {cs,hello,wire,pump}=await regular(n);await hello();
        // The second hello can replace the initial grant. Each fresh
        // challenge can receive at most one offer from the saved seat.
        assert.equal(new Set(wire.map(m=>m.i)).size,n);
        assert.equal(new Set(wire.map(m=>m.key)).size,wire.length);
        assert(wire.every(m=>m.i===0&&m.op==='want'&&m.mask===1));
        assert(!detail(cs[0]).pair&&!detail(cs[1]).pair);
        if(n){
            cs[1].run('Partners.grant(1,Records.pairs()[0].id)');await pump();
            for(const c of cs)assert(detail(c).pair);
            assert.equal(cs[1].run('AutoHistory.saved()'),null);
        }
    }
});
test('a same-name Guest cannot restore the household, even using an old saved selection',async()=>{
    const {cs,hello,pump,wire}=await regular();
    cs[0].run('AutoHistory.pick("Guest"); lockIdentity("Keith")');
    await hello();
    cs[0].run('Partners.grant(1,Records.pairs()[0].id)');await pump();
    assert(!wire.some(m=>m.op==='results'||m.op==='hello'&&m.i===0));
    for(const c of cs){finish(c);assert.deepEqual(detail(c),{rows:[1],games:1})}
});
test('trusted names on a different pair cannot read scores or add a game',async()=>{
    const {cs,hello,wire}=await regular();
    const stranger=(await regular()).cs[1];
    for(const [k,v] of stranger.saved)cs[1].saved.set(k,v);
    await hello();
    assert.equal(wire.filter(m=>m.op==='hello').length,2);
    assert(!wire.some(m=>m.op==='results'));
    for(const c of cs){finish(c);assert.deepEqual(detail(c),{rows:[1],games:1})}
});
test('late side announcements allow a fresh match but not an earlier unpaired ending',async()=>{
    const t=await regular();
    t.cs[0].run('NET.oppName=null');await t.hello();
    assert(!t.wire.some(m=>m.op==='hello'));
    t.cs[0].run('asyncOnData({type:"side",guest:"Shawn"})');await t.pump();
    for(const c of t.cs)assert(detail(c).linked&&detail(c).pair);
    const prev=await regular();
    for(const c of prev.cs)finish(c);
    await prev.hello();assert.equal(prev.wire.length,0);
    for(const c of prev.cs){
        assert.deepEqual(detail(c),{rows:[1],games:1});
        c.run('game.over=false; game.id="RECENT12"; Partners.start(game)');
    }
    await prev.pump();for(const c of prev.cs)assert(detail(c).pair);
});
test('another tab can stop automatic recording before a closing result even if no storage event has run',async()=>{
    const t=await regular();await t.hello();
    for(const c of t.cs){
        assert(detail(c).pair);
        c.run('localStorage.removeItem(AutoHistory.key)');
        assert(!detail(c).linked);finish(c);
        assert.deepEqual(detail(c),{rows:[1],games:1});
        assert.equal(c.run('AutoHistory.set(Records.pairs()[0])'),true);
        assert(!detail(c).linked&&!detail(c).pair);
    }
});
test('automatic pairing requires the active room, assigned seats, a matching board and intact settings',async()=>{
    const {cs,hello,wire}=await regular();
    for(const invalid of ['NET.gameCode="ELSE"','NET.myIndex=1','game.players[0].name="Eve"',
        'game.players[1].isCoco=true','AutoHistory.pick("")','AutoHistory.pick("Shawn")']){
        cs[0].run('NET.gameCode=NET.code; NET.myIndex=0; game.players[0].name="Keith"; game.players[1].isCoco=false; AutoHistory.pick("Keith");'+invalid);
        await hello();
        assert(!detail(cs[0]).pair&&!detail(cs[1]).pair);
    }
    cs[0].run('AutoHistory.pick("Keith"); localStorage.setItem(AutoHistory.key,"{")');await hello();
    assert(!wire.some(x=>x.op==='hello'||x.op==='results'));
});
test('explicit withdrawal across a dictionary key change survives reconnect, while the word list expires',async()=>{
    const {cs,hello,pump}=await regular();await hello();
    for(const c of cs)c.run('Partners.grant(3)');
    await pump();assert(cs[0].run('remoteWords.size'));
    cs[0].run('Partners.grant(1);Partners.grant(0)');await pump();
    for(const c of cs){
        assert(!detail(c).pair);
        assert(c.run('Records.stopped(game.id)'));
        assert.equal(c.run('remoteWords.size'),0);
    }
    await hello();
    for(const c of cs){finish(c);assert.deepEqual(detail(c),{rows:[1],games:1})}
});
test('a pending verification cannot send an old proof or absorb queued results after a tab revokes access',async()=>{
    const t=await regular(),c=t.cs[0];
    // Hold just this tab's digest, without modifying the global Web Crypto object.
    const real=c.ctx.crypto;
    let release,waiting=false;
    const wait=new Promise(resolve=>{release=resolve});
    c.ctx.crypto={subtle:{async digest(...args){waiting=true;await wait;return real.subtle.digest(...args)}}};
    await t.hello();assert(waiting);
    const key=t.wire.findLast(x=>x.op==='hello').key;
    c.ctx.results={op:'results',key,rows:[['TEST9988',99,1]]};
    c.run('Partners.receive(results); localStorage.removeItem(AutoHistory.key)');
    release();await t.pump();
    assert(!t.wire.some(x=>x.i===0&&(x.op==='hello'||x.op==='results')));
    assert.deepEqual(detail(c),{rows:[1],games:1});
});
test('withdrawing locally when only one browser has returned stops the previously paired game',async()=>{
    const t=await regular();await t.hello();
    const [a,b]=t.cs;
    b.run('AutoHistory.set(null)');await t.hello();
    assert(detail(a).pair&&!detail(a).linked);
    a.run('Partners.grant(0)');await t.pump();
    assert(a.run('Records.stopped(game.id)'));
    finish(a);assert.deepEqual(detail(a),{rows:[1],games:1});
});
test('a damaged or unavailable preference store never turns an untrusted record into a household',async()=>{
    const {cs,agree}=await online();await agree(false);
    for(const c of cs){
        assert.equal(c.run('AutoHistory.set(Partners.linked())'),false);
        assert.equal(c.run('AutoHistory.preferred()'),'');
    }
    const t=await regular(0);
    for(const c of t.cs){
        c.ctx.console={warn(){}};
        c.run('const put=localStorage.setItem; localStorage.setItem=(k,v)=>{if(k===AutoHistory.key)throw Error("full");put(k,v)}');
        assert.equal(c.run('AutoHistory.set(Records.pairs()[0])'),false);
    }
    await t.hello();assert.equal(t.wire.length,0);
    for(const c of t.cs)assert.deepEqual(detail(c),{rows:[1],games:1});
});
test('names alone give neither household counters nor history, even after a cached recap',async()=>{
    const {cs}=await online();
    for(const c of cs){
        finish(c);finish(c);
        assert.deepEqual(detail(c),{rows:[],games:0});
        assert.equal(c.run('Records.caption(game)'), '');
        assert.equal(c.saved.has('spellcoco.history.v1'),false);
        assert.equal(c.saved.has('spellcoco.stats'),false);
    }
});
test('two approved roles count a household result once even after reconnect and reversed seats',async()=>{
    const {cs,agree,hello}=await online();await agree();
    const id=detail(cs[0]).pair;
    assert.match(id,/^[a-f0-9]{32}$/);
    assert.equal(id,detail(cs[1]).pair);
    await hello();await agree(true,true);
    for(const c of cs){
        assert.equal(detail(c).linked,id);finish(c);finish(c);
        assert.equal(detail(c).games,1);
        c.run('NET.myIndex=1-NET.myIndex;game.players.reverse();game.players.forEach((p,i)=>{p.id=i;p.score=i?103:110});game.over=false;game.id="NEXT1234";Records.start(game)');
        finish(c);finish(c);
        assert.equal(detail(c).games,2);
        assert.deepEqual(plain(c.run('STATS.wins')),{Keith:1,Shawn:1});
        const t=plain(c.run('Records.totals(Records.pairs()[0])'));
        assert.deepEqual(t,{games:2,a:1,b:1,draws:0});
    }
});
test('mutual consent after the ending honours accepted final scores, without double counting',async()=>{
    const {cs,agree}=await online();
    for(const c of cs)c.run('game.over=true;const result=[{...game.players[1],score:150},game.players[0]];recordStatsOnce(result,game.id)');
    await agree();
    for(const c of cs){
        c.run('recordStatsOnce(result,game.id);recordStatsOnce(result,game.id)');
        assert.deepEqual(plain(c.run('STATS.wins')),{Keith:0,Shawn:1});
        assert.equal(detail(c).games,1);assert.deepEqual(detail(c).rows,[1]);
    }
});
test('an older receipt never adds a fictitious result to the original totals',async()=>{
    const {cs,agree}=await online();
    for(const c of cs){
        c.run('STATS.games=12;STATS.wins={Keith:6,Shawn:6};lsSet("spellcoco.stats",STATS);lsSet("spellcoco.gover.ROOMTEST.PAIR1234",1)');
        finish(c);
    }
    await agree();for(const c of cs){
        assert.equal(detail(c).games,12);
        assert.equal(c.run('Records.book().baseline.games'),12);
    }
});
test('declining either side stops both writers and disconnecting keeps only the agreed match',async()=>{
    const {cs,agree,pump,hello}=await online();await agree();
    cs[0].run('Partners.grant(0)');await pump();
    for(const c of cs){assert.equal(detail(c).pair,undefined);finish(c);assert.equal(detail(c).games,0)}
    await hello();
    for(const c of cs)c.run('game.over=false;game.id="RESUME1234"');
    await agree(true,true);await hello();
    for(const c of cs){
        assert.equal(detail(c).linked,undefined);assert(detail(c).pair);
        finish(c);assert.equal(detail(c).games,1);
    }
});
test('a match already paired cannot move to a different album when a socket changes',async()=>{
    const {cs,agree,hello}=await online();await agree();
    const id=detail(cs[0]).pair;
    await hello();await agree(false);
    for(const c of cs){
        assert.equal(detail(c).pair,id);assert.equal(detail(c).linked,undefined);
        assert.equal(c.run('Records.pairs().length'),1);
    }
});
test('dictionary exchange is independent of a pair and borrowed words expire without changing the base',async()=>{
    const {cs,agree,pump}=await online();
    cs[0].run('buildTrie(["CAT","BASE"]);addCustomWord("FIRSTONLY")');
    cs[1].run('buildTrie(["CAT"]);addCustomWord("SECONDONLY");addCustomWord("BASE")');
    assert.equal(cs[0].run('Partners.safeAlternative("FIRSTONLY","CAT")'),false);
    await agree(false,false,2);
    assert.equal(cs[0].run('isValidWord("SECONDONLY")'),true);
    assert.equal(cs[1].run('isValidWord("FIRSTONLY")'),true);
    cs[0].run('Partners.grant(0)');cs[1].run('Partners.grant(0)');await pump();
    for(const c of cs){
        assert.equal(c.run('remoteWords.size'),0);assert.equal(c.run('isValidWord("BASE")'),true);
        assert.deepEqual(detail(c),{rows:[],games:0});
    }
    assert.equal(cs[0].run('isValidWord("SECONDONLY")'),false);
    assert.equal(cs[1].run('isValidWord("FIRSTONLY")'),false);
});
test('an older transport cannot send full dictionaries, unasked approvals or statistics into a new client',()=>{
    for(const receiver of ['asyncOnData','guestOnData','hostOnData']){
        const c=client();
        c.run('NET.mode="host";NET.open=()=>true;buildTrie(["CAT"]);STATS.games=3');
        for(const m of [{type:'customs',words:['ALIEN']},{type:'addword',w:'ALIEN'},{type:'wordok',w:'ALIEN'},{type:'stats',stats:{games:400,wc:{Other:{CATS:50}}}}]){
            c.ctx.m=m;c.run(receiver+'(m)');
        }
        assert.equal(c.run('STATS.games'),3);assert.equal(c.run('remoteWords.size'),0);
        assert.equal(c.run('isValidWord("ALIEN")'),false);
        c.run('proposeWord("ALIEN");NET.code="DIFFERENT";'+receiver+'({type:"wordok",w:"ALIEN"})');
        assert.equal(c.run('isValidWord("ALIEN")'),false);
    }
});
test('a failed album mark or failed primary stats write cannot duplicate an accepted local result',()=>{
    for(const key of ['spellcoco.history.v1','spellcoco.stats']){
        const c=local();c.ctx.key=key;
        c.run('const put=localStorage.setItem;localStorage.setItem=(k,v)=>{if(k===key&&(k==="spellcoco.stats"||v.includes("counted")))throw Error("full");put(k,v)}');
        finish(c);finish(c);
        if(key==='spellcoco.stats')assert.equal(c.run('Records.retryable(game.id)'),true);
        c.run('localStorage.setItem=put;Records.includeEnding(game)');finish(c);
        assert.equal(c.run('Records.retryable(game.id)'),false);
        assert.equal(JSON.parse(c.saved.get('spellcoco.stats')).games,1);
        assert.deepEqual(detail(c).rows,[1]);
    }
});
test('a later tab preserves existing counters, favourites, draw and other atomic receipts',()=>{
    const c=local();
    c.saved.set('spellcoco.stats',JSON.stringify({games:14,draws:1,wins:{Keith:9,Shawn:4},wc:{Keith:{FAVOURITE:4}},recordedGames:['spellcoco.gover.RRRR.TESTING']}));
    finish(c);finish(c);
    const s=JSON.parse(c.saved.get('spellcoco.stats'));
    assert.equal(s.games,15);assert.equal(s.wc.Keith.FAVOURITE,4);assert.equal(s.draws,1);
    assert(s.recordedGames.includes('spellcoco.gover.RRRR.TESTING'));
});
test('a cross-tab withdrawal and a blocked withdrawal both suppress new records',()=>{
    for(const failure of [false,true]){
        const c=local();
        if(!failure)c.saved.set('spellcoco.bindings.v1',JSON.stringify({v:1,matches:[]}));
        else c.run('const put=localStorage.setItem;localStorage.setItem=(k,v)=>{if(k==="spellcoco.bindings.v1")throw Error("full");put(k,v)};Records.unbind(game.id)');
        finish(c);
        assert.deepEqual(detail(c),{rows:[0],games:0});
    }
});
test('a rematch cannot inherit an unrelated shortcut based on a matching name',()=>{
    const c=local();
    c.run('Records.remember(duo.id);const guest={id:"guest1234",players:[{name:"Keith"},{name:"Bea"}]};const next={...guest,id:"guest1235"};Records.start(next,guest)');
    assert.equal(c.run('!!Records.pair(next.id)'),false);
});
test('a compact ending can gain missing favourite words without repeating a result',()=>{
    const c=local();
    c.run('game.players[0].wordsPlayed=[{word:"DANCE",score:31}]');finish(c);
    c.run('game.players[0].wordsPlayed.push({word:"RAIN",score:12},{word:"GOLD",score:20})');finish(c);
    assert.deepEqual(plain(c.run('Records.favourites(Records.pairs()[0],0)')),[['DANCE',1],['GOLD',1],['RAIN',1]]);
    assert.deepEqual(detail(c).rows,[1]);assert.equal(detail(c).games,1);
});
test('a word popular with both seats only links to a board for its actual owner',()=>{
    const c=client(), r=c.run('Records'), board='C..A..T..S..'+'E..'.repeat(21);
    const ids=[0,1,2,3],bonus=Array(26).fill(0);
    const reply={by:1,name:'Bo',board,ids,round:2,...plain(c.run('Picks').score(board,ids,bonus))};
    const pick={v:1,first:null,supplied:[],reply,bonus};
    const p={names:['Ari','Bo'],rows:[{pick,owner:1,words:[[['CATS',reply.score]],[['CATS',reply.score]]]}]};
    assert.equal(r.revisit(p,0,'CATS'),null);
    assert.equal(r.revisit(p,1,'CATS').reply.name,'Bo');
    p.rows[0].words[0][0].push(board,'ABCD',3);
    assert.equal(r.revisit(p,0,'CATS').reply.name,'Ari');
    assert.equal(r.revisit(p,0,'CATS').reply.round,3);
});
test('corrupt or newer history is never replaced when trying to create a new pair',()=>{
    for(const data of ['{','{"v":2,"pairs":[]}', '{"v":1,"pairs":[null]}']){
        const c=client();c.saved.set('spellcoco.history.v1',data);
        assert.equal(c.run('Records.create(Records.newPair("local",["Ari","Jo"]))'),false);
        assert.equal(c.saved.get('spellcoco.history.v1'),data);
    }
});
