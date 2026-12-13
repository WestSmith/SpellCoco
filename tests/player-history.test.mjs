import test from 'node:test';
import assert from 'node:assert/strict';
import { client, state } from './helpers.mjs';

function show(c) {
    c.run('game.showPlayerHistory(0)');
    return c.els.get('history-body').innerHTML;
}
const read = html => html.replace(/<\/?i>/g,'').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();

test('word history keeps the score, treats and turn details, and only reveals played words during a game', () => {
    const c=client(),s=state(1,2);
    s.players[0].score=64;
    s.players[0].wordsPlayed=[
        {round:1,word:'PIETY',score:12,gemCount:4,bestScore:42,swapScore:66},
        {round:2,word:'SAWING',score:52,gemCount:2,wordMult:3,longBonus:10,
            best:{word:'WASHING',score:68},swapBest:{word:'SWINGING',from:'J',to:'G',score:111}}
    ];
    s.players[0].abilityLog={2:{swaps:1,gemsSpent:3}};
    c.load(s);
    const before=c.run('JSON.stringify(game.serialize())');
    const live=show(c);
    assert.equal(c.run('JSON.stringify(game.serialize())'),before);
    assert.equal(read(c.els.get('history-player-name').innerHTML),'Keith’s scorecard 64 pts');
    assert.equal(live.match(/class="score-letters"/g).length,2);
    assert.equal(live.match(/aria-label="Define /g).length,2);
    assert.doesNotMatch(live,/WASHING|SWINGING|J→G|64 pts/);
    assert.deepEqual([...live.matchAll(/defineWord\('([A-Z]+)'\)/g)].map(m=>m[1]),['PIETY','SAWING']);
    assert.equal(read(live),'2 words 6 treats earned 3 treats spent '+
        'Round 1 PIETY +12 4 treats earned Board best 42 pts With a swap 66 pts '+
        'Round 2 SAWING +52 ×3 word +10 length bonus 2 treats earned 3 treats spent on 1 swap Board best 68 pts With another swap 111 pts');
    c.run('game.over=true');
    const ended=show(c);
    assert.match(ended,/defineWord\('WASHING'\)/);
    assert.match(ended,/defineWord\('SWINGING'\)/);
    assert.match(read(ended),/Board best WASHING 68 pts Swap J→G SWINGING 111 pts/);
});

test('empty history, a spend before the first word, and a personal board best stay distinct', () => {
    const c=client();c.load(state());
    assert.equal(read(show(c)),'No words played yet.');
    c.run('game.players[0].abilityLog[1]={shuffles:2,swaps:1,cocos:1,times:2,hints:1,zoomies:1,gemsSpent:17}');
    const playing=show(c);
    assert.match(read(playing),/No word yet \+0 17 treats spent on 2 shuffles, 1 swap, 1 Coco Attack, 2 time boosts \(\+30s\), 1 hint, Zoomies/);
    assert.doesNotMatch(playing,/openReplayFor/);
    c.run('game.players[0].wordsPlayed=[{round:1,word:"CATS",score:13,bestScore:13,gemCount:1,tiles:[{multiplier:"DL"},{multiplier:"DL"},{multiplier:"TL"}]}]');
    const text=read(show(c));
    assert.match(text,/1 word 1 treat earned/);
    assert.match(text,/CATS \+13 ×2 letter ×3 letter 1 treat earned/);
    assert.match(text,/Best on this board/);
    assert.doesNotMatch(text,/No word|Board best 13/);
});

test('a long played word remains readable without presenting a dead definition link', () => {
    const c=client(),s=state();
    s.players[0].wordsPlayed=[{round:1,word:'COUNTERPRODUCTIVE',score:1234}];
    c.load(s);
    const html=show(c);
    assert.match(read(html),/COUNTERPRODUCTIVE \+1234/);
    assert.doesNotMatch(html,/defineWord|openReplayFor/);
    assert.match(html,/data-length="17"/);
});

test('WANIER and CALCIFUGE are both tiled with a single lookup, with another swap distinguished from board best',()=>{
    const c=client(),s=state(0,2);
    s.players[1].wordsPlayed=[
        {round:1,word:'WANIER',score:22,gemCount:3,bestScore:28,swapScore:50},
        {round:2,word:'CALCIFUGE',score:81,gemCount:2,wordMult:2,bestScore:81,swapScore:98}
    ];
    s.players[1].abilityLog={2:{swaps:1,gemsSpent:3}};
    c.load(s);c.run('game.showPlayerHistory(1)');
    const html=c.els.get('history-body').innerHTML;
    assert.deepEqual([...html.matchAll(/aria-label="Define ([A-Z]+)"/g)].map(m=>m[1]),['WANIER','CALCIFUGE']);
    assert.deepEqual([...html.matchAll(/data-length="(\d+)"/g)].map(m=>m[1]),['6','9']);
    assert.match(read(html),/Best on this board With another swap 98 pts/);
});

test('a scorecard prints player and word text literally and creates just one control for a tiled word', () => {
    const c=client();
    c.load(state());
    c.run(`game.players[0].name='K & <b>Shawn</b>';
        game.players[0].wordsPlayed=[
            {round:1,word:'<i>COCO</i>',score:8},
            {round:1,word:'PIETY',score:12}
        ];`);
    const html=show(c);
    assert.match(c.els.get('history-player-name').innerHTML,/K &amp; &lt;b&gt;Shawn&lt;\/b&gt;/);
    assert.match(html,/&lt;i&gt;COCO&lt;\/i&gt;/);
    assert.equal(html.match(/aria-label="Define /g).length,1);
    assert.match(html,/aria-label="Define PIETY"/);
    assert.equal([...html.matchAll(/<i data-letter="([A-Z])"><\/i>/g)].map(m=>m[1]).join(''),'PIETY');
    assert.match(html,/<span class="sr-only">PIETY<\/span>/);
    assert.match(html,/class="score-letters" data-length="5" aria-hidden="true"/);
});
