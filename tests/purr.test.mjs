import {test} from 'node:test';
import assert from 'node:assert/strict';
import {purrTag} from '../tools/preview/purr.mjs';
import {client} from './helpers.mjs';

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
    c.run('audioCtx.currentTime=3.1;playPurr({live:true,end(){}});playPurr()');
    assert.equal(c.run('petVoice.source.loop'),true);assert.equal(starts.length,2);
    c.run('Comfort.sound(false)');
    assert.equal(c.run('petVoice'),null);assert.equal(stops.length,2);
});
