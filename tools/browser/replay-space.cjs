// Exercise the live recap with the album writer allowed to keep either a
// compact featured play or just the score. No profile files or live rooms.
const {assert,screen,load,run,shot,audit}=require('./helpers.cjs');
run(async b=>{
    for(const limit of ['score','featured']){
        for(const small of [false,true]){
            const p=await screen(b,small?375:980,small?690:810);
            await load(p);
            await p.evaluate(({limit,small})=>{
                if(small)document.documentElement.style.fontSize='150%';
                document.querySelectorAll('.modal').forEach(m=>m.classList.add('hidden'));
                NET.mode='local';UI_MODE='local';CONFIG=sanitizeConfig({});
                const names=['Keith','Shawn'];
                const pair=Records.newPair('local',names,true);
                if(!Records.create(pair))throw Error('Pair');
                let seed=1316793320;
                const random=Math.random;
                Math.random=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;seed>>>=0;return seed/4294967296};
                game=new Game({names,startIndex:0});
                if(!Records.bind(game,pair,0))throw Error('No pair binding');
                game.showRoundOverlay=()=>{};
                const write=Storage.prototype.setItem;
                Storage.prototype.setItem=function(k,v){
                    if(k==='spellcoco.history.v1'){
                        const row=JSON.parse(v).pairs[0].rows[0];
                        if(row&&(limit==='score'?row.words:row.words?.flat().some(w=>w.length>2)))
                            throw new DOMException('Full','QuotaExceededError');
                    }
                    return write.call(this,k,v);
                };
                window.allowReplaySave=()=>{Storage.prototype.setItem=write};
                for(let i=0;i<10;i++){
                    if(game.over||game.turnIndex!==i%2)throw Error('Turn '+i);
                    for(const id of findWordCandidates(game.tiles).at(-1).ids)game.handleTileClick(id);
                    game.submitWord();
                }
                Math.random=random;
                document.querySelectorAll('.round-overlay').forEach(e=>e.remove());
            },{limit,small});
            const btn=p.locator('#pair-retry'),warning=p.locator('#pair-warning');
            await btn.waitFor({state:'visible'});
            assert.equal(await btn.textContent(),'Retry saving replays');
            assert.match(await warning.textContent(),limit==='score'?/only the score/i:/featured play/i);
            const verify=()=>p.evaluate(()=>{
                const s=JSON.parse(localStorage.getItem('spellcoco.history.v1')).pairs[0].rows;
                return [game.over,game.turns.length,STATS.games,s.length,s[0].counted,
                    s[0].words?.flat().some(w=>w.length>2)?'full':s[0].pick?'featured':'score',
                    document.querySelector('.final-sheet').scrollWidth-document.querySelector('.final-sheet').clientWidth];
            });
            assert.deepEqual(await verify(),[true,10,1,1,true,limit,0]);
            await btn.scrollIntoViewIfNeeded();
            await shot(p,'replays-'+limit+(small?'-mobile':''));
            await btn.click();
            assert.match(await warning.textContent(),/couldn’t add/i);
            assert.deepEqual(await verify(),[true,10,1,1,true,limit,0]);
            await p.evaluate(()=>window.allowReplaySave());
            await btn.focus();await p.keyboard.press('Enter');
            assert.match(await warning.textContent(),/replays saved/i);
            assert(!await btn.isVisible());
            assert(await p.evaluate(()=>document.activeElement.id==='btn-rematch'));
            assert.deepEqual(await verify(),[true,10,1,1,true,'full',0]);
            if(!small&&limit==='score'){
                await shot(p,'replays-saved');
                if(process.env.AXE)await audit(p);
            }
            console.log('Replay recovery',limit,small?'mobile':'desktop','passed');
            await p.context().close();
        }
    }
});
