import test from 'node:test';
import assert from 'node:assert/strict';
import {client,copy,room,socket} from './helpers.mjs';

const send = (r,ws,m) => r.onMessage(ws, JSON.stringify({type:'__a', ...m}));
const watch = {op:'peek',watch:true};
const signal = {type:'__a',op:'rosterchange'};
function setup() {
    const h=room(), reader=socket(null,null);
    const [keith,shawn]=h.sockets;
    h.sockets.push(reader);
    return {...h,reader,keith,shawn};
}

test('only the rejoin lookup sees presence, without game, device, private pair data or writes',async()=>{
    const {r,db,reader,keith,shawn}=setup();
    for(const ws of [keith,shawn])ws.serializeAttachment({...r.info(ws),bond:{key:'private',mask:3}});
    const before=copy(db);
    for(const m of [{op:'peek'},{op:'peek',status:true},{op:'peek',watch:1},watch]){
        await send(r,reader,m);
        assert.deepEqual(reader.messages.pop(),{
            type:'__a',op:'roster',names:['Keith','Shawn'],full:true,
            ...(m.status?{active:0,over:false}:{}),...(m===watch?{connected:[true,true]}:{})
        });
    }
    assert.equal(r.info(reader).seat,null);
    assert.deepEqual(keith.messages,[]);assert.deepEqual(shawn.messages,[]);
    assert.deepEqual(db,before);
    await send(r,reader,{op:'newgame',state:db.get('game')});
    assert.equal(reader.messages.pop().reason,'no-seat');
    assert.deepEqual(db,before);
    r.drop(reader);
    assert.equal(r.info(keith).bond.key,'private');assert.equal(r.info(shawn).bond.key,'private');
});

test('presence follows the live seat cutoff, including auto-response timestamps during hibernation',async t=>{
    const {r,reader,keith,shawn,sockets}=setup();
    const now=Date.now();
    t.mock.method(Date,'now',()=>now);
    for(const ws of [keith,shawn])ws.serializeAttachment({...r.info(ws),last:now-45000});
    r.state.getWebSocketAutoResponseTimestamp=ws=>ws===shawn?new Date(now-44999):null;
    const closed=socket(0,'Keith');closed.close();sockets.push(closed);
    await send(r,reader,watch);
    assert.deepEqual(reader.messages.pop().connected,[false,true]);
    assert.equal(keith.readyState,1,'looking at the room must not evict a quiet socket');
    const other=socket(null,null);sockets.push(other);
    await send(r,other,{op:'hello',dev:'another-browser',name:'Shawn'});
    assert.equal(other.messages.pop().busy,true);
    assert.deepEqual(reader.messages,[]);
    await send(r,other,{op:'hello',dev:'another-browser',name:'Keith'});
    assert.equal(other.messages.pop().seat,0);
    assert.deepEqual(reader.messages,[signal]);
    await send(r,reader,watch);
    assert.deepEqual(reader.messages.pop().connected,[true,true]);
    assert.equal(keith.readyState,3);
});

test('only a watching chooser is notified of a departure, new arrival or rename',async()=>{
    const {r,reader,keith,shawn,sockets}=setup();
    const home=socket(null,null);sockets.push(home);
    await send(r,home,{op:'peek',status:true});home.messages.length=0;
    await send(r,reader,watch);reader.messages.length=0;
    await send(r,keith,{type:'livesel',ids:[1],r:1,t:0});
    assert.deepEqual(reader.messages,[]);
    r.drop(keith);
    assert.deepEqual(reader.messages.splice(0),[signal]);
    await send(r,reader,watch);assert.deepEqual(reader.messages.pop().connected,[false,true]);
    const arrival=socket(null,null);sockets.push(arrival);
    await send(r,arrival,{op:'hello',dev:'return',name:'Keith'});
    assert.deepEqual(reader.messages.splice(0),[signal]);
    await send(r,arrival,{op:'hello',dev:'return',name:'K'});
    assert.deepEqual(reader.messages.splice(0),[signal]);
    await send(r,reader,watch);
    assert.deepEqual(reader.messages.pop(),{type:'__a',op:'roster',names:['K','Shawn'],full:true,connected:[true,true]});
    assert.deepEqual(home.messages,[]);
    assert(!shawn.messages.some(m=>m.op==='rosterchange'));
    // A switch to a player handshake always ends watching, even on refusal.
    await send(r,reader,{op:'hello',name:'K',dev:'unrelated'});assert.equal(reader.messages.pop().busy,true);
    r.drop(arrival);
    assert.deepEqual(reader.messages,[]);
});

test('welcome gives the later arrival the current opponent status without disclosing it on refusal',async()=>{
    const {r,reader,shawn,keith}=setup();
    await send(r,reader,{op:'hello',name:'Shawn',dev:'other'});
    assert.equal(reader.messages.pop().opponentConnected,undefined);
    await send(r,reader,{op:'hello',name:'Outside',dev:'other'});
    assert.equal(reader.messages.pop().opponentConnected,undefined);
    await send(r,shawn,{op:'hello',name:'Shawn',dev:'b'});
    assert.equal(shawn.messages.pop().opponentConnected,true);
    keith.serializeAttachment({...r.info(keith),last:Date.now()-60000});
    await send(r,shawn,{op:'hello',name:'Shawn',dev:'b'});
    assert.equal(shawn.messages.pop().opponentConnected,false);
    r.state.getWebSocketAutoResponseTimestamp=s=>s===keith?new Date():null;
    await send(r,shawn,{op:'hello',name:'Shawn',dev:'b'});
    assert.equal(shawn.messages.pop().opponentConnected,true);
});

test('a single host and an empty room report only the seats that exist',async()=>{
    const {r,db,reader}=setup();
    db.set('seats',[{name:'Keith',dev:'a'}]);
    await send(r,reader,watch);
    assert.deepEqual(reader.messages.pop(),{type:'__a',op:'roster',names:['Keith'],full:false,connected:[true]});
    db.delete('seats');
    await send(r,reader,watch);
    assert.deepEqual(reader.messages.pop(),{type:'__a',op:'roster',names:[],full:false,connected:[]});
});

function readerClient(){
    const c=client(),sockets=[];
    c.ctx.WebSocket=class {
        sent=[];closed=false;
        constructor(){sockets.push(this)}
        send(raw){this.sent.push(JSON.parse(raw))}
        close(){this.closed=true}
        receive(msg){this.onmessage?.({data:JSON.stringify(msg)})}
    };
    c.run("const replies=[]; const cancel=asyncPeek('TEST',m=>{replies.push(m);return true},{watch:true,timeout:6000})");
    const ws=sockets[0];ws.onopen();
    return {...c,sockets,ws};
}
const both={type:'__a',op:'roster',names:['Keith','Shawn'],full:true,connected:[true,true]};
test('the chooser rechecks silent expiry on one socket and ignores superseded replies',()=>{
    const c=readerClient();
    c.ws.receive(signal);c.ws.receive(signal);
    c.ws.receive(both);
    assert.equal(c.run('replies.length'),0);
    assert.equal(c.ws.sent.length,2);
    c.ws.receive(both);
    c.fireDelay(15000);
    assert.equal(c.sockets.length,1);
    assert.deepEqual(c.ws.sent,Array(3).fill({type:'__a',...watch}));
    c.ws.receive({...both,connected:[false,true]});
    assert.equal(c.run('replies[1].connected[0]'),false);
    c.run('cancel()');
    c.ws.receive(signal);c.fireDelay(15000);c.fireDelay(6000);
    assert.equal(c.ws.closed,true);
    assert.equal(c.ws.sent.length,3);
    assert.equal(c.run('replies.length'),2);
});

test('an old relay gets a single lookup and a lost watcher reports failure only once',()=>{
    const old=readerClient(),{connected,...legacy}=both;
    old.ws.receive(legacy);old.fireDelay(15000);
    assert.equal(old.ws.closed,true);
    assert.equal(old.ws.sent.length,1);
    assert.equal(old.run('replies.length'),1);
    const c=readerClient();
    c.ws.receive(both);c.fireDelay(15000);c.fireDelay(6000);
    assert.equal(c.ws.closed,true);
    c.ws.receive(both);c.fireDelay(6000);
    assert.equal(c.run('replies.length'),2);
    assert.equal(c.run('replies[1]'),null);
});
