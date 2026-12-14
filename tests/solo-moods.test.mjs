import assert from 'node:assert/strict';
import test from 'node:test';
import {client, state, plain} from './helpers.mjs';

const moods=['sleepy','cozy','playful','zoomies'];
const save='spellcoco.save';
function setup(mood,seat=0){
    const s=state(seat);
    s.id='SOLOMOODTEST0001';
    s.startIndex=seat;
    Object.assign(s.players[seat],{name:'Coco',mood,isCoco:true});
    const c=client();
    c.ctx.mood=mood;
    c.load(s,'NET.mode="local";CONFIG.solo={active:true,mood};buildTrie(["ZEE","ZZEEEEEE"]);Math.random=()=>0.1');
    return c;
}
function resume(raw){
    const c=client();
    c.saved.set(save,raw);
    c.run('NET.mode="local";buildTrie(["ZEE","ZZEEEEEE"]);Math.random=()=>0.1;resumeSavedGame()');
    return c;
}
function step(c){
    const timers=c.run('game._aiTimers');
    assert(timers?.size,'Coco should have a pending action');
    c.fire([...timers][0]);
}
function finishTurn(c){
    for(let n=0;n<60 && c.run('game.currentPlayer.isCoco&&!game.over');n++)step(c);
    assert(!c.run('game.currentPlayer.isCoco&&!game.over'));
    assert.equal(c.run('game.turns.length'),1);
    assert.equal(c.sent.length,0);
}

test('Coco names, expressions and selected mood stay distinct',()=>{
    const c=client();
    assert.equal(c.run('SOLO.mood'),'cozy');
    assert.deepEqual(plain(c.run('Object.keys(COCO_MOODS)')),moods);
    assert.equal(c.run('new Set(Object.values(COCO_FACES)).size'),4);
    for(const mood of moods){
        c.ctx.mood=mood;
        c.run('pickMood(mood)');
        assert.equal(c.run('SOLO.mood'),mood);
        for(const key of moods)assert.equal(c.doc.getElementById('mood-'+key).getAttribute('aria-pressed'),String(key===mood));
        assert.match(c.doc.getElementById('mood-description').textContent,new RegExp(mood,'i'));
        assert.match(c.run('cocoFace(mood)'),new RegExp(mood+' mood','i'));
        assert.equal(c.run('currentSettings().solo.moodVersion'),2);
    }
});

test('Cozy prefers six or fewer letters, uses a score fraction, and can play a sparse board',()=>{
    const c=client();
    const profile=plain(c.run('COCO_MOODS.cozy'));
    assert.deepEqual([profile.lo,profile.hi,profile.maxLen],[.45,.68,6]);
    c.ctx.pool=[['AT',3],['CAT',18],['PARK',27],['GARDEN',40],['PLAYFUL',100]].map(([word,score])=>({word,score}));
    assert.equal(c.run('Math.random=()=>0;cocoChooseWord(pool,"cozy").word'),'CAT');
    assert.equal(c.run('Math.random=()=>0.999;cocoChooseWord(pool,"cozy").word'),'PARK');
    assert.equal(c.run('cocoChooseWord(pool.slice(-1),"cozy").word'),'PLAYFUL');
    assert.equal(c.run('cocoChooseWord([],"cozy")'),null);
    assert.equal(c.run('COCO_SWAP.cozy'),null);
    assert.deepEqual(plain(c.run('COCO_SWAP.playful')),{chance:.45,gain:12,reserve:2});
    assert.deepEqual(plain(c.run('COCO_PACE.playful')),plain(c.run('COCO_PACE.cozy')));
});

for(const mood of moods)for(const seat of [0,1]){
    test(mood+' in seat '+seat+' persists, plays once, and keeps its mood on rematch',()=>{
        const c=setup(mood,seat);
        c.run('saveGameState()');
        const raw=c.saved.get(save);
        assert.equal(JSON.parse(raw).config.solo.moodVersion,2);
        const d=resume(raw);
        assert.equal(d.run('game._saveCopy'),raw);
        assert.equal(d.run('CONFIG.solo.mood'),mood);
        assert.equal(d.run('game.currentPlayer.mood'),mood);
        finishTurn(d);
        const actions=plain(d.run('game.lastTurn.steps.map(x=>x.k)'));
        const buys=['playful','zoomies'].includes(mood);
        assert.equal(actions.includes('swap'),buys);
        assert.equal(actions.includes('pass'),!buys);
        assert.equal(d.run('game.players.find(p=>p.isCoco).gems'),buys?5:8);
        d.run('startRematch()');
        assert.equal(d.run('game.players.find(p=>p.isCoco).mood'),mood);
        assert.equal(d.run('CONFIG.solo.mood'),mood);
        assert.equal(d.run('game.turns.length'),0);
    });
}

for(const mood of ['playful','zoomies']){
    test(mood+' reload after a paid swap cannot buy another one, including a second reload',()=>{
        const c=setup(mood);
        step(c);step(c);
        assert.equal(c.run('game.currentPlayer.gems'),5);
        const event=JSON.parse(c.saved.get(save));
        assert.deepEqual(event.state.tl.steps.map(x=>x.k),['swap']);
        assert.equal(event.state.players[0].abilityLog[1].swaps,1);
        // ZEE is playable on the altered board. A second purchase would unlock ZZEEEEEE.
        const d=resume(JSON.stringify(event));
        step(d);step(d);
        assert.equal(d.run('game.currentPlayer.gems'),5);
        d.run('saveGameState()');
        const e=resume(d.saved.get(save));
        finishTurn(e);
        assert.equal(e.run('game.lastTurn.steps.filter(x=>x.k==="swap").length'),1);
        assert.equal(e.run('game.players[0].wordsPlayed[0].word'),'ZEE');
        assert.equal(e.run('game.players[0].abilityLog[1].gemsSpent'),3);
        assert.equal(e.run('game.players[0].gems'),5);
    });
}

test('unversioned Cozy matches and pinned setups keep their strategy, recent settings follow the name',()=>{
    const c=setup('cozy');c.run('saveGameState()');
    const old=JSON.parse(c.saved.get(save));
    delete old.config.solo.moodVersion;
    const raw=JSON.stringify(old);
    const d=resume(raw);
    assert.equal(d.saved.get(save),raw);
    assert.equal(d.run('game.currentPlayer.mood'), 'playful');
    assert.equal(d.run('CONFIG.solo.mood'), 'playful');
    assert.equal(d.run('savedSoloMood({mood:"cozy"})'),'playful');
    assert.equal(d.run('savedSoloMood({mood:"cozy",moodVersion:2})'),'cozy');
    d.doc.getElementById('cfg-coco-enabled').dispatchEvent=()=>{};
    d.run('restoreSettings({solo:{you:"Guest",guest:"Ari",mood:"cozy"}})');
    assert.equal(d.run('SOLO.mood'),'cozy');
    assert.equal(d.run('SOLO.guest'),'Ari');
    finishTurn(d);
    assert.equal(d.run('game.players[0].gems'),5);
    d.run('startRematch()');
    assert.equal(d.run('game.players.find(p=>p.isCoco).mood'),'playful');
    assert.equal(JSON.parse(d.saved.get(save)).config.solo.mood,'playful');
});

test('malformed mood names cannot select a prototype entry or stall the opponent',()=>{
    const c=setup('cozy');c.run('saveGameState()');
    for(const key of [null,{},['zoomies'],'constructor','toString','__proto__','',false,'meow']){
        c.ctx.key=key;
        assert.equal(c.run('isCocoMood(key)'),false);
        assert.equal(c.run('sanitizeConfig({solo:{active:true,mood:key}}).solo.mood'),'cozy');
        assert.equal(c.run('pickMood("sleepy");pickMood(key);SOLO.mood'),'sleepy');
        const bad=JSON.parse(c.saved.get(save));
        bad.config.solo.mood=bad.state.players[0].mood=key;
        const d=resume(JSON.stringify(bad));
        assert.equal(d.run('game.currentPlayer.mood'),'cozy');
        finishTurn(d);
        assert.equal(d.run('game.players[0].gems'),8);
    }
});

test('a later save still owns the slot after a legacy match is opened',()=>{
    const c=setup('cozy');c.run('saveGameState()');
    const data=JSON.parse(c.saved.get(save));delete data.config.solo.moodVersion;
    const d=resume(JSON.stringify(data));
    const later=JSON.stringify({...data,ts:data.ts+1});
    d.saved.set(save,later);
    d.run('saveGameState()');
    assert(d.run('game._staleSave'));
    assert.equal(d.saved.get(save),later);
});

test('a damaged setting still uses the saved version when recovering the mood from Coco',()=>{
    const c=setup('cozy');c.run('saveGameState()');
    const data=JSON.parse(c.saved.get(save));
    delete data.config.solo.mood;
    assert.equal(resume(JSON.stringify(data)).run('game.currentPlayer.mood'),'cozy');
    delete data.config.solo.moodVersion;
    assert.equal(resume(JSON.stringify(data)).run('game.currentPlayer.mood'),'playful');
});

test('the default solo name uses your turn, without changing named matches',()=>{
    const c=setup('cozy');
    assert.equal(c.run('game.players[1].name="You";soloYou(game.players[1])'),true);
    c.run('game.lastTurn={by:1,steps:[]};game.updateReplayButton()');
    assert.equal(c.doc.getElementById('btn-replay').textContent,'Replay your turn');
    c.run('game.players[1].name="Ari";game.updateReplayButton()');
    assert.equal(c.doc.getElementById('btn-replay').textContent,"Replay Ari's turn");
    assert.equal(c.run('NET.mode="host";game.players[1].name="You";soloYou(game.players[1])'),false);
});

test('a solo joke still plays locally and never enters the multiplayer send path',()=>{
    const c=setup('playful');
    c.run('personalityDraw=()=>0;window.lines=[];cocoSpeak=line=>window.lines.push(line)');
    finishTurn(c);
    assert.equal(c.run('game._cocoChatter'),1);
    assert.equal(c.run('window.lines.length'),0);
    step(c);
    assert.equal(c.run('window.lines.length'),1);
    assert.equal(c.sent.length,0);
});
