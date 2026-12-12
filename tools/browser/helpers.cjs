const engine = process.env.ENGINE || 'chromium';
const driver = require('playwright')[engine];
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const url = 'http://127.0.0.1:' + Number(process.env.PORT || 4173) + '/';
const out = process.env.SHOTS;
const errors = [], frames = [];
async function screen(browser, width=1280, height=800, options={}) {
    const mobile = width < 600;
    const ctx = await browser.newContext({viewport:{width,height}, reducedMotion:'reduce', isMobile:engine!=='firefox'&&mobile, hasTouch:mobile, ...options});
    const p = await ctx.newPage();p.setDefaultTimeout(7000);
    p.context().on('request',r=>{
        if (!r.url().startsWith('http://127.0.0.1:') && !/^(blob|data):/.test(r.url())) errors.push(r.url());
    });
    p.on('pageerror',e=>errors.push(e.message));
    p.on('websocket',ws=>{
        if(!ws.url().startsWith('ws://127.0.0.1:')) errors.push(ws.url());
        ws.on('framesent',e=>{
            const m=JSON.parse(e.payload);
            frames.push(m);
            if (m.op==='push') errors.push('Push attempt');
        });
    });
    return p;
}
async function load(p, dest=url) {
    await p.goto(dest); await p.waitForFunction(()=>dictFileLoaded);
    await p.evaluate(()=>document.fonts.ready);
}
async function shot(p,file,fullPage=false) {
    if(out) {fs.mkdirSync(out,{recursive:true}); await p.screenshot({path:path.join(out,file+'.png'),fullPage, animations:'disabled'});}
}
async function start(p) {
    if (await p.locator('#open-setup').isVisible()) await p.click('#open-setup');
    await p.click('#modal-start .btn-start'); await p.waitForSelector('#grid .tile');
    await p.waitForFunction(()=>!document.querySelector('.round-overlay'));
}
async function staged(p) {
    await p.evaluate(()=>{
        const s=game.serialize();s.players[0].name='Shawn';s.players[1].name='Keith';s.turnIndex=s.startIndex=0;s.tl=null;s.round=4;
        s.tiles=Array.from('TOLDSQUINTHOZPCSNREAFLENW',(char,i)=>({char,gem:[1,3,5,8,11,14,17,20,24].includes(i),mult:i===6?'DL':i===12?'2W':null}));
        retireGame();game=Game.fromState(s);game.activate();
    });
}
async function audit(p) {
    const {AxeBuilder} = require('@axe-core/playwright');
    const {violations}=await new AxeBuilder({page:p}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();
    console.log('axe',JSON.stringify(violations.map(v=>[v.id,v.nodes.length,v.nodes.slice(0,4).map(n=>[n.target,n.failureSummary])])));
    if(violations.length)errors.push('Accessibility scan failed: '+violations.map(v=>v.id).join(', '));
    return violations;
}
async function run(test, options={}) {
    const b=await driver.launch(engine==='chromium'?{...(process.env.CHROME?{channel:'chrome'}:{}),...options}:{});
    try {await test(b);assert.deepEqual(errors,[]); console.log('Passed in', b.version(), '·',frames.length,'frames · no external requests or push');}
    finally {await b.close();}
}
module.exports={assert,url,screen,load,start,shot,run,staged,audit,frames,errors};
