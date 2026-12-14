import test from 'node:test';
import assert from 'node:assert/strict';
import {client,state,plain} from './helpers.mjs';

function board() {
    const c=client(), s=state(0,4);
    s.tiles=Array.from('TOLDSQUINTHOZZCSNREDFLENO',(char,i)=>({
        char,gem:[1,3,5,8,9,11,14,17,20].includes(i),mult:i===6?'DL':i===12?'2W':null
    }));
    c.load(s,'buildTrie(["QUIZZER","QUIZZED"]);CONFIG.longWordMode="keith";CONFIG.longWordTiers=LW_PRESETS.keith.tiers;CONFIG.longWordStack=false');
    c.els.get('coco-lounge').offsetParent={};
    c.els.get('grid').childElementCount=25;
    c.run('clock=50000;Date.now=()=>clock;personalityDraw=()=>0;window._lastPersonalityAt=24999;');
    return c;
}
test('a visible-board 87-point favourite queues one joke after the merged score',()=>{
    const c=board();
    // A peer receives the same line and timing only in a networked match.
    c.run('NET.mode="host";NET.myIndex=game.turnIndex');
    c.run('[5,6,7,12,13,18,17].forEach(i=>game.handleTileClick(i));game.submitWord()');
    assert.equal(c.run('game.players[0].score'),87);
    assert.match(c.run('COCO_SAY.q[0].lines[0]'),/QUIZZER/);
    const lines=c.sent.filter(m=>m.bubble);
    assert.equal(lines.length,1);assert.match(lines[0].bubble,/couch/);
    assert.equal(c.run('cocoReactionFor(game.players[0],{word:"QUIZZER",score:87},game)'),null);
    c.fireDelay(lines[0].bubbleDelay);
    assert.equal(c.run('COCO_SAY.q.at(-1).solo'),true);
    assert.equal(c.run('COCO_SAY.q.at(-1).lines[0]'),lines[0].bubble);
});
test('95 and 100 beat the cooldown; score messages do not restart it',()=>{
    const c=board();c.run('cocoSpeak("Hello");clock+=24999;Math.random=()=>0');
    const react=n=>c.run(`cocoReactionFor(game.players[0],{word:"QUIZZER",score:${n}},game)`);
    assert.equal(react(89),null);assert.match(react(95),/Ninety/);assert.match(react(100),/100/);
    c.run('clock++;cocoSay("Score",false)');
    assert.match(react(87),/couch/);
});
test('cosmetic draws never consume deal randomness, cap chatter at two across reloads, respect odds',()=>{
    const c=board();c.run('Math.random=()=>{throw Error("board randomness")};personalityDraw=()=>0.45');
    const react=()=>c.run('cocoReactionFor(game.players[0],{word:"QUIZZER",score:87},game)');
    assert.equal(react(),null);
    c.run('game.players[0].name="constructor";personalityDraw=()=>0.05');assert.equal(react(),null);
    c.run('personalityDraw=()=>0.049');assert.ok(react());assert.ok(react());
    c.run('game=Game.fromState(game.serialize())');assert.equal(react(),null);
});
test('first letter and incomplete words stay neutral, with no completion advice',()=>{
    const c=board();
    c.run('game.handleTileClick(5)');
    assert.equal(c.els.get('word-display').className,'');
    assert.equal(c.els.get('score-preview').innerHTML,'');
    c.run('game.handleTileClick(6)');
    assert.match(c.els.get('score-preview').innerHTML,/add-word-btn/);
    assert.doesNotMatch(c.els.get('score-preview').innerHTML,/invalid|dictionary|QUIZZER|QUIZZED/i);
    c.run('[7,12,13,18,17].forEach(i=>game.handleTileClick(i))');
    assert.match(c.els.get('score-preview').innerHTML,/87 points/);
});
test('a zero-detail click from a touch does not repeat pointerdown; assistive input remains active',()=>{
    const c=board(),grid=c.els.get('grid'), button=grid.children[1];
    c.doc.elementFromPoint=()=>button;
    const tap=()=>{
        for (const f of grid.listeners.pointerdown) f({pointerType:'touch',isPrimary:true,preventDefault(){}});
        for (const f of grid.listeners.click) f({target:button,pointerType:'touch',detail:0});
    };
    tap();assert.deepEqual(plain(c.run('game.selection')),[1]);
    tap();assert.deepEqual(plain(c.run('game.selection')),[]);
    for (const f of grid.listeners.click) f({target:button,detail:0});
    assert.deepEqual(plain(c.run('game.selection')),[1]);
});
