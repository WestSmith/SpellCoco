import test from 'node:test';
import assert from 'node:assert/strict';
import {room,state,client,plain} from './helpers.mjs';

const send=(h,seat,m)=>h.r.onMessage(h.sockets[seat],JSON.stringify({type:'__a',...m}));
const resolve=(h,seat,op)=>h.sockets[seat].messages.findLast(m=>m.op===op);
const setup=async (capable=true)=>{
    const s=state();s.id='ABCD0123';
    const h=room(s);
    h.db.set('seats',[]);
    for(const seat of [0,1])await send(h,seat,{op:'hello',name:seat?'Bea':'Ari',dev:'d'+seat,bond:seat||capable?1:undefined});
    return h;
};
const entry=()=>({word:'RAIN',score:8,round:1,
    best:{word:'TRAIN',score:14,ids:[0,1,2,3,4]},swapBest:{word:'STRAIN',score:24,from:'X',to:'S'}});
function first(){
    const s=state(1);s.id='ABCD0123';s.players[0].wordsPlayed=[entry()];return s;
}
const row=s=>s.players[0].wordsPlayed[0];
function hidden(s){
    assert.equal(JSON.stringify(s).includes('TRAIN'),false,'an unplayed solution escaped in a live packet');
    const w=row(s);
    assert.equal(w.best,null);assert.equal(w.swapBest,null);
    assert.equal(w.bestScore,14);assert.equal(w.swapScore,24);
}

test('a live move, reconnect and rejection expose points only. The recap restores both paths once',async()=>{
    const h=await setup();
    await send(h,0,{op:'move',state:first(),q:1});
    const live=resolve(h,1,'state').state;
    hidden(live);
    assert.deepEqual(row(h.db.get('game')),entry(),'projection must not change storage');
    await send(h,0,{op:'hello',name:'Ari',dev:'d0',bond:1});
    hidden(resolve(h,0,'welcome').state);
    await send(h,0,{op:'move',state:live,q:2});
    hidden(resolve(h,0,'reject').state);
    await send(h,1,{op:'move',state:live,q:3});
    hidden(resolve(h,0,'state').state);
    const next=structuredClone(live);
    next.over=true;
    await send(h,1,{op:'move',state:next,q:4});
    for(const s of [resolve(h,0,'state').state,resolve(h,1,'moveok').state,h.db.get('game')]){
        assert.equal(s.over,true);
        assert.deepEqual(row(s),entry());
    }
});
test('a cached client cannot forward a private solver suggestion even after the game',async()=>{
    const h=await setup(false);
    await send(h,0,{op:'move',state:first(),q:1});
    const live=resolve(h,1,'state').state;
    hidden(live);
    await send(h,1,{op:'move',state:{...live,over:true},q:2});
    hidden(resolve(h,0,'state').state);
});
test('scores survive sanitization and client display never creates a placeholder word',()=>{
    const c=client();c.ctx.data={word:'RAIN',round:1,score:8,bestScore:14,swapScore:24};
    const w=plain(c.run('cleanPlayedWord(data)'));
    assert.equal(w.bestScore,14);assert.equal(w.swapScore,24);
    assert.equal(w.best,null);assert.equal(w.swapBest,null);
    assert.equal(c.run('cleanPlayedWord({...data,swapScore:"<script>"}).swapScore'),undefined);
});
test('no carrying an old solution onto a different word or rematch',async()=>{
    const h=await setup();
    await send(h,0,{op:'move',state:first(),q:1});
    const s=resolve(h,1,'state').state;
    row(s).word='LINE';
    await send(h,1,{op:'move',state:{...s,over:true},q:2});
    assert.equal(JSON.stringify(resolve(h,0,'state').state).includes('TRAIN'),false);
    const rematch={...state(),id:'REPLAY01'};
    await send(h,0,{op:'newgame',state:rematch,q:3});
    assert.deepEqual(h.db.get('game'),rematch);
});

test('a different path for the same word returns only after the matching game finishes',()=>{
    const c=client(),s=first();
    s.players[0].wordsPlayed[0].best={word:'RAIN',score:17,ids:[1,2,7,8]};
    c.ctx.full=structuredClone(s);
    const projected=plain(c.run('livePacket({state:full}).state'));
    assert.deepEqual(row(projected).best,{word:'RAIN',score:17});
    assert.deepEqual(c.ctx.full,s);
    c.load(projected);
    c.run('full.over=true;revealSolutions(full)');
    assert.equal(c.run('game.players[0].wordsPlayed[0].best.ids'),undefined);
    c.run('game.over=true;revealSolutions({...full,id:"OTHER"})');
    assert.equal(c.run('game.players[0].wordsPlayed[0].best.ids'),undefined);
    c.run('revealSolutions(full)');
    assert.deepEqual(plain(c.run('game.players[0].wordsPlayed[0].best')),row(s).best);
    assert.deepEqual(plain(c.run('game.players[0].wordsPlayed[0].swapBest')),row(s).swapBest);
});

test('an unmodified cached move cannot drop an earlier accepted public path',async()=>{
    const h=await setup();
    await send(h,0,{op:'move',state:first(),q:1});
    await send(h,1,{op:'hello',name:'Bea',dev:'d1'});
    const s=resolve(h,1,'welcome').state;
    hidden(s);
    delete row(s).bestScore;delete row(s).swapScore;
    s.turnIndex=0;
    await send(h,1,{op:'move',state:s,q:2});
    hidden(resolve(h,0,'state').state);
    await send(h,0,{op:'move',state:{...s,over:true},q:3});
    assert.deepEqual(row(resolve(h,0,'moveok').state),entry());
    assert.deepEqual(row(resolve(h,1,'state').state),entry());
});
