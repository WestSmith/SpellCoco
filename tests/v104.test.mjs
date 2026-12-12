import test from 'node:test';
import assert from 'node:assert/strict';
import {client,state} from './helpers.mjs';

test('Home puts a turn ahead of newer waiting and completed rooms',()=>{
    const c=client();
    c.saved.set('spellcoco.games',JSON.stringify({
        DONE:{t:900,turn:'over',opp:'C'},
        WAIT:{t:600,turn:'them',opp:'A'},
        PLAY:{t:400,turn:'me',opp:'B'}
    }));
    c.run('renderMyGames()');
    const markup=c.els.get('my-games').innerHTML;
    assert.ok(markup.indexOf('PLAY')<markup.indexOf('<details>'));
    assert.ok(markup.indexOf('WAIT')<markup.indexOf('DONE'));
    assert.match(markup,/YOUR TURN/);
});
test('online launch, game over and rematch preserve the local slot and paid swap receipt',()=>{
    const c=client();
    c.load({...state(),id:'single01'},'NET.mode="local"');
    c.run('game.swapTargetId=1;game.performSwap("N")');
    const saved=c.saved.get('spellcoco.save'),guard=c.saved.get('spellcoco.undo.v1');
    assert.ok(guard&&saved);
    c.run('NET.async=true;NET.mode="host";NET.seat=NET.myIndex=0;NET.code=NET.gameCode="FRIEND";NET.myName="Ari";NET.oppName="Bea";NET.connected=true;launchGame();game.endGame();startRematch()');
    assert.equal(c.saved.get('spellcoco.save'),saved);assert.equal(c.saved.get('spellcoco.undo.v1'),guard);
});
test('a malformed old save is left available for recovery',()=>{
    const c=client(), bad=JSON.stringify({state:{players:[]},config:{}});
    c.saved.set('spellcoco.save',bad);
    c.run('checkSavedGame();resumeSavedGame()');
    assert.equal(c.saved.get('spellcoco.save'),bad);
});
test('a pinned configuration can restore non-default settings without touching the game RNG',()=>{
    const c=client();c.run('Math.random=()=>{throw Error("deal changed")};document.getElementById("cfg-start-gems").value=7;saveSettings()');
    const cfg=JSON.parse(c.saved.get('spellcoco.settings'));
    c.ctx.input=cfg;
    c.run('document.getElementById("cfg-start-gems").value=1;restoreSettings(input)');
    assert.equal(c.els.get('cfg-start-gems').value,7);
});

test('status peek returns just the active seat and finish flag in addition to the legacy roster',async()=>{
    const {room,socket}=await import('./helpers.mjs');
    const {r}=room(state(1)),ws=socket(null,null);
    await r.onMessage(ws,JSON.stringify({type:'__a',op:'peek'}));
    const old=ws.messages.pop();
    assert.deepEqual(Object.keys(old).sort(),['full','names','op','type']);
    await r.onMessage(ws,JSON.stringify({type:'__a',op:'peek',status:true}));
    assert.deepEqual(ws.messages.pop(),{...old,active:1,over:false});
    assert.equal(ws.deserializeAttachment().seat,null);
});
