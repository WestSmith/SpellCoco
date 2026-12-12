const {assert,screen,load,start,shot,run,audit} = require('./helpers.cjs');
async function check(b,w,h,large){
    const p=await screen(b,w,h);
    await load(p);if(large)await p.evaluate(()=>document.documentElement.style.fontSize='200%');
    await shot(p,'scaled-home-'+w);
    await start(p);
    await p.evaluate(()=>{
        game.cocoTimerActive=true;game.timeLeft=15;
        const ids=[0,1,2,3,4,9,8,7,6,5,10,11,12,13,14];
        const word='INCOMPREHENSION';
        for(const [i,id] of ids.entries()){
            const t=game.tiles[id];t.char=word[i];t.baseValue=LETTERS[t.char].val;
            t.isSelected=true;
        }
        game.selection=ids;game.currentPlayer.score=1024;game.currentPlayer.gems=10;
        game.updateUI();game.updateTimerDisplay();
    });
    const path=()=>p.evaluate(()=>[...document.querySelectorAll('header,#grid,.player-score,.player-gems,#score-preview,#timer-display,.action-zone,#btn-submit')].filter(e=>e.scrollWidth>e.clientWidth+2||e.getBoundingClientRect().right>innerWidth+1||e.getBoundingClientRect().left<0).map(e=>[e.id||e.className,e.scrollWidth-e.clientWidth]));
    assert.deepEqual(await path(),[],w+'px');
    await shot(p,'timer-'+w);
    await p.locator('#btn-submit').scrollIntoViewIfNeeded();
    await shot(p,'long-'+w);
    if(process.env.AXE)await audit(p);
    await p.evaluate(()=>{game.cocoTimerActive=false;game.updateUI();game.updateTimerDisplay()});
    assert(await p.getByRole('button',{name:/current turn|Turn/}).count());
    await p.close();
}
run(b=>Promise.all([[320,568,true],[375,667,false],[640,400,false],[390,844,true],[1024,650,true]].map(a=>check(b,...a))));
