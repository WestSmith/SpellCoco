import test from 'node:test';
import assert from 'node:assert/strict';
import { client, state, plain } from './helpers.mjs';

const paw = [13, 19, 24], reply = [5, 6, 7, 12, 13, 18, 17], best = [...reply.slice(0,-1), 19];

// Stage the two turns with the actual refill, scoring, solver and serializer.
function fixture(custom = false) {
  const c = client(), s = state(0, 4);
  s.id = 'test105';
  s.players[0].name = 'Ari'; s.players[1].name = 'Bo';
  s.tiles = [...'TOLDSQUINTHOZPCSNREAFLENW'].map((char, id) => ({
    char, mult: id===6 ? 'DL' : id===12 ? '2W' : null, gem: [1,3,5,8,11,14,17,20,24].includes(id)
  }));
  c.load(s, 'buildTrie(["PAW","QUIZZER","QUIZZED"])');
  if (custom) c.run('CONFIG.longWordMode="custom";CONFIG.longWordStack=true;CONFIG.longWordTiers=[{len:6,bonus:7},{len:7,bonus:20}]');
  c.run(`
    const draws=[...'ZDO'].map(ch=>(LETTER_BAG.indexOf(ch)+0.2)/LETTER_BAG.length);
    for(let j=16;j>0;j--)draws.push(j===5 ? 0 : .999);
    Math.random=()=>draws.shift()??.314;
  `);
  const g = c.run('game');
  for (const ids of [paw, reply]) {
    ids.forEach(id => g.handleTileClick(id));
    g.submitWord();
  }
  assert.equal(g.turns.length, 2);
  return c;
}

test('no pick while playing, then the real word, refill and reply survive serialization', () => {
  const c = fixture(), P = c.run('Picks'), live = c.run('game');
  assert.equal(P.choose(live), null);
  assert.deepEqual(plain(P.all(live)), []);
  const end = plain(live.serialize()); end.over = true;
  c.load(end);
  const g = c.run('game'), before = plain(g.serialize());
  const pick = plain(P.choose(g)), { first, reply:r, supplied } = pick;
  assert.deepEqual(pick.bonus, plain(c.run('solverContext(game.tiles).bonus')));
  assert.deepEqual([first.ids, first.round, first.word, first.score, first.gems], [paw, 4, 'PAW', 10, 1]);
  assert.equal(first.best, null);
  assert.equal(r.board, g.turns[0].end);
  assert.equal(r.board[3*9+2], '*');
  assert.equal(paw.map(i => r.board[3*i]).join(''), 'ZDO');
  assert.deepEqual(supplied, [13]);
  assert.deepEqual([r.ids, r.word, r.score, r.gems], [reply, 'QUIZZER', 87, 2]);
  assert.deepEqual(r.best, { ids:best, word:'QUIZZED', score:89, gems:1 });
  assert.deepEqual(plain(P.clean(pick)), pick);
  const saved = P.all(g);
  assert.equal(saved.length, 2);
  assert(saved.every(x => x.first===null && !x.supplied.length));
  assert.deepEqual(plain(saved.map(x => x.reply)), [first, r]);
  saved[1].reply.ids[0] = 3; saved[1].reply.best.ids.pop();
  assert.deepEqual(plain(g.serialize()), before);
});

test('a private favourite keeps its custom scoring and best path through dictionary and rule changes', () => {
  const c = fixture(true), P = c.run('Picks');
  const snapshot = plain(c.run('game.serialize()')); snapshot.over = true;
  const pick = plain(P.choose(snapshot));
  assert.deepEqual([pick.bonus[7], pick.reply.score, pick.reply.best.score], [27, 99, 101]);
  c.run('CONFIG.longWordTiers=[];buildTrie(["CAT"]);findBestWord=()=>{throw Error("must not solve again")}');
  assert.deepEqual(plain(P.clean(pick)), pick);
  const { board, ids } = pick.reply;
  assert.deepEqual(plain(P.score(board, ids, pick.bonus)), { word:'QUIZZER', score:99, gems:2 });
});

function threePlays() {
  const board = word => [...word.padEnd(25,'E')].map(ch=>ch+'..').join('');
  const turn = (by, round, word, score, next) => ({
    by, round, start:board(word), end:board(next),
    steps:[{k:'word', word, ids:[0,1,2], score, gems:0, b:board(next)}]
  });
  return { over:true, startIndex:1, players:[{name:'Ari'}, {name:'Bo'}],
    turns:[turn(1,1,'CAT',8,'DOG'), turn(0,1,'DOG',7,'BOX'), turn(1,2,'BOX',12,'PEN')] };
}

test('a different match with seat 1 opening can cross rounds and uses only changed letters', () => {
  const P = client().run('Picks'), g = threePlays();
  // An end-of-round bonus reroll and a hint do not alter who supplied a letter.
  g.turns[1].end = g.turns[2].start = g.turns[1].end.slice(0,-2) + 'W*';
  g.turns[2].steps.unshift({ k:'hint' }, { k:'time' });
  const pick = P.choose(g);
  assert.deepEqual([pick.first.word, pick.reply.word, ...pick.supplied], ['DOG', 'BOX', 0, 2]);
  assert.equal(pick.reply.board, g.turns[1].end);
  assert.deepEqual(plain(P.choose(g)), plain(pick));
  assert.deepEqual(plain(P.clean(pick)), plain(pick));
  assert.equal(P.all(g).length, 3);
});

test('standalone favourites survive a shuffle or swap, with no false handoff', () => {
  const P = client().run('Picks');
  for (const k of ['shuffle','zoomies','swap']) {
    const g = threePlays(); g.turns.pop();
    const t = g.turns[1];
    t.steps.unshift({ k, b:t.start, id:0, from:'D', to:'D' });
    assert.equal(P.choose(g), null);
    assert.equal(P.all(g).length, 2);
  }
  const g = threePlays(), t = g.turns[1];
  t.start = 'F' + t.start.slice(1);
  t.steps.unshift({ k:'swap', b:g.turns[0].end, id:0, from:'F', to:'D' });
  assert.equal(P.all(g)[1].reply.board, t.steps[0].b);
});

test('a genuine reply using only untouched letters stays a standalone play', () => {
  const P = client().run('Picks'), g = threePlays();
  g.turns.pop();
  const [a,b] = g.turns;
  const untouched = code => code.slice(0,15) + 'A..T..' + code.slice(21);
  a.start = untouched(a.start);
  a.steps[0].b = a.end = b.start = untouched(b.start);
  b.end = b.start.slice(0,15) + 'S..N..' + b.start.slice(21);
  b.steps = [{k:'word', ids:[5,6], word:'AT', score:3, gems:0, b:b.end}];
  assert.equal(P.choose(g), null);
  assert.deepEqual(plain(P.all(g).map(s=>s.reply.word)), ['CAT','AT']);
});

test('the saved scorer respects letter and word stacking, diagonals and bonuses added last', () => {
  const P = client().run('Picks'), board = 'QL*Aw.TW*El.' + 'E..'.repeat(21);
  const bonus = Array(26).fill(0); bonus[4] = 11;
  assert.deepEqual(plain(P.score(board,[0,1,2,3],bonus)), {word:'QATE',score:(24+1+2+2)*6+11,gems:2});
  assert.deepEqual(plain(P.score(board,[0,6,12],bonus)), {word:'QEE',score:26,gems:1});
});

test('missing, duplicate, disjoint, unsupported and invalid logs never fabricate a pick', () => {
  const P = client().run('Picks');
  for (const malformed of [null, {}, {over:true}, {over:'yes'}, {over:true, players:[{},{}], turns:[null]}]) {
    assert.equal(P.choose(malformed), null);
    assert.deepEqual(plain(P.all(malformed)), []);
  }
  for (const change of [
    g => g.turns.splice(1,0,null),
    g => g.turns.push(g.turns[1]),
    g => g.turns[0].end = 'A' + g.turns[0].end.slice(1),
    g => g.turns[1].round++,
    g => g.turns[1].by = 1,
    g => g.turns[1].steps.unshift({k:'pass'}),
    g => g.turns[0].steps[0].b = g.turns[0].steps[0].b.slice(0,-3)+'X..',
    g => g.turns[1].steps[0].score++,
    g => g.turns[1].steps[0].gems++,
    g => g.turns[1].steps[0].ids = [0,1,1]
  ]) {
    const g = threePlays(); g.turns.pop(); change(g);
    assert.equal(P.choose(g), null, String(change));
  }
  const c = fixture(), old = plain(c.run('game.serialize()'));
  old.over = true;
  delete old.players[1].wordsPlayed[0].best.ids;
  assert.equal(P.choose(old).reply.best, null);
  delete old.turns;
  assert.equal(P.choose(old), null);
  assert.equal(P.all(old).length, 1);
});

test('score and stored plays reject impossible paths and forged scores, dropping extra fields', () => {
  const P = client().run('Picks'), data = plain(P.choose(threePlays()));
  const { board, ids } = data.reply;
  for (const bad of [null, [], [0], [0,2], [4,5], [1,2,1], [1,1.5], ['1',0], [24,25], [-1,0]]) {
    assert.equal(P.score(board, bad, data.bonus), null);
  }
  assert.equal(P.score('X' + board, ids, data.bonus), null);
  for (const bonus of [null, [], Array(26), [...data.bonus,0], data.bonus.map((v,i)=>i===3 ? -1 : v)]) {
    assert.equal(P.score(board, ids, bonus), null);
  }
  for (const change of [
    d => d.v++, d => d.first.score++, d => d.reply.gems++, d => d.reply.by=d.first.by,
    d => d.reply.board='X'.repeat(75), d => d.reply.ids.reverse(), d => d.supplied=[1]
  ]) {
    const bad = plain(data); change(bad);
    assert.equal(P.clean(bad), null);
  }
  const dirty = plain(data);
  dirty.room='excluded'; dirty.first.code='excluded'; dirty.reply.stats={};
  dirty.reply.best={ids:[3,3],word:'EE',score:9000};
  assert.deepEqual(plain(P.clean(dirty)), data);
});
