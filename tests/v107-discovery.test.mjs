import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { client, plain, state } from './helpers.mjs';

const base=readFileSync(new URL('../dictionary.txt',import.meta.url),'utf8');
const extras=readFileSync(new URL('../custom_words.txt',import.meta.url),'utf8');
const answer=hit=>hit?.frames.map(f=>f.board[3*hit.square]).join('');
const only=target=>word=>word===target;
function lab(){
    const c=client();
    Object.assign(c.ctx,{base,extras,clock:1800000000000});
    c.run('Date.now=()=>clock;customWords=parseWordList(extras,15);processDictionaryText(base)');
    c.fireDelay(50);
    assert(c.run('dictFileLoaded && trieBuilt && baseWordCount>190000'));
    return {...c,P:c.run('Picks')};
}

// Replay the collection's original deals in the shipped engine. CAT uses the
// study's upper-half strategy, and the other five take the highest-scoring path.
function deal(c,index,mixed=false){
    const next=x=>{x^=x<<13;x^=x>>>17;x^=x<<5;return x>>>0};
    let seed=next(0x512bc07d^Math.imul(index+1,0x9747b28c)), policy=next(seed^0x78032f2a);
    c.ctx.draw=()=> (seed=next(seed))/4294967296;
    c.ctx.opts={names:['Ari','Bea'],startIndex:index%2};
    let g=c.run('Math.random=draw; CONFIG=sanitizeConfig({}); game=new Game(opts)');
    for(let i=0;i<10;i++){
        assert.equal(c.P.discovery(g,()=>assert.fail('live dictionary probe')),null);
        const words=c.run('findWordCandidates(game.tiles)');
        const roll=(policy=next(policy))/4294967296;
        const move=mixed ? words[Math.floor(words.length*(.5+.5*roll))] : words.at(-1);
        for(const id of move.ids)g.handleTileClick(id);
        c.ctx.clock+=30000;g.submitWord();
        if(i===4){c.load(plain(g.serialize()));g=c.run('game')}
    }
    return g;
}

test('all six real discoveries survive the midgame reload, the final state and a second replay',()=>{
    const c=lab();
    const episodes=[[349,8,'CAT'],[3894,18,'PAW'],[851,12,'HUG'],[11549,17,'STAR'],[8571,12,'HOME'],[76962,16,'COCO']];
    const gentle=new Set(episodes.map(e=>e[2]));
    const collection=plain(c.run('Paw.collection()'));
    assert.equal(collection.length,episodes.length);
    for(const [seed,square,word] of episodes){
        const g=deal(c,seed,word==='CAT'), before=plain(g.serialize());
        const get=g=>plain(c.P.discovery(g,w=>gentle.has(w)));
        const hit=get(g);
        assert.equal(answer(hit),word);
        assert.equal(hit.square,square);
        // Replay snapshots, including their scoring table, must come from
        // those six deals. The PAW game also spells TEN on an earlier turn.
        assert.deepEqual(collection.shift(),hit);
        const chosen=plain(c.run('Paw.find(game)'));
        assert.deepEqual(chosen,hit);
        assert.deepEqual(get(before),hit);
        assert.deepEqual(plain(g.serialize()),before);
        c.load(before);
        assert.deepEqual(get(c.run('game')),hit);
        assert.deepEqual(Object.keys(hit).sort(),['bonus','frames','square']);
        for(const [i,f] of hit.frames.entries()){
            assert.deepEqual(Object.keys(f).sort(),['board','by','gems','ids','name','round','score','word']);
            assert(f.ids.includes(square));
            assert.deepEqual(plain(c.P.score(f.board,f.ids,hit.bonus)),{word:f.word,score:f.score,gems:f.gems});
            if(i)assert.notEqual(f.by,hit.frames[i-1].by);
        }
    }
});

// A controlled test board exercises rare boundaries with real adjacent words,
// refills, bonus calculations and turn logs. Only this test chooses the draws.
function run(c,{letters='STARLIGHTS',left='AAAAAAAAAA',order=[0,1],skip=-1,swap=-1,submitStar=false,bonus=false}={}){
    const s=state();s.id='test107';
    s.tiles=[...left[0]+letters[0]+'ERSSTARLGCWEMQTAEONULDV'].map((char,i)=>({char,gem:i<9,mult:null}));
    c.load(s,'CONFIG=sanitizeConfig({enabledMults:{DL:false,TL:false,"2W":false,"3W":false}})');
    if(bonus)c.run('CONFIG.longWordStack=true;CONFIG.longWordTiers=[{len:2,bonus:3},{len:2,bonus:4}]');
    const g=c.run('game');
    for(let i=0;i<10;i++){
        c.ctx.clock+=30000;
        if(i===skip){g.logStep({k:'timeout'});g.endTurn();continue}
        if(i===swap){
            g.useAbility('swap');g.handleTileClick(20);c.ctx.clock+=500;g.performSwap('X');
            assert(g.applyUndoSwap());
        }
        const pair=[left[i+1]||'A',letters[i+1]||'E'];
        c.ctx.draws=order.map(j=>c.run('(LETTER_BAG.indexOf("'+pair[j]+'")+.25)/LETTER_BAG.length'));
        c.run('Math.random=()=>draws.shift()??.317');
        for(const id of i===9 && submitStar ? [5,6,7,8] : order)g.handleTileClick(id);
        assert(g.calculateCurrentScore().isValid);g.submitWord();
    }
    assert(g.over);return plain(g.serialize());
}

test('longest span wins, shorter suffixes remain eligible and custom scoring survives',()=>{
    const c=lab(),g=run(c,{bonus:true});
    const hit=c.P.discovery(g);
    assert.equal(answer(hit),'STARLIGHTS');
    assert.equal(hit.frames.length,10);
    assert.equal(hit.bonus[2],7);
    assert.equal(hit.frames[0].score,10);
    assert.equal(answer(c.P.discovery(g,only('LIGHTS'))),'LIGHTS');
    assert.equal(c.P.discovery(g,only('AS')),null);
    assert.equal(c.P.discovery(g,()=>false),null);
    c.run('CONFIG=sanitizeConfig({})');
    assert.equal(c.P.discovery(g),null,'different scoring rules cannot reproduce the logged plays');
});

test('ties pick the earliest span and first reading-order square even if the path runs backwards',()=>{
    const c=lab(),g=run(c,{left:'SEASEASEAS',letters:'ANTANTANTA',order:[1,0]});
    const hit=c.P.discovery(g,w=>w==='SEA'||w==='ANT');
    assert.deepEqual([answer(hit),hit.square,hit.frames[0].round],['SEA',0,1]);
    assert.deepEqual(plain(hit.frames.map(f=>f.word)),['AS','NE','TA']);
    assert.equal(c.P.discovery(g,only('ANT')).square,1);
});

test('no links across a same-letter refill, undone swap, board change or timeout',()=>{
    const c=lab(), star=g=>c.P.discovery(g,only('STAR'));
    const repeated=run(c,{letters:'BALLSTARAS'});
    assert.equal(c.P.discovery(repeated,only('BALL')),null);
    assert.equal(answer(star(repeated)),'STAR');
    assert.equal(star(run(c,{swap:2})),null);
    assert.equal(star(run(c,{skip:2})),null);
    assert.equal(answer(star(run(c,{skip:9}))),'STAR');
    for(const k of ['shuffle','zoomies']){
        const g=run(c),t=g.turns[1];t.steps.unshift({k,b:t.start});
        assert.equal(star(g),null);
    }
    assert.equal(star(run(c,{submitStar:true})),null,'a submission anywhere, even later, disqualifies the answer');
});

test('older, partial, inconsistent and unverified endings fail before any candidate reaches a filter',()=>{
    const c=lab(), original=run(c);
    const check=g=>c.P.discovery(g,()=>assert.fail('unproven answer'));
    for(const value of [null,{},false,{over:true}])assert.equal(check(value),null);
    for(const change of [
        g=>g.over=false,g=>g.over='true',g=>g._dead=true,g=>g._staleSave=true,
        g=>delete g.id,g=>g.round--,g=>g.turnIndex^=1,g=>g.startIndex=3,
        g=>delete g.turns,g=>g.turns.shift(),g=>g.turns.pop(),g=>g.turns[4]=null,
        g=>g.turns[5]=g.turns[3],g=>g.turns[9].round--,g=>g.turns[4].by^=1,
        g=>delete g.lastTurn,g=>g.lastTurn=g.turns[7],g=>g.lastTurn.steps[0].ids.push(1),g=>g.tiles[23].char='P',
        g=>g.turns[8].steps=[],g=>g.turns[8].start='X'+g.turns[8].start.slice(1),
        g=>g.turns[7].steps.unshift({k:'undo',id:8,from:'R',to:'R',b:g.turns[7].start}),
        g=>g.turns[6].steps.at(-1).b='Z..'.repeat(25),
        g=>g.turns[1].steps.at(-1).ids=[1,1],g=>g.turns[2].steps.at(-1).ids=[0,24],
        g=>g.turns[3].steps.at(-1).gems++,g=>g.turns[4].steps.at(-1).score++,
        g=>g.players[1].wordsPlayed.pop(),g=>g.players[0].wordsPlayed[0].word='CAT',
        g=>g.players[0].wordsPlayed[0].tiles[1].char='Z',g=>g.players[1].score++,
        g=>g.players[0].wordsPlayed[0].longBonus++,g=>g.players[0].totalGems++,g=>g.players[0].gemBonus++
    ]){
        const g=structuredClone(original);change(g);
        assert.equal(check(g),null,String(change));
    }
});

test('a filter cannot authorize private words or expose metadata, scores, storage or gameplay randomness',()=>{
    const c=lab(), g=run(c);
    const valid=only('STAR');
    const before=plain(g),storage=[...c.saved],sent=plain(c.sent);
    c.run('Math.random=findBestWord=findBestWordWithSwap=()=>{throw Error("unexpected solver or draw")}');
    const hit=c.P.discovery(g,valid);
    assert.equal(answer(hit),'STAR');
    hit.frames[0].ids.pop();hit.bonus[2]=500;
    assert.deepEqual(g,before);assert.deepEqual([...c.saved],storage);assert.deepEqual(plain(c.sent),sent);
    for(const flag of ['dictFileLoaded=false','trieBuilt=false','privateBase=true']){
        c.run(flag);assert.equal(c.P.discovery(g,valid),null);
        c.run('dictFileLoaded=trieBuilt=true;privateBase=false');
    }
    for(const word of ['STAR','AT']){
        c.ctx.testWord=word;
        c.run('trie.remove(testWord,WordEngine.BASE);trie.insert(testWord,WordEngine.EXTRA);localCustomWords.push(testWord)');
        assert(c.run('isValidWord(testWord)'));
        assert.equal(c.P.discovery(g,valid),null,'exclude personal answers and private-only played words');
        c.run('trie.insert(testWord,WordEngine.BASE)');
    }
});
