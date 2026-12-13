// A synthetic large album. Populate it with a validated play from a
// disposable match. No browser profile, timing or word is persisted.
const {screen,assert,run,shot,audit}=require('./helpers.cjs');
const {fixture}=require('./stories.cjs');
run(async b=>{
    const p=await screen(b,375,667);
    await fixture(p);
    const data=await p.evaluate(()=>Picks.choose(game));
    // Home is a full navigation. WebKit may create the new document
    // before its inline script has declared the dictionary flag.
    await Promise.all([p.waitForEvent('domcontentloaded'),p.click('#finish-home')]);
    await p.waitForSelector('#welcome');
    await p.waitForFunction(()=>dictFileLoaded);
    const result=await p.evaluate(sample=>{
        const duo=Records.newPair('local',['Ari','Bea']);
        const g={id:'freshmatch',players:[{name:'Ari',id:0,wordsPlayed:[]},{name:'Bea',id:1}]};
        sample.reply.name='Ari';sample.first.name='Bea';
        const n=1200;
        for(let i=0;i<n;i++){
            const id='GAME'+i, words=[[],[]];
            for(let j=0;j<10;j++){
                const play=j%2?sample.first:sample.reply;
                words[j%2].push([play.word,play.score,play.board,play.ids.map(t=>String.fromCharCode(65+t)).join(''),1+Math.floor(j/2)]);
            }
            duo.rows.push({id,a:100+i%97,b:i===4?104:70+i%16,words,pick:sample,owner:0,local:true,counted:true});
        }
        if(!Records.create(duo)||!Records.bind(g,duo,0))throw Error('Could not create test album');
        const text=localStorage.getItem('spellcoco.history.v1');
        const count=()=>Records.count(g,g.players[0],sample.reply.word);
        const initial=count(),t0=performance.now();
        for(let i=0;i<32;i++){Records.regular(g.id);count()}
        const t1=performance.now();
        const edit=JSON.parse(text);
        edit.pairs[0].rows[0].words[0][0][0]='OTHER';
        localStorage.setItem('spellcoco.history.v1',JSON.stringify(edit));
        const updated=count();
        const t2=performance.now();
        Album.open(duo.id);const t3=performance.now();
        return {matches:n,bytes:new TextEncoder().encode(text).length,initial,updated,averageMs:(t1-t0)/32,albumMs:t3-t2};
    },data);
    assert.equal(result.initial,6000);assert.equal(result.updated,5999);
    console.log('Disposable archive',result);
    const rows=p.locator('.album-row');
    assert.equal(await rows.count(),25);
    // A closed details can still return layout boxes for descendants.
    // Check both the disclosure and whether the actions are reachable.
    assert.equal(await p.locator('.album-games').evaluate(e=>e.open),false);
    assert.equal(await p.getByRole('button',{name:/Revisit QUIZZER · Ari/}).count(),0);
    assert.equal(await p.locator('.album-pick .watch-symbol').count(),1);
    assert.equal(await p.locator('.close-score').textContent(),'104 – 104 · No points between you');
    await p.click('.close-score + button');await p.waitForSelector('#modal-pick');
    await p.keyboard.press('Escape');
    await p.click('.album-games summary');
    assert.equal(await p.getByRole('button',{name:/Revisit QUIZZER · Ari/}).count(),25);
    assert((await rows.first().locator('button').boundingBox()).height>=44);
    assert.match(await rows.first().locator('button').getAttribute('aria-label'),/QUIZZER.+Ari [0-9]+ to Bea [0-9]+/);
    const more=p.getByRole('button',{name:'Show more games'});
    await more.press('Enter');assert.equal(await rows.count(),50);
    assert.equal(await rows.nth(25).evaluate(r=>r===document.activeElement),true);
    await shot(p,'album-many');
    if(process.env.AXE)await audit(p);
    await p.evaluate(()=>{
        const btn=document.querySelector('.album-games > button');
        for(let i=0;i<48&&!btn.hidden;i++)btn.click();
    });
    assert.equal(await rows.count(),1200);
    assert.equal(await more.isVisible(),false);
    await rows.last().locator('button').click();await p.click('#pick-reply');
    assert.equal(await p.textContent('#pick-word'),'QUIZZER');
});
