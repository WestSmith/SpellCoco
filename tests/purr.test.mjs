import {test} from 'node:test';
import assert from 'node:assert/strict';
import {purrTag} from '../tools/preview/purr.mjs';
import {client} from './helpers.mjs';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';

const clip=readFileSync(new URL('../coco-purr.wav',import.meta.url));
const bytes=b=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);

test('the only packaged clip is the approved untagged, mono 48 kHz master',()=>{
    assert.equal(createHash('sha256').update(clip).digest('hex'),'8bddaf7b412eb64832d36c4a59f99128094a7430fe474431fb5d4c9fae62dac9');
    assert.doesNotThrow(()=>purrTag(clip,true));
    assert.equal((clip.length-44)/96000,6.798);
    const expected='sha256-'+createHash('sha256').update(clip).digest('base64');
    for(const file of ['index.html','sw.js']){
        assert.ok(readFileSync(new URL('../'+file,import.meta.url),'utf8').includes(expected),file);
    }
});

test('the purr warms once without unlocking audio, playing a sound or contacting another origin',async()=>{
    const calls=[];
    const c=client(async(url,options)=>{
        calls.push([url,options.mode,options.referrerPolicy]);
        return {ok:true,arrayBuffer:async()=>bytes(clip)};
    });
    await c.run('Promise.all([preparePurr(),preparePurr()])');
    assert.deepEqual(calls,[['coco-purr.wav?v='+c.run('APP_VERSION'),'same-origin','no-referrer']]);
    assert.equal(c.run('audioCtx===null&&petVoice===null'),true);
    const native=new Float32Array((clip.length-44)/2);
    c.ctx.decoder={createBuffer(ch,n,rate){
        assert.deepEqual([ch,n,rate],[1,native.length,48000]);
        return {duration:n/rate,getChannelData:()=>native};
    }};
    c.run('recordedPurr(decoder)');
    assert.equal(c.run('petTime()'),3399);
    for(let i=0;i<native.length;i++)assert.equal(native[i],clip.readInt16LE(44+i*2)/32768);
    assert.equal(c.sent.length,0);
});

test('failed and partial downloads leave no broken sound and the next request can retry',async()=>{
    const attempts=[null,clip.subarray(0,44),Buffer.alloc(clip.length),clip];
    const c=client(async()=>{
        const attempt=attempts.shift();
        if(!attempt)throw Error('Offline');
        return {ok:true,arrayBuffer:async()=>bytes(attempt)};
    });
    for(let i=0;i<3;i++){
        await c.run('preparePurr()');
        assert.equal(c.run('petPCM===null&&petRequest===null&&petVoice===null'),true);
    }
    await c.run('preparePurr()');
    assert.equal(c.run('petPCM.byteLength'),clip.length-44);
});

function sample(seconds=3){
    const rate=16000, size=rate*seconds*2, wav=Buffer.alloc(44+size);
    wav.write('RIFF');wav.writeUInt32LE(36+size,4);wav.write('WAVEfmt ',8);
    wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);
    wav.writeUInt32LE(rate,24);wav.writeUInt32LE(rate*2,28);
    wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);
    wav.writeUInt32LE(size,40);
    wav.writeInt16LE(-32768,44);wav.writeInt16LE(16384,46);
    return wav;
}
test('local purr accepts only a short canonical clip, no tags or additional media',()=>{
    const b=sample();
    assert.equal(purrTag(b),'<template id="pet-sample" data-rate="16000">'+b.subarray(44).toString('base64')+'</template>');
    for(const bad of [b.subarray(0,36),Buffer.concat([b,Buffer.from('tags')]),sample(.1),sample(9)])
        assert.throws(()=>purrTag(bad));
    for(const i of [0,8,12,16,20,22,24,28,32,34,36,40]){
        const bad=Buffer.from(b);bad[i]^=42;assert.throws(()=>purrTag(bad));
    }
});
test('recorded pet keeps signed samples, tap duration and original notes independent',()=>{
    const c=client(),s=c.doc.getElementById('pet-sample');
    c.ctx.atob=atob;
    const b=sample(6);
    s.content={textContent:b.subarray(44).toString('base64')};s.dataset={rate:'16000',loop:'true'};
    const starts=[],stops=[];
    let data;
    c.ctx.window.AudioContext=class {
        state='running';currentTime=0;destination={};
        createBuffer(ch,n,rate){
            assert.equal(ch,1);data=new Float32Array(n);
            return {duration:n/rate,getChannelData:()=>data};
        }
        createBufferSource(){return {connect(){},disconnect(){},start(t){starts.push(t)},stop(t){stops.push(t)}}}
        createGain(){return {gain:{setValueAtTime(){},linearRampToValueAtTime(){},setTargetAtTime(){},cancelScheduledValues(){}},connect(){},disconnect(){}}}
    };
    c.run('soundEnabled=true;playPurr();playPurr()');
    assert.deepEqual(starts,[0]);assert.deepEqual(stops,[3]);
    assert.equal(data[0],-1);assert.equal(data[1],.5);
    c.run('audioCtx.currentTime=3.1;petVoice.source.onended();playPurr({live:true,end(){}});playPurr()');
    assert.equal(c.run('petVoice.source.loop'),true);assert.equal(starts.length,2);
    c.run('Comfort.sound(false)');
    assert.equal(c.run('petVoice'),null);assert.equal(stops.length,2);
});
