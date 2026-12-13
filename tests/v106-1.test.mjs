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
    read('time','+15s',1,', Add 15 seconds');read('zoomies','Zoom!',4,', Coco Zoomies');read('coco','Start timer',4,', Coco Attack');
    c.run('CONFIG.costs.hint=1;CONFIG.costs.zoomies=10;CONFIG.cocoAttackCost=7;game.updateUI()');
    read('hint','Hint',1);read('zoomies','Zoom!',10,', Coco Zoomies');read('coco','Start timer',7,', Coco Attack');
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
