import test from 'node:test';
import assert from 'node:assert/strict';
import {client,plain} from './helpers.mjs';

// Run the shipped queue and actual timeout callbacks on a deterministic clock.
function speech(speed=1) {
    const c=client();
    c.saved.set('spellcoco.comfort.v1',JSON.stringify({speech:speed}));
    c.load();
    c.run('Comfort.init();clock=10000;Date.now=()=>clock;FX.overlayUntil=FX.loungeUntil=0');
    c.els.get('coco-lounge').offsetParent={};
    c.els.get('grid').childElementCount=25;
    const timer=k=>c.run('COCO_SAY.'+k+'Timer');
    function fire(k,expected,advance=expected) {
        const id=timer(k);
        assert.equal(c.timers.get(id)?.ms,expected,k+' timer');
        c.run('clock+='+advance);
        c.fire(id);
    }
    return {...c,timer,fire};
}

test('a remote score that beats its board waits through the walk and rejoins the same score',()=>{
    const c=speech();
    c.run('cocoSay("CAT → +12 pts",false,"score:1")');c.fire('flush',0);
    c.run('clock+=100;FX.loungeUntil=clock+1600;pauseCocoSpeech();cocoSay("⭐ Best possible: 25 pts",false,"score:1")');
    assert.equal(c.run('COCO_SAY.showing'),false);
    assert.equal(c.timer('hide'),null);
    c.fire('flush',0);
    c.run('clock+=1600;FX.loungeUntil=clock+2200');
    c.fire('flush',1850,250);
    assert.equal(c.run('COCO_SAY.showing'),false);
    c.fire('flush',2200);
    assert.equal(c.run('COCO_SAY.current.lines.length'),2);
    assert.match(c.els.get('coco-bubble').innerHTML,/CAT[\s\S]*25 pts/);
    assert.equal(c.run('COCO_SAY.q.length'),0);
    c.fire('hide',4900);
});
test('motion preserves the remaining reading time and never hides a focused message',()=>{
    const c=speech(1.75);
    c.run('cocoSpeak("Ready for my walk.")');c.fire('flush',0);
    c.run('clock+=2000;FX.loungeUntil=clock+2000;pauseCocoSpeech()');
    c.fire('flush',0);c.fire('flush',2250);
    assert.equal(c.timers.get(c.timer('hide')).ms,12000);
    const bubble=c.els.get('coco-bubble');
    bubble.focus();bubble.onfocus();
    c.run('pauseCocoSpeech()');
    assert.equal(c.doc.activeElement,bubble);assert.equal(c.run('COCO_SAY.showing'),true);
    assert.equal(c.run('COCO_SAY.paused'),null);
});
test('a new game cannot receive a message paused on the previous ledge',()=>{
    const c=speech();
    c.run('cocoSpeak("Old news")');c.fire('flush',0);
    c.run('pauseCocoSpeech();retireGame()');
    assert.equal(c.timer('flush'),null);
    assert.equal(c.run('COCO_SAY.paused'),null);
    assert.equal(c.run('COCO_SAY.showing'),false);
});
test('the actual celebration and a split first refill keep their information in the short bubble',()=>{
    const c=speech();
    c.run(`asyncFx({type:'fx',event:'score:1',toast:'MOVIEOLA → +37 pts',celebrate:'Long word! +20 bonus included'});
        asyncFx({type:'fx',event:'score:1',toast:'🏆 That was the best word on the board!'});
        asyncFx({type:'fx',event:'score:1',toast:'🔄 With a swap: 63 pts was possible'})`);
    c.fire('flush',0);
    const raw=plain(c.run('COCO_SAY.current.lines'));
    assert.equal(raw.length,4);
    assert.match(raw[1],/^✨ Long word!/);
    assert.deepEqual(plain(c.run('scoreLines(COCO_SAY.current.lines)')),[
        '<b>MOVIEOLA +37 pts</b> · includes +20 bonus',
        'Best on the board! · With a swap <b>63 pts</b>'
    ]);
    assert.equal(c.els.get('coco-bubble').classList.contains('score-lines'),true);
    c.fire('hide',7400);
    const refill=plain(c.run(`scoreLines(['🔄 With a swap: 72 pts was possible',TICON+' Treats shifted!'])`));
    assert.equal(refill.length,1);
    assert.match(refill[0],/72 pts.*Treats shifted!/);
});
test('personal messages and mixed older messages keep all of Coco’s words',()=>{
    const c=speech();
    assert.equal(c.run(`scoreLines(['PURR → +10 pts','A fine purr!'])`),null);
    assert.equal(c.run(`scoreLines(['PURR → +10 pts','Best possible: 15 pts','Best possible: 18 pts'])`),null);
    assert.equal(c.run(`scoreLines(['PURR → +10 pts',null])`),null);
    c.run(`cocoSpeak("PURR → +10 pts")`);
    c.fire('flush',0);
    assert.equal(c.els.get('coco-bubble').classList.contains('score-lines'),false);
    assert.match(c.els.get('coco-bubble').innerHTML,/PURR → \+10 pts/);
    c.fire('hide',8000);
});
for(const speed of [1,1.75,3])test('a four-line score and the following joke each get full reading time at '+speed+'×',()=>{
    const c=speech(speed);
    c.run(`asyncFx({type:'fx',event:'score:1',toast:'EXAMPLE → +97 pts',celebrate:'Long word!'});
        asyncFx({type:'fx',event:'score:1',toast:'Best possible'});
        asyncFx({type:'fx',event:'score:1',toast:'With a swap'});
        asyncFx({type:'fx',bubble:'A warm-up pounce.',bubbleDelay:500})`);
    c.fire('flush',0);
    assert.equal(c.run('COCO_SAY.current.lines.length'),4);
    c.run('clock+=500');c.fireDelay(500);c.fire('flush',0);
    assert.equal(c.timer('flush'),null,'a queued joke cannot cut the score short');
    c.fire('hide',7400*speed,7400*speed-500);
    assert.equal(c.run('COCO_SAY.showing'),false);
    c.fire('flush',280);
    assert.equal(c.run('COCO_SAY.current.lines[0]'),'A warm-up pounce.');
    c.run('cocoSay("Next word",false,"score:2")');
    c.fire('flush',0);
    assert.equal(c.timer('flush'),null,'the next score cannot cut the joke short');
    c.fire('hide',8000*speed);
    c.fire('flush',280);
    assert.equal(c.run('COCO_SAY.current.event'),'score:2');
    c.fire('hide',3800*speed);
    assert.equal(c.run('COCO_SAY.showing'),false);
});

test('tabbing past a joke preserves its remaining time and focus can hold it indefinitely',()=>{
    const c=speech();
    c.run('cocoSpeak("A warm-up pounce.")');
    c.fire('flush',0);
    const bubble=c.els.get('coco-bubble');
    c.run('clock+=400');
    bubble.focus();bubble.onfocus();
    assert.equal(c.timer('hide'),null);
    c.doc.activeElement=null;bubble.onblur();
    assert.equal(c.timers.get(c.timer('hide')).ms,7600);
    bubble.focus();bubble.onfocus();
    c.run('clock+=20000;cocoSay("Next word",false,"score:2")');
    c.fire('flush',0);
    assert.equal(c.timer('hide'),null);
    c.doc.activeElement=null;bubble.onblur();
    c.fire('hide',900);
    c.fire('flush',280);
    assert.equal(c.run('COCO_SAY.current.event'),'score:2');
});

test('a paid hint keeps its prompt handoff and outranks an unspoken joke',()=>{
    const c=speech();
    c.run('cocoSpeak("A warm-up pounce.")');c.fire('flush',0);
    c.run('cocoSpeak("Carry on.");findBestWord=()=>({word:"CAT"});game.doHint()');
    c.fire('flush',0);
    c.fire('flush',1700);c.fire('flush',280);
    assert.match(c.run('COCO_SAY.current.lines[0]'),/Try "CA/);
    c.run('dismissCocoBubble()');c.fire('flush',280);
    assert.equal(c.run('COCO_SAY.current.lines[0]'),'Carry on.');
});

test('quick turns keep only the freshest waiting reaction, never at the cost of a score',()=>{
    const c=speech();
    const lines=()=>plain(c.run('COCO_SAY.q.map(b=>b.lines[0])'));
    c.run('cocoSay("Score",false,"score:1");cocoSpeak("First");cocoSpeak("Second");cocoSay("Bonus",false,"score:1")');
    assert.deepEqual(lines(),['Score','Second']);
    assert.equal(c.run('COCO_SAY.q[0].lines.length'),2);
    c.run('cocoSay("New score",false,"score:2")');
    assert.deepEqual(lines(),['Score','New score']);
    c.run('cocoSpeak("New reaction");cocoSay("Latest",false,"score:3");cocoSpeak("Another")');
    assert.deepEqual(lines(),['Score','New score','Latest']);
});
