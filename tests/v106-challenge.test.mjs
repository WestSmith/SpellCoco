import test from 'node:test';
import assert from 'node:assert/strict';
import {client, plain, state} from './helpers.mjs';

// A finished two-play story with deliberately identifying extra properties.
// None of those, the partner's first turn or the board-best path should travel.
const ids=[5,6,7,12,13,18,17], best=[...ids.slice(0,-1),19];
const code=(s,gems)=>Array.from(s,(ch,i)=>ch+(i===6?'l':i===12?'w':'.')+(gems.includes(i)?'*':'.')).join('');
const board=code('TOLDSQUINTHOZZCSNREDFLENO',[1,3,5,8,9,11,14,17,20]);
const before=code('TOLDSQUINTHOZPCSNREAFLENW',[1,3,5,8,11,14,17,20,24]);
const bonus=Array.from({length:26},(_,i)=>i>=7?15:0);
const expected={v:1,board,ids,bonus};
const hash=raw=>'#challenge='+Buffer.from(raw).toString('base64url');
const encode=p=>hash(JSON.stringify(p));
const story={
    v:1, bonus, supplied:[13], room:'PRIVATEROOM', id:'MATCHCODE', dictionary:['UNSHARED'],
    first:{name:'Ari',by:0,round:4,board:before,ids:[13,19,24],word:'PAW',score:10,gems:1},
    reply:{name:'Bea',by:1,round:4,board,ids,word:'QUIZZER',score:87,gems:2,device:'IDENTIFIER',
        best:{ids:best,word:'QUIZZED',score:89,gems:1}}
};

function setup() {
    const c=client();
    Object.assign(c.ctx,{atob,btoa});
    c.run(`location.search='?game=PRIVATEROOM&me=Ari';location.hash='#IDENTIFIER';
           buildTrie(['QUIZZER','QUIZZED','TO']);dictFileLoaded=true`);
    return {c,C:c.run('Challenge')};
}

test('only the played board, its tile path and bonuses reach the anonymous fragment',()=>{
    const {C}=setup();
    const input=structuredClone(story), packet=C.packet(input);
    assert.deepEqual(plain(packet),expected);
    const url=C.link(packet);
    assert.equal(url,'http://localhost/'+encode(expected));
    assert.equal(new URL(url).search,'');
    assert.deepEqual(plain(C.read(new URL(url).hash)),expected);
    const standalone={...story,first:null,supplied:[]};
    assert.equal(C.link(C.packet(standalone)),url);
    input.reply.ids[0]=1;input.bonus[7]=9;
    assert.equal(C.link(packet),url);
    assert.equal(C.packet(input),null);
    assert.equal(C.packet(null),null);
    assert.equal(C.link({...expected,name:'Ari'}),null);
});

test('the reader rejects foreign versions, excess fields, noncanonical bytes and malformed paths',()=>{
    const {C}=setup();
    for(const extra of ['room','game','me','device','name','best','reply','customWords','__proto__','id','stats']) {
        assert.equal(C.read(encode({...expected,[extra]:'PRIVATE'})),null,extra);
    }
    for(const change of [
        {v:2},{v:'1'},{board:board.slice(1)},{board:board.replace('T','<')},{ids:[0,24]},
        {ids:[0,1,0]},{ids:[0]},{ids:[0,'1']},{ids:[0,-1]},{ids:[24,25]},{ids:null},
        {bonus:[0,0,15]},{bonus:bonus.map(()=>-1)},{bonus:[1,...bonus.slice(1)]},
        {bonus:[...bonus.slice(0,25),1e10]},{bonus:[...bonus.slice(0,25),1.5]}
    ])assert.equal(C.read(encode({...expected,...change})),null);
    const good=encode(expected);
    for(const bad of [null,1,{},'','#other='+good,good+'=',good+'?game=A',good+'#extra',
        '#challenge=','#challenge='+'x'.repeat(700),'#challenge=!!',hash('{'),
        hash(' '+JSON.stringify(expected)),hash(JSON.stringify(expected).replace('{"v":1','{"v":2,"v":1'))]) {
        assert.equal(C.read(bad),null);
    }
});

test('the longest legal path and maximum bounded custom bonuses survive the link length limit',()=>{
    const {C}=setup();
    const snake=Array.from({length:25},(_,i)=>Math.floor(i/5)%2 ? i+4-2*(i%5) : i);
    const full={...expected,ids:snake,bonus:[0,0,...Array(24).fill(50*99999)]};
    assert.deepEqual(plain(C.read(new URL(C.link(full)).hash)),full);
});

test('the puzzle accepts a different word before reveal, then compares both scored paths',()=>{
    const {C,c}=setup();
    c.run('CONFIG.longWordMode="off";findBestWord=()=>{throw Error("unexpected solve")}');
    const play=C.turn(expected);
    assert.equal(play.view().theirs,null);
    for(const i of best) assert.equal(play.pick(i),'add');
    assert.deepEqual(plain(play.view().current),{word:'QUIZZED',ids:best,score:89,gems:1});
    assert(play.submit());assert.equal(play.submit(),false);
    assert.equal(play.view().theirs,null);
    assert(!JSON.stringify(play.view()).includes('QUIZZER'));
    play.reveal();
    assert.deepEqual(plain(play.view().current),{word:'QUIZZER',ids,score:87,gems:2});
    assert.match(play.view().cue,/2 more points/);
    play.choose(true);
    assert.equal(play.view().current.word,'QUIZZED');
    play.choose(false);
    assert.equal(play.view().current.word,'QUIZZER');
    play.reset();
    assert.equal(play.view().current.word,'');
    assert.equal(play.view().theirs,null);
    for(const i of ids) play.pick(i);
    play.reveal();
    assert.deepEqual(play.view().mine,play.view().theirs);
});

test('backs up on a tap, never on a drag, and will not jump across the board',()=>{
    const {C}=setup(),play=C.turn(expected);
    play.pick(5);play.pick(24);
    assert.match(play.view().cue,/touching/);
    for(const id of [6,6,7,6,12])play.pick(id,true);
    assert.equal(play.view().current.word,'QUIZ');
    assert.equal(play.pick(6),'remove');
    assert.equal(play.view().current.word,'QU');
    assert.equal(play.pick(6),'remove');
    assert.equal(play.view().current.word,'Q');
    assert.equal(play.submit(),false);
    play.reset();play.pick(0);play.pick(1);
    assert.equal(play.submit(),true);
    assert.equal(play.pick(2),undefined);
    assert.equal(play.view().current.word,'TO');
});

test('the local dictionary stays local, including when the shared answer is absent',()=>{
    const {C,c}=setup();
    c.load(state(),'buildTrie(["CAT"]);NET.mode="local";');
    const snapshot=()=>plain(c.run('[game.serialize(),STATS,CONFIG,localCustomWords,trie.version]'));
    const before=snapshot(),saved=new Map(c.saved),messages=structuredClone(c.sent);
    const play=C.turn(expected);
    for(const i of ids)play.pick(i);
    assert.equal(play.submit(),false);
    assert.match(play.view().cue,/device/);
    assert.equal(play.view().theirs,null);
    play.reveal();
    assert.equal(play.view().theirs.word,'QUIZZER');
    assert.equal(play.view().mine,null);
    assert.equal(c.run('isValidWord("QUIZZER")'),false);
    assert.deepEqual(snapshot(),before);
    assert.deepEqual(c.saved,saved);
    assert.deepEqual(c.sent,messages);
});
