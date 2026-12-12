import test from 'node:test';
import assert from 'node:assert/strict';
import backup from '../backup.js';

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
