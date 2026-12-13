import test from 'node:test';
import assert from 'node:assert/strict';
import {client,state,plain,flush} from './helpers.mjs';

const watch='NET.async=true;NET.mode="host";NET.seat=NET.myIndex=1;NET.code="SPELL1";NET.caps={livesel:true};';
function board(){
    const s=state(0);
    for(const [id,ch] of [...'CATZS'].entries())s.tiles[id].char=ch;
    return s;
}
function select(c,ids){
    c.ctx.liveIds=ids;
    c.run('asyncOnData({type:"livesel",r:1,t:0,ids:liveIds})');
}
function word(c){
    const wd=c.els.get('word-display');
    return [wd.innerText,wd.className.trim(),c.els.get('score-preview').innerText];
}
test('the watching player sees a live check on tap, extension, backtrack and clear without submitting',()=>{
    const c=client(()=>assert.fail('a preview cannot make a cloud request'));
    c.load(board(),watch+'buildTrie(["CAT"]);dictFileLoaded=true;document.getElementById("cfg-cloud-assist").checked=true');
    c.sent.length=0;
    select(c,[0,1]);
    assert.deepEqual(word(c),['CA','unlisted','✗ Not found here']);
    select(c,[0,1,2]);
    assert.deepEqual(word(c),['CAT','listed','✓ Valid here']);
    assert.equal(c.els.get('word-display').getAttribute('aria-hidden'),'false');
    assert.equal(c.els.get('btn-submit').disabled,true);
    assert.equal(c.els.get('btn-clear').disabled,true);
    select(c,[0,1,2,3]);
    assert.deepEqual(word(c),['CATZ','unlisted','✗ Not found here']);
    c.run('addWordFromGame()');
    assert.equal(c.run('isValidWord("CATZ")'),false);
    select(c,[0,1,2]);
    c.run('asyncOnData({type:"livesel",r:2,t:0,ids:[]})');
    assert.deepEqual(word(c),['CAT','listed','✓ Valid here']);
    select(c,[]);
    assert.equal(c.els.get('word-display').className,'empty');
    assert.equal(c.els.get('word-display').getAttribute('aria-hidden'),'true');
    assert.equal(c.els.get('score-preview').innerText,'');
    assert.deepEqual(plain(c.run('game.players.map(p=>[p.score,p.gems])')),[[0,8],[0,8]]);
    assert.deepEqual(c.sent,[]);
});
test('a restored selection updates when indexing finishes without another tile tap',()=>{
    const c=client(),s=board();s.sel=[0,1,2];
    c.load(s,watch+'buildTrie(["DOG"]);processDictionaryText("DOG\\nCAT")');
    assert.deepEqual(word(c),['CAT','','Loading dictionary…']);
    c.fireDelay(50);
    assert.deepEqual(word(c),['CAT','listed','✓ Valid here']);
    assert.equal(c.sent.some(m=>m.op==='move'||m.type==='livesel'),false);
});
test('a failed full download cannot declare an unknown word missing from the full list',async()=>{
    const c=client();
    c.events['window:DOMContentLoaded'].forEach(f=>f());await flush();
    c.load(board(),watch);
    select(c,[0,1,2,3]);
    c.fireDelay(50);
    assert.deepEqual(word(c),['CATZ','','Limited word list']);
});
test('a local extra changes only the watcher’s result, never a room message',()=>{
    const c=client();
    c.load(board(),watch+'buildTrie(["CAT"]);dictFileLoaded=true');
    select(c,[0,1,2,3]);
    c.run('customWords=["CATZ"];rebuildWithCustom()');c.fireDelay(50);
    assert.deepEqual(word(c),['CATZ','listed','✓ Valid here']);
    c.run('customWords=[];rebuildWithCustom()');c.fireDelay(50);
    assert.deepEqual(word(c),['CATZ','unlisted','✗ Not found here']);
    assert.equal(c.sent.some(m=>JSON.stringify(m).includes('CATZ')),false);
});
test('older connections use the same local result and long words keep their size class',()=>{
    const c=client();
    c.load(board(),'NET.mode="host";NET.myIndex=1;buildTrie(["CAT"]);dictFileLoaded=true');
    c.run('hostOnData({type:"sel",ids:[0,1,2]})');
    assert.deepEqual(word(c),['CAT','listed','✓ Valid here']);
    c.run('hostOnData({type:"sel",ids:Array.from({length:20},(_,i)=>i)})');
    assert.equal(word(c)[1],'unlisted very-long');
    assert.deepEqual(c.sent,[]);
});
