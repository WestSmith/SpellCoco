import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {client, plain, state} from './helpers.mjs';

const start = c => c.run('Practice.turn()');

test('practice teaches a neighbour, a diagonal, deliberate backtracking, a gold treat and one submission',()=>{
    const c=client(), lesson=start(c);
    const expected=[
        ['',6,0,false], ['P',7,0,false], ['PU',13,0,false], ['PUT',13,10,false],
        ['PU',11,0,false], ['PUR',12,10,true], ['PURR',null,12,true]
    ];
    for (const [word,id,points,treat] of expected) {
        const v=lesson.view();
        assert.deepEqual([v.word,v.next,v.points,v.treat],[word,id,points,treat]);
        assert.equal(v.ready,word==='PURR');
        if (id!==null) {
            assert.equal(lesson.submit(),false);
            assert.equal(lesson.pick(id),word==='PUT'?'remove':'add');
        }
    }
    assert.equal(lesson.submit(),true);
    const finished=plain(lesson.view());
    assert.deepEqual(finished.path,[6,7,11,12]);
    assert.match(finished.cue,/Shuffle/);
    assert.equal(lesson.submit(),false);
    for (let id=0;id<25;id++) lesson.pick(id);
    assert.deepEqual(plain(lesson.view()),finished);
    assert.equal(start(c).view().word,'');
});

test('practice points match the shipped dictionary and ordinary tiles even before dictionary loading',()=>{
    const c=client(), lesson=start(c);
    const dict=new Set(fs.readFileSync(new URL('../dictionary.txt',import.meta.url),'utf8').split(/\r?\n/));
    c.run('dictFileLoaded=false;trieBuilt=false;CONFIG.longWordTiers=[{len:2,bonus:90}];');
    for (const id of [6,7,13,13,11,12]){
        lesson.pick(id);
        const {word,points}=lesson.view();
        if (word.length>=3) {
            assert(dict.has(word),word);
            c.ctx.practiceWord=word;
            assert.equal(points,c.run('calcBasePoints(practiceWord)'));
        }
    }
    assert.equal(lesson.submit(),true);
});

test('practice permits dragging through both R orders, with no repeated tile on drag or non-neighbour jumps',()=>{
    const c=client();
    for (const [a,b] of [[11,12],[12,11]]) {
        const lesson=start(c);
        lesson.pick(6);lesson.pick(24);
        assert.equal(lesson.view().word,'P');assert.match(lesson.view().cue,/closer/);
        for (const id of [6,7,7,a,a,b,a]) lesson.pick(id,true);
        assert.deepEqual(plain(lesson.view().path),[6,7,a,b]);
        assert.equal(lesson.view().treat,true);
        lesson.pick(7); // a tap on any previous tile shortens the path to that tile
        assert.equal(lesson.view().word,'PU');assert.equal(lesson.view().treat,false);
        lesson.pick(7);assert.equal(lesson.view().word,'P');
        lesson.pick(6);assert.equal(lesson.view().word,'');
    }
});

test('practice leaves a live board, pending operation, storage, records, words and random draws alone',()=>{
    const c=client(), st={...state(),id:'testPractice'};
    c.load(st,'NET.mode="host";NET.myIndex=NET.seat=0;NET.async=true;NET.code="TEST";NET.rev=1;');
    c.run('game.swapTargetId=4;game.performSwap("T");game.handleTileClick(0);');
    c.saved.set('spellcoco.save',JSON.stringify({state:st}));c.saved.set('spellcoco.undo.v1','"untouched"');
    const snapshot=()=>plain({board:c.run('game.serialize()'),pending:c.run('NET.pendingMove'),stats:c.run('STATS'),
        config:c.run('CONFIG'),words:c.run('localCustomWords'),saved:[...c.saved],sent:c.sent,events:c.timers.size});
    const before=snapshot();
    c.run('Math.random=()=>{throw Error("game RNG touched")};NET.send=()=>{throw Error("network touched")};');
    const lesson=start(c);
    for (const id of [6,7,13,13,11,12]) lesson.pick(id);
    assert.equal(lesson.submit(),true);
    assert.deepEqual(snapshot(),before);
});

test('unrelated tile taps, drags and malformed input never make a second path eligible',()=>{
    const c=client();
    for (const path of [[],[6],[6,7],[6,7,13],[6,7,13,13],[6,7,11],[6,7,12],[6,7,11,12],[6,7,12,11]]) {
        for (const id of [-1,null,undefined,'7',1.1,...Array.from({length:26},(_,i)=>i)]) {
            const lesson=start(c);
            for (const i of path) lesson.pick(i);
            lesson.pick(id);
            const {path:ids,word,ready,cue}=lesson.view();
            assert.equal(new Set(ids).size,ids.length);
            assert.ok(cue && !cue.includes('undefined'));
            assert.ok(['','P','PU','PUT','PUR','PURR'].includes(word));
            assert.equal(ready,word==='PURR');
            assert.equal(lesson.submit(),ready);
        }
    }
});
