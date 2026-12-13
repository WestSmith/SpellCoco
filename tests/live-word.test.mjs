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
test('visible and spoken prices stay together when costs change in a resumed game',()=>{
    const c=client();
    c.load(board());
    for(const price of [1,4,2,1]){
        c.run(`showPrice('btn-shuffle','Shuffle',${price});
            showCocoAction('btn-zoomies','zoomies','Zoomies',${price},'Reroll every letter');`);
        const unit=price===1?' treat':' treats';
        const key=c.els.get('btn-shuffle');
        assert.equal(key.getAttribute('aria-label'),'Shuffle '+price+unit);
        assert.match(key.innerHTML,new RegExp('<span class="cost">'+price+'<span'));
        assert.equal(c.els.get('zoomies-cost').textContent,String(price));
        assert.equal(c.els.get('zoomies-unit').textContent,unit);
        assert.equal(c.els.get('zoomies-desc').textContent,'Reroll every letter');
    }
});
test('Coco’s two moves explain the correct player’s shortfall without changing the price or the timer',()=>{
    const c=client();c.load(board());
    c.run('CONFIG.costs.zoomies=6;CONFIG.cocoAttackCost=5;game.currentPlayer.gems=3;game.nonActivePlayer.gems=4;game.updateUI()');
    const text=id=>c.els.get(id).textContent;
    assert.equal(text('zoomies-need'),'3 more treats needed');
    assert.equal(text('coco-attack-need'),'1 more treat needed');
    assert.equal(text('zoomies-cost'),'6');
    assert.equal(text('coco-attack-cost'),'5');
    c.run('game.currentPlayer.gems=6;game.cocoTimerActive=true;game.updateUI()');
    assert.equal(text('zoomies-need'),'');
    assert.equal(text('coco-attack-need'),'');
    assert.match(text('coco-attack-desc'),/timer is running/);
});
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

test('Submit keeps its name for automatic checks and stays separate from a word request',()=>{
    const c=client();
    c.load(board(),watch+`
        NET.myIndex=NET.seat=0;NET.connected=true;NET.transport="relay";NET.ws={readyState:1};
        buildTrie(["CAT"]);dictFileLoaded=true;document.getElementById("cfg-cloud-assist").checked=true;
    `);
    const sp=c.els.get('score-preview'),submit=c.els.get('btn-submit');
    c.run('game.handleTileClick(0);game.handleTileClick(1)');
    assert.match(sp.innerHTML.replace(/<[^>]+>/g,''),/Checks online on submit/);
    assert.match(sp.innerHTML,/Ask to add/);
    assert.doesNotMatch(sp.innerHTML,/if accepted/i);
    assert.equal(submit.innerText,'Submit');
    assert.match(submit.title,/automatically checks/);
    assert.match(submit.getAttribute('aria-label'),/CA.*immediately/);
    assert.equal(c.sent.some(m=>m.type==='wordreq'),false);
    c.run('game.handleTileClick(2)');
    assert.equal(submit.innerText,'Submit');
    assert.match(sp.innerHTML,/points/);
    assert.doesNotMatch(sp.innerHTML,/Ask to add/);
    c.run('navigator.onLine=false;game.handleTileClick(2)');
    assert.equal(submit.disabled,true);
    assert.equal(submit.innerText,'Submit');
    assert.doesNotMatch(submit.title,/online/);
});
test('a lookup reports progress in place and backtracking immediately replaces its message',async()=>{
    const c=client(()=>new Promise(()=>{}));
    c.load(board(),'buildTrie(["CAT"]);dictFileLoaded=true;document.getElementById("cfg-cloud-assist").checked=true');
    c.run('game.handleTileClick(0);game.handleTileClick(1)');
    const sp=c.els.get('score-preview'),submit=c.els.get('btn-submit');
    assert.match(sp.innerHTML,/Add word/);
    c.run('game.submitWord()');
    assert.match(sp.innerHTML,/Checking online/);
    assert.equal(submit.innerText,'Submit');
    assert.doesNotMatch(sp.innerHTML,/add-word-btn/);
    assert.equal(submit.disabled,true);
    c.run('game.handleTileClick(2)');
    assert.equal(submit.disabled,false);
    assert.equal(submit.innerText,'Submit');
    assert.match(sp.innerHTML,/points/);
    assert.equal(c.run('game.cloudPending'),false);
});

test('a negative answer stays on the current path and goes away when the player edits it',async()=>{
    let calls=0;
    const c=client(async()=>{calls++;return {status:404,ok:false}});
    c.load(board(),'buildTrie(["CAT"]);dictFileLoaded=true;document.getElementById("cfg-cloud-assist").checked=true');
    c.run('game.handleTileClick(0);game.handleTileClick(1)');
    const sp=c.els.get('score-preview');
    assert.equal(calls,0);
    c.run('game.submitWord()');await flush();
    assert.equal(calls,1);
    assert.match(sp.innerHTML,/Not found online/);
    assert.equal(c.run('game.turns.length'),0);
    c.run('game.handleTileClick(2);game.handleTileClick(2)');
    assert.match(sp.innerHTML.replace(/<[^>]+>/g,''),/Checks online on submit/);
    assert.equal(calls,1);
});

test('connectivity changes refresh Submit without looking up an unfinished spelling',()=>{
    const c=client(()=>assert.fail('connection changes must not check a word'));
    c.load(board(),'buildTrie(["CAT"]);dictFileLoaded=true;document.getElementById("cfg-cloud-assist").checked=true');
    c.run('game.handleTileClick(0);game.handleTileClick(1);navigator.onLine=false');
    c.events['window:offline'].forEach(f=>f());
    assert.equal(c.els.get('btn-submit').disabled,true);
    assert.match(c.els.get('score-preview').innerHTML,/Not found here/);
    c.run('navigator.onLine=true');
    c.events['window:online'].forEach(f=>f());
    assert.equal(c.els.get('btn-submit').disabled,false);
    assert.match(c.els.get('score-preview').innerHTML,/Checks online/);
});
