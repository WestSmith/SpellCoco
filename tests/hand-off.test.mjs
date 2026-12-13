import test from 'node:test';
import assert from 'node:assert/strict';
import { client, state, plain } from './helpers.mjs';

// Each tab is one seat. A state update can arrive in the middle of a gesture.
function seat(mine=0) {
    const s={...state(),id:'FELINE42'};
    const c=client();
    c.ctx.mine=mine;
    c.load(s,`Object.assign(NET,{mode:"host",async:true,transport:"relay",ws:{readyState:1},
        seat:mine,myIndex:mine,rev:7,connected:true,oppPresent:true,code:"ROOMTEST",gameCode:"ROOMTEST",
        caps:{point:true,livesel:true}})`);
    const grid=c.els.get('grid');
    c.doc.elementFromPoint=x=>grid.children[x];
    function fire(type,tile,pointerId=1,isPrimary=true){
        for(const f of grid.listeners['pointer'+type])
            f({clientX:tile,clientY:0,isPrimary,pointerId,button:0,preventDefault(){}});
    }
    let rev=7;
    function push(patch){
        c.ctx.packet={type:'__a',op:'state',state:{...s,...patch},rev:++rev};
        c.run('asyncOnMessage(packet)');
    }
    c.sent.length=0;
    return {c,s,fire,push,selected:()=>plain(c.run('game.selection')),points:()=>c.sent.filter(m=>m.type==='point')};
}

test('a second finger cannot add letters or release the first finger’s drag',()=>{
    const {fire,selected}=seat();
    fire('down',1);
    for(const p of [false,true]){
        fire('down',2,2,p);fire('move',2,2,p);
        fire('leave',2,2,p);fire('cancel',2,2,p);fire('up',2,2,p);
    }
    assert.deepEqual(selected(),[1]);
    fire('move',6);fire('up',6);fire('move',7);
    assert.deepEqual(selected(),[1,6]);
});
test('a held finger cannot extend the other player’s word after handoff',()=>{
    const {c,fire,push,selected}=seat();
    fire('down',1);
    push({turnIndex:1});
    c.run('asyncOnData({type:"livesel",r:1,t:1,ids:[7]})');
    const before=c.sent.length;
    fire('move',8);fire('up',8);
    assert.deepEqual(selected(),[7]);
    assert.equal(c.sent.length,before);
});
test('a drag survives a clock tick but ends on a different board',()=>{
    const {s,fire,push,selected}=seat();
    fire('down',1);
    push({timeLeft:30,cocoTimerActive:true});
    fire('move',6);
    assert.deepEqual(selected(),[1,6]);
    s.tiles[14].char='L';
    push({sel:[1,6]});fire('move',7);
    assert.deepEqual(selected(),[1,6]);
});
test('a watcher can point through clock ticks, using the latest revision, until the board changes',()=>{
    const {c,s,fire,push,points}=seat(1);
    c.run('asyncOnData({type:"pointing",enabled:true});Pointing.toggle({detail:1})');
    const say=()=>c.els.get('point-live').textContent;
    s.cocoTimerActive=true;
    fire('down',7);fire('move',8);fire('up',7);
    assert.equal(points().length,0,'dragging back to the start is not a tap');
    fire('down',7);push({timeLeft:29});assert.match(say(),/Choose/);
    fire('up',7);assert.match(say(),/pointed/);
    assert.deepEqual(points().map(m=>[m.id,m.rev]),[[7,8]]);
    push({timeLeft:28});assert.match(say(),/pointed/);
    s.tiles[0].char='T';push({timeLeft:27});assert.equal(say(),'');
});
test('switch instructions wait for the room to confirm a move and handle an offline player',()=>{
    const {c}=seat();
    const note=()=>c.els.get('room-switch-note').textContent;
    c.run('RoomTools.open()');assert.match(note(),/close this tab/);
    c.run('const attempt=NET.sendMove(game.serialize(),true)');
    assert.match(note(),/until your move saves/);
    c.run('asyncOnMessage({op:"moveok",q:attempt.q-1,rev:8})');
    assert.doesNotMatch(note(),/close this tab/);
    c.run('asyncOnMessage({op:"moveok",q:attempt.q,rev:9})');
    assert.match(note(),/close this tab/);
    c.run('NET.connected=false;updateNetDots()');assert.match(note(),/reconnect/);
    c.run('NET.connected=true;NET.pendingStart={};updateNetDots()');
    assert.match(note(),/until the room saves/);
});
