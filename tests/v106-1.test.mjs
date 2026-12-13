import test from 'node:test';
import assert from 'node:assert/strict';
import {client,plain} from './helpers.mjs';

test('ability buttons pair visible crystal amounts with the same spoken prices',()=>{
    const c=client();c.load();c.run('game.updateUI()');
    const read=(id,action,price,description='')=>{
        const el=c.els.get('btn-'+id);
        assert.equal(el.getAttribute('aria-label'),action+' '+price+(price===1?' treat':' treats')+description);
        assert.ok(el.innerHTML.includes('class="cost">'+price+'<span class="ticon"'));
    };
    read('shuffle','Shuffle',1);read('swap','Swap',3);read('hint','Hint',2);
    const power=(id,key,name,price)=>{
        assert.ok(!c.els.get('btn-'+id).getAttribute('aria-label'),'visible text supplies the accessible name');
        assert.equal(c.els.get(key+'-title').textContent,name);
        assert.equal(c.els.get(key+'-cost').textContent,String(price));
        assert.equal(c.els.get(key+'-unit').textContent,price===1?' treat':' treats');
    };
    const powers=(a,b)=>{
        power('zoomies','zoomies','Keith’s Zoomies',a);
        power('coco','coco-attack','Shawn’s Coco Attack',b);
    };
    read('time','+15s',1,', Add 15 seconds');powers(4,4);
    c.run('CONFIG.costs.hint=1;CONFIG.costs.zoomies=10;CONFIG.cocoAttackCost=7;game.updateUI()');
    read('hint','Hint',1);powers(10,7);
    c.run("NET.mode='host';NET.myIndex=0;NET.quiet=true;CONFIG.costs.zoomies=1;game.updateUI()");
    power('zoomies','zoomies','Zoomies',1);
    power('coco','coco-attack','Coco Attack',7);
    assert.equal(c.els.get('zoomies-desc').textContent,'Reroll every letter');
    assert.equal(c.els.get('coco-attack-desc').textContent,'Limit Keith to 35s');
});

test('redrawing the controls leaves the turn, points, board, settings and random stream alone',()=>{
    const c=client();c.load();c.run('game.updateUI()');
    const snapshot=()=>plain(c.run('[game.serialize(),CONFIG]'));
    const before=snapshot();
    c.run('Math.random=()=>{ throw new Error("cosmetic randomness") };game.updateUI();game.updateUI()');
    assert.deepEqual(snapshot(),before);
});

test('tile descriptions keep the full bonus when a crowded corner shows its shorter symbol',()=>{
    const c=client();c.load();
    const render=mult=>c.run(`(()=>{
        const tile=new Tile(12,2,2,'Z');tile.hasGem=true;tile.multiplier=${JSON.stringify(mult)};
        return tile.render(false).innerHTML;
    })()`);
    for(const [code,symbol,name] of [
        ['DL','2L','double letter'],['TL','3L','triple letter'],
        ['2W','2W','double word'],['3W','3W','triple word']
    ]){
        const html=render(code);
        assert.ok(html.includes(`class="tile-multiplier mod-${code}" aria-hidden="true"><span class="bonus-times">×</span>${symbol}</span>`));
        assert.ok(html.includes(`<span class="sr-only">, ${name}</span>`));
        assert.match(html,/8<\/span><span class="sr-only"> points/);
        assert.match(html,/, treat<\/span><span class="sr-only">, row 3, column 3/);
    }
    for(const code of [null,'','constructor','__proto__','unknown'])
        assert.doesNotMatch(render(code),/tile-multiplier/);
});
