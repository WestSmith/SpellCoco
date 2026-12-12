import test from 'node:test';
import assert from 'node:assert/strict';
import backup from '../backup.js';
import {client,state as sampleGame} from './helpers.mjs';

const password = 'local tests only 🔏';
const id = 'a'.repeat(32), secret = 'b'.repeat(64), other = 'c'.repeat(64);
const names = ['Ari','Bea'], code='TESTROOM01';
const pair = {id,secret,other,kind:'online',mine:1,names,rows:[{id:'GAME01',a:10,b:87}]};
const players = names.map((name,i)=>({name,score:[10,87][i],gems:3}));
const state = {id:'TESTGAME',turnIndex:1,round:4,players,tiles:Array.from('A'.repeat(25),char=>({char}))};
const m = {type:'__a',op:'move',q:20,state};
const receipt = {q:10,receipt:{players,id:'GAME01'}};
const settings = {sound:false};
const record = (k,v) => ['spellcoco.'+k,JSON.stringify(v)];
const source = [
    record('save',{state,config:{rounds:5}}),record('settings',settings),
    record('stats',{games:12,wins:{Ari:6,Bea:6}}),record('customWords',['XYPURRX']),
    record('games',{[code]:{seat:1,me:names[1]}}),record('id.'+code,names[1]),
    record('pending.'+code,{q:20,m}),record('pending.ROOM02',receipt),
    record('start.ROOM03',{code:'ROOM03',q:19,m:{...m,op:'newgame',q:19}}),
    record('endings.'+code,[receipt,{...m,state:{...state,over:true}}]),
    record('gover.'+code,'GAME01'),record('gover.'+code+'.GAME01',1),
    record('history.v1',{v:1,pairs:[pair],baseline:null}),
    record('bindings.v1',{v:1,matches:[{id:'GAME01',pair:id,names,a:1,scope:code}]}),
    record('comfort.v1',{contrast:true,still:true,speech:1.75}),
    record('usual.v1',{mode:'local',cfg:settings}),record('zoom4',1),record('push',false),
    record('undo.v1','a'.repeat(24)),record('favourites.v1',[])
];
const marker = [record('usual.v1',false),record('zoom4',1)];
const unrelated = ['unrelated','preserve exactly'];
class Storage extends Map {
    get length() {return this.size;}
    key(i) {return [...this.keys()][i];}
    getItem(k) {return this.get(k) ?? null;}
    removeItem(k) {this.delete(k);}
    setItem(k,v) {this.set(k,v);}
}

// Exercise the real browser preference and consent handshake with a disposable
// storage double. Even the restored player chooses the correct profile here.
const permission = 'spellcoco-device.history.v1';
function seat(store) {
    const c = client();
    c.ctx.localStorage = store;
    c.ctx.roomCode = code;
    c.load({...sampleGame(),id:'GAME02'},`
        Object.assign(NET,{mode:"host",async:true,connected:true,seat:1,myIndex:1,
            code:roomCode,gameCode:roomCode,myName:inputState.players[1].name,oppName:inputState.players[0].name});
        AutoHistory.pick(NET.myName);
    `);
    c.sent.length=0;
    return c;
}
function enabled() {
    const store = new Storage(), c = seat(store);
    c.ctx.duo = {...pair,classic:true,names:sampleGame().players.map(p=>p.name)};
    assert(c.run('Records.create(duo)&&Records.bind(game,duo,0)&&AutoHistory.set(duo)'));
    assert(c.run('Records.bind({...game,id:"STOP01"},duo,0)&&Records.unbind("STOP01")'));
    c.run('regGame({profile:NET.myName,me:NET.myName,seat:NET.seat})');
    return {store,c};
}
function requests(c) {
    c.run('Partners.receive({op:"status",key:"d".repeat(24),mine:0,peer:1})');
    return c.sent.filter(m=>m.type==='bond').map(m=>[m.op,m.mask]);
}

test('encrypted restore keeps the pair, scores and stopped matches but requires fresh automatic history consent',async()=>{
    const {store,c} = enabled();
    const raw = store.getItem(permission);
    assert.equal(c.run('AutoHistory.resume(NET.code,NET.myName)===NET.myName'),true);
    assert.deepEqual(requests(c),[['want',1]]);
    const file = await backup.seal(backup.capture(store),password,'preview');
    const {entries} = await backup.open(file,password,'preview');
    assert.equal(JSON.stringify(entries).includes(JSON.parse(raw).token),false);
    assert.equal(store.getItem(permission),raw);
    const target = new Storage(marker);
    backup.restore(target,entries,backup.capture(target));
    assert.equal(target.getItem(permission),null);
    for (const k of ['spellcoco.history.v1','spellcoco.bindings.v1','spellcoco.games'])
        assert.equal(target.getItem(k),store.getItem(k));
    const restored = seat(target);
    assert.equal(restored.run('Records.pair(game.id).id'),id);
    assert(restored.run('Records.stopped("STOP01")&&!Records.stopped(game.id)'));
    assert(restored.run('!AutoHistory.saved()&&!AutoHistory.preferred()'));
    assert.equal(restored.run('AutoHistory.resume(NET.code,NET.myName)'),restored.run('NET.myName'));
    assert.deepEqual(requests(restored),[]);
    assert(restored.run('AutoHistory.set(Records.pair(game.id))&&!!AutoHistory.attempt(game)'));
    assert.equal(restored.run('AutoHistory.attempt({...game,id:"STOP01"})'),null);
});

test('a device permission in the file, left on the target or added during restore cannot be inherited',()=>{
    const {store} = enabled(), entries = backup.capture(store);
    const device = [permission,store.getItem(permission)];
    const target = new Storage([unrelated,...marker]);
    const before = backup.capture(target);
    assert(backup.available(target,before));
    assert.throws(()=>backup.restore(target,[...entries,device],before),backup.Notice);
    assert.deepEqual([...target],[unrelated,...marker]);
    target.set(...device);
    assert.equal(backup.available(target,before),false);
    assert.throws(()=>backup.restore(target,entries,before),/already/);
    assert.deepEqual([...target],[unrelated,...marker,device]);
    target.delete(permission);
    target.setItem = (k,v)=>{
        target.set(k,v);
        if (k==='spellcoco.history.v1') target.set(...device);
    };
    assert.throws(()=>backup.restore(target,entries,before),backup.Notice);
    assert.deepEqual([...target],[unrelated,...marker,device]);
});

test('v107.1 links without profile or stopped fields still support manual history',()=>{
    const roles = sampleGame().players.map(p=>p.name);
    const legacy = [
        record('history.v1',{v:1,pairs:[{...pair,names:roles,classic:true}],baseline:null}),
        record('games',{[code]:{seat:1,me:roles[1],opp:roles[0]}}),
        record('bindings.v1',{v:1,matches:[{id:'GAME02',pair:id,names:roles,a:0,scope:code}]})
    ];
    const target = new Storage();
    backup.restore(target,legacy,[]);
    const c = seat(target);
    assert(c.run('Records.knownRoom(NET.code,Records.pair(game.id).id)&&!Records.stopped(game.id)'));
    assert.equal(c.run('AutoHistory.resume(NET.code,NET.myName)'),'');
    assert.deepEqual(requests(c),[]);
    c.run('Partners.grant(1,Records.pair(game.id).id)');
    assert.deepEqual(c.sent.map(m=>[m.op,m.mask]),[['want',1]]);
    assert.deepEqual([...target],legacy);
});

test('authenticated private file, exact raw data, random salt and nonce, no readable personal content',async()=>{
    const original = new Storage([unrelated,...source]);
    const data = backup.capture(original);
    assert.equal(data.length,source.length);
    // Whitespace and property order matter for some old-client checks.
    data.find(([k])=>k==='spellcoco.settings')[1]='{ "sound": false }';
    const bytes = await backup.seal(data,password,'preview');
    const second = await backup.seal(data,password,'preview');
    assert.notDeepEqual(bytes,second);
    for (const word of ['XYPURRX',secret,other,'TESTGAME',password,code,'spellcoco.save'])
        assert.equal(Buffer.from(bytes).includes(word),false);
    const {entries} = await backup.open(bytes,password,'preview');
    assert.deepEqual(entries,data);
    const description=backup.summary(entries);
    assert.match(description,/1 album game/);
    assert.match(description,/1 personal word/);
    for (const word of [secret,names[0],code,'XYPURRX']) assert(!description.includes(word));
    const target = new Storage([unrelated,...marker]);
    const before = backup.capture(target);
    assert(backup.fresh(before));
    backup.restore(target,entries,before);
    assert.deepEqual(backup.capture(target),entries);
    assert.equal(target.getItem(unrelated[0]),unrelated[1]);
    assert.throws(()=>backup.restore(target,entries,before),/already/);
    assert.deepEqual(backup.capture(target),entries);
    assert.equal(original.get('spellcoco.settings'),JSON.stringify(settings));
});

test('wrong password, modified body, truncated or oversized file, and crossing preview boundary fail closed',async()=>{
    const file = await backup.seal(source,password,'game');
    await assert.rejects(backup.seal(source,'short','game'),/12 characters/);
    await assert.rejects(backup.open(file,'another wrong key','game'),/Check the password/);
    await assert.rejects(backup.open(file,password,'preview'),/separate/);
    await assert.rejects(backup.open(file.slice(0,20),password,'game'),/damaged/);
    const tampered = file.slice();
    tampered[tampered.length-2] ^= 1;
    await assert.rejects(backup.open(tampered,password,'game'),/Check the password/);
    tampered[0] ^= 1;
    await assert.rejects(backup.open(tampered,password,'game'),/damaged/);
    assert.throws(()=>backup.checkSize(32*1024*1024+1),/damaged/);
});

test('ambiguous, unexpected or malformed keys cannot be imported',()=>{
    const store = new Storage([unrelated]);
    for (const entry of [unrelated,source[0],record('dev','session'),record('future.v3',{}),
        ['spellcoco.settings','{'],record('settings',{name:'<script>'}),['spellcoco.settings','{"__proto__":{}}'],
        record('games',{'../../x':{}}),record('id.AB','bad'),record('gover.BAD.1',1),
        record('save',{state:{...state,tiles:[]},config:{}}),
        record('pending.BADOP',{q:20,m:{...m,op:'push'}}),
        record('history.v1',{v:1,pairs:[{...pair,secret:null}],baseline:null}),
        record('bindings.v1',{v:1,matches:[{}]}),record('customWords',['BAD WORD']),
        record('bindings.v1',{v:1,matches:[],stopped:true}),
        record('bindings.v1',{v:1,matches:[],stopped:['TESTROOM01/GAME01/EXTRA']}),
        record('comfort.v1',null),record('favourites.v1',[{v:1}])]) {
        const existing = entry===source[0] ? source : source.filter(([k])=>k!==entry[0]);
        assert.throws(()=>backup.restore(store,[...existing,entry],[]),backup.Notice);
        assert.deepEqual([...store],[unrelated]);
    }
});

test('any existing game or change since preview, including a newly written marker, prevents restore',()=>{
    for (const item of [...source.filter(([k])=>k!=='spellcoco.zoom4'),record('future.v3',{}),...marker]) {
        const store = new Storage([unrelated,item]);
        assert.throws(()=>backup.restore(store,source,[]),/already/);
        assert.deepEqual([...store],[unrelated,item]);
    }
});

test('a late quota failure rolls back only new writes and restores the original automatic markers',()=>{
    const store = new Storage([unrelated,...marker]);
    const before = backup.capture(store);
    store.setItem = (k,v)=>{
        if (k==='spellcoco.favourites.v1') throw new Error('quota');
        store.set(k,v);
    };
    assert.throws(()=>backup.restore(store,source,before),/No backup changes were kept/);
    assert.deepEqual(backup.capture(store),before);
    assert.deepEqual([...store],[unrelated,...marker]);
});

test('a competing tab’s new save survives a failed restore',()=>{
    const store = new Storage();
    store.setItem = (k,v)=>{
        if (k==='spellcoco.history.v1') {
            store.set('spellcoco.save','another tab');
            throw new Error('quota');
        }
        store.set(k,v);
    };
    assert.throws(()=>backup.restore(store,source,[]),/Some data may remain/);
    assert.deepEqual([...store],[['spellcoco.save','another tab']]);
});
