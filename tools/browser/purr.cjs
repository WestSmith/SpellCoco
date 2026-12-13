// Check the distributed WAV with real Web Audio nodes, also after shutting
// down a disposable server. Nothing is recorded from the user or the machine.
const {run,screen,load,start,staged,assert}=require('./helpers.cjs');
const withPreview=require('./offline-server.cjs');
const view=p=>p.evaluate(()=>({loop:!!petVoice?.source.loop,playing:!!petVoice,len:petBuffer?.duration||0,seconds:tapSeconds(),sound:soundEnabled,focus:document.activeElement.id,active:[...document.querySelectorAll('.purring')].map(e=>e.id),ctx:audioCtx?.state,rolled:window.starts}));
const on=async (p,loop)=>{
  try{await p.waitForFunction(loop=>!!petVoice&&petVoice.source.loop===loop,loop,{timeout:1800})}
  catch(err){console.log(await view(p));throw err}
};
run(async browser=>{
 const p=await screen(browser,1396,823,{reducedMotion:'no-preference'});
 await p.addInitScript(()=>{
    window.starts=0;
    const ac=window.AudioBufferSourceNode?.prototype;
    if(ac){const start=ac.start;ac.start=function(...args){window.starts++;return start.apply(this,args)}}
 });
 await load(p);
 await p.waitForFunction(()=>petPCM&&!petRequest);
 assert.equal(await p.evaluate(()=>audioCtx===null),true);
 assert.equal(await p.locator('#pet-sample').count(),0);
 const home=p.locator('#pet-home');
 assert.equal((await view(p)).playing,false);
 await home.click();await on(p,false);await home.click();await home.click();
 const first=await view(p);console.log('tap',JSON.stringify(first));assert.equal(first.rolled,1);
 assert(Math.abs(first.len-6.798)<.00001);
 assert(Math.abs(first.seconds-3.399)<.00001);
 await p.waitForFunction(()=>!petVoice&&!document.querySelector('#pet-home.purring'));
 await home.focus();await p.keyboard.down('Space');await on(p,true);
 await p.waitForTimeout(7080);
 const held=await view(p);console.log('after one full loop',JSON.stringify(held));assert.equal(held.rolled,2);assert(held.loop);
 await p.keyboard.up('Space');await p.waitForTimeout(400);
 assert(!(await view(p)).playing);assert.equal((await view(p)).rolled,2);
 await home.hover();await p.mouse.down();await on(p,true);await p.mouse.up();await p.waitForTimeout(400);
 assert(!(await view(p)).playing);assert.equal((await view(p)).rolled,3);
 for(const reason of ['mute','escape','blur','pagehide','zero','lost']){
   await p.evaluate(()=>{Comfort.sound(true);Comfort.volume(50)});
   await home.hover();await p.mouse.down();await on(p,true);
   if(reason==='escape')await p.keyboard.press('Escape');else await p.evaluate(reason=>{
     if(reason==='mute')Comfort.sound(false);
     if(reason==='zero')Comfort.volume(0);
     if(reason==='blur'||reason==='pagehide')window.dispatchEvent(new Event(reason));
     if(reason==='lost')document.dispatchEvent(new PointerEvent('pointercancel',{bubbles:true}));
   },reason);
   await p.mouse.up();await p.waitForTimeout(120);
   const result=await view(p);
   console.log(reason,JSON.stringify(result));assert(!result.playing&&result.active.length===0);
 }
 await p.evaluate(()=>{Comfort.sound(true);Comfort.volume(50)});
 await start(p);await staged(p);
 await p.locator('#coco-lounge').focus();await p.keyboard.down('Space');await on(p,true);
 await p.keyboard.up('Space');await p.waitForTimeout(450);
 console.log('in play',JSON.stringify(await view(p)));assert(!(await view(p)).playing);
 await p.keyboard.press('Space');await on(p,false);
 await p.evaluate(()=>Comfort.sound(false));assert(!(await view(p)).playing);
 await p.context().close();
 const q=await screen(browser,390,844);
 await load(q);await q.waitForFunction(()=>!!petPCM);await q.tap('#pet-home');await on(q,false);
 assert((await view(q)).playing);await q.context().close();
 await withPreview(async (url,stop)=>{
    const offline=await screen(browser,390,844);
    await load(offline,url);
    await offline.waitForFunction(()=>navigator.serviceWorker.controller&&petPCM);
    await stop();
    await load(offline,url);
    await offline.waitForFunction(()=>!!petPCM);
    assert.equal(await offline.evaluate(()=>petPCM.byteLength),652608);
    await offline.tap('#pet-home');await on(offline,false);
    assert(Math.abs((await view(offline)).len-6.798)<.00001);
    await offline.keyboard.press('Escape');
    assert.equal((await view(offline)).playing,false);
    await offline.context().close();
    console.log('Offline purr available with the server shut down');
 });
 // A hold released before the sound finishes loading must never play later.
 const slow=await screen(browser,1200,770,{serviceWorkers:'block'});
 let release;
 const holdResponse=new Promise(resolve=>release=resolve);
 await slow.route('**/coco-purr.wav*',async route=>{await holdResponse;await route.continue()});
 await load(slow);
 await slow.focus('#pet-home');await slow.keyboard.down('Space');
 await slow.waitForSelector('#pet-home.long-pet');
 await slow.keyboard.up('Space'); release();
 await slow.waitForFunction(()=>!!petPCM);
 assert.equal((await view(slow)).playing,false);
 await slow.click('#pet-home');await on(slow,false);
 await slow.context().close();
});
