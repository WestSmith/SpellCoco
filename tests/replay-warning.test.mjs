import test from 'node:test';
import assert from 'node:assert/strict';
import {client,plain} from './helpers.mjs';

// Exercise the recap, including the stats receipt written after the scorecard.
// Fail only writes that exceed the allowed level of replay detail.
function finishWith(limit,solo=false) {
    const c=client();
    c.ctx.console={warn(){}};
    c.doc.querySelector=s=>s==='#modal-partners'?c.doc.getElementById('modal-partners'):null;
    const names=solo?['Ari','Coco']:['Keith','Shawn'];
    const board=s=>Array.from(s.padEnd(25,'E'),ch=>ch+'..').join('');
    const log=(by,word,score,after)=>({by,round:1,start:board(word),end:board(after),
        steps:[{k:'word',word,ids:[0,1,2],score,gems:0,b:board(after)}]});
    const turns=[log(0,'CAT',8,'DOG'),log(1,'DOG',7,'FOX')];
    const players=names.map((name,id)=>{
        const {word,score}=turns[id].steps[0];
        return {id,name,score,isCoco:solo&&id===1,wordsPlayed:[{word,score,gemCount:0,round:1}]};
    });
    c.ctx.match={id:'test000001',startIndex:0,players,turns,over:true};
    c.run(`NET.mode='local';UI_MODE='local';game=match;Partners.init();
        const duo=Records.newPair(${solo?"'solo'":"'local'"},game.players.map(p=>p.name),${!solo});
        Records.create(duo);Records.bind(game,duo,0)`);
    assert.equal(c.run('Picks.all(game).length'),2);
    const save=c.ctx.localStorage.setItem;
    let blocked=true;
    c.ctx.localStorage.setItem=(key,value)=>{
        if(blocked&&key==='spellcoco.history.v1'){
            const row=JSON.parse(value).pairs[0].rows[0];
            if(row&&(limit==='score'?row.words:row.words?.flat().some(w=>w.length>2)))throw Error('full');
        }
        save(key,value);
    };
    const finish=()=>c.run('recordStatsOnce(game.players,game.id)');
    const banner=()=>c.doc.getElementById('pair-warning').textContent;
    const state=()=>plain(c.run('Records.get(duo.id).rows'));
    return {c,finish,state,banner,allow:()=>{blocked=false}};
}
for(const solo of [true,false]) for(const tier of ['featured','score']){
    test((solo?'Solo':'Household')+' keeps its '+tier+' warning after counting the result',()=>{
        const {c,finish,banner,state}=finishWith(tier,solo);
        assert(finish());
        const [row]=state();
        assert.equal(row.counted,true);
        assert.equal(!!row.pick,tier==='featured');
        assert.match(banner(),tier==='featured'?/featured play/i:/only the score/i);
        assert.match(banner(),/before leaving/i);
        assert.equal(c.run('Records.warning()'),''); // The pair setup message is separate.
        assert(finish());
        assert.match(banner(),tier==='featured'?/featured play/i:/only the score/i);
        assert.equal(state().length,1);
        assert.equal(c.run(solo?'STATS.coco.games':'STATS.games'),1);
        c.run("game={...game,id:'unbound222'};Partners.recap(game)");
        assert.equal(banner(),'');
    });
}
test('a later accepted replay can clear its own warning without counting a second game',()=>{
    const {c,finish,banner,state,allow}=finishWith('score');
    assert(finish());assert.match(banner(),/only the score/i);
    allow();assert(finish());
    assert(state()[0].pick);
    assert.equal(banner(),'');
    assert.equal(c.run('STATS.games'),1);
});
test('a pending score takes priority, then a successful retry reports the stored detail',()=>{
    const {c,finish,banner}=finishWith('score');
    const store=c.ctx.localStorage.setItem;
    c.ctx.localStorage.setItem=(k,v)=>{if(k==='spellcoco.stats')throw Error('full');store(k,v)};
    assert.equal(finish(),false);
    assert.match(banner(),/hasn’t been saved/i);
    c.ctx.localStorage.setItem=store;
    assert(finish());assert.match(banner(),/score|replay/i);
    assert.equal(c.run('STATS.games'),1);
});
test('a separate album write cannot hide a notice, and withdrawing the pair removes it',()=>{
    const {c,finish,banner}=finishWith('featured');
    assert(finish());
    c.run("Records.remember(duo.id);Partners.recap(game)");
    assert.match(banner(),/featured play/i);
    assert.equal(c.run("Records.warning('other00001')"),'');
    c.run("Records.unbind(game.id);Partners.recap(game)");
    assert.equal(banner(),'');
    assert(!c.saved.get('spellcoco.history.v1').includes('featured play'));
});
test('a stale tab message wins and a full save has no replay notice',()=>{
    const {c,finish,banner,allow}=finishWith('score');
    allow();assert(finish());
    assert.equal(banner(),'');
    c.run('game._staleSave=true;Partners.recap(game)');
    assert.match(banner(),/another tab/i);
});
for(const limit of ['score','featured'])test('manual recovery of '+limit+' keeps one win and leaves every other key intact',()=>{
    const {c,finish,banner,state,allow}=finishWith(limit);
    assert(finish());
    const before=new Map(c.saved);
    const btn=c.doc.getElementById('pair-retry');
    assert(!btn.classList.contains('hidden'));
    assert.equal(btn.textContent,'Retry saving replays');
    c.run('Partners.retry()');
    assert.match(banner(),/couldn’t add/i);
    assert.deepEqual(c.saved,before);
    allow();
    c.run('Partners.retry()');
    assert.match(banner(),/replays saved/i);
    assert(btn.classList.contains('hidden'));
    assert.equal(c.doc.activeElement,c.doc.getElementById('btn-rematch'));
    assert.equal(state().length,1);
    assert(state()[0].counted&&state()[0].pick);
    assert(state()[0].words.flat().some(w=>w.length>2));
    assert.equal(c.run('Records.retryReplays(game)'),false);
    assert.equal(c.run('STATS.games'),1);
    assert.equal(before.size,c.saved.size);
    for(const [k,v] of before)if(k!=='spellcoco.history.v1')assert.equal(c.saved.get(k),v);
});
test('replay recovery never recreates or overwrites changed history',()=>{
    for(const change of [
        'Records.unbind(game.id)','Records.leave()','game._staleSave=true','game.over=false',
        'NET.async=true;NET.code="ROOM42"',
        'album.pairs[0].rows=[];lsSet("spellcoco.history.v1",album)',
        'album.pairs[0].rows[0].b+=1;lsSet("spellcoco.history.v1",album)',
        'album.pairs[0].rows[0].words[0][0][0]="FOX";lsSet("spellcoco.history.v1",album)',
        'album.pairs[0].rows[0].pick.reply.score=777;lsSet("spellcoco.history.v1",album)'
    ]){
        const {c,finish,allow}=finishWith('featured');
        assert(finish());allow();
        c.run('const album=Records.book();'+change);
        const before=new Map(c.saved);
        assert.equal(c.run('Records.retryReplays(game)'),false,change);
        assert.deepEqual(c.saved,before,change);
    }
});
test('a pending result must finish saving before replay recovery becomes available',()=>{
    const {c,finish,banner,allow}=finishWith('score',true);
    const write=c.ctx.localStorage.setItem;
    c.ctx.localStorage.setItem=(k,v)=>{if(k==='spellcoco.stats')throw Error('full');write(k,v)};
    assert.equal(finish(),false);
    const btn=c.doc.getElementById('pair-retry');
    assert.equal(btn.textContent,'Retry saving result');
    assert.equal(c.run('Records.canRetryReplays(game)'),false);
    c.ctx.localStorage.setItem=write;
    c.run('Partners.retry()');
    assert.equal(btn.textContent,'Retry saving replays');
    assert.match(banner(),/only the score/i);
    allow();c.run('Partners.retry()');
    assert.match(banner(),/replays saved/i);
    assert.equal(c.run('STATS.coco.games'),1);
});
