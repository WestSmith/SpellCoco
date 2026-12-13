// Two fresh profiles on the same local relay and a repeatable opening path.
const {screen,load}=require('./helpers.cjs');
module.exports=async function duel(b,width=1453,height=885){
    const watch=await screen(b,width,height),player=await screen(b,width,height);
    const both=fn=>Promise.all([watch,player].map(fn));
    await both(async p=>{await load(p);await p.click('#open-setup')});
    await watch.click('#mode-host');
    await watch.waitForFunction(()=>NET.connected&&NET.myName==='Shawn');
    await player.click('#mode-join');await player.click('#join-Keith');
    await player.fill('#join-code',await watch.evaluate(()=>NET.code));
    await player.press('#join-code','Enter');
    await both(p=>p.waitForFunction(()=>NET.connected&&NET.oppName));
    await watch.evaluate(()=>{
        const deal=Game.prototype.generateBoard,rand=Math.random;
        let seed=800;
        Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
        Game.prototype.generateBoard=function(){
            deal.call(this);
            this.turnIndex=this.startIndex=1;
            for(const [i,c] of [[6,'C'],[7,'A'],[12,'T'],[13,'Z'],[17,'S']]){
                this.tiles[i].char=c;this.tiles[i].baseValue=LETTERS[c].val;
            }
        };
        try{document.querySelector('#modal-start .btn-start').click()}
        finally{Game.prototype.generateBoard=deal;Math.random=rand}
    });
    await both(p=>p.waitForFunction(()=>game&&NET.rev>=1&&!document.querySelector('.round-overlay')));
    await both(p=>p.waitForFunction(()=>!NET.pendingStart));

    return {watch,player,both};
};
