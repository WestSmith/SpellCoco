// Node 22+, no network or dependencies. From a clone containing the audited commit:
//   node tools/parity.mjs                   # compare the working tree
//   node tools/parity.mjs <ref> [<ref> ...] # replay any number of local checkpoints
//
// The real scripts from each revision run through the repository's VM doubles.
// We compare playable results, turn logs and random draw order. Release labels,
// cosmetic messages, random identifiers and new save fields are outside scope.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const reference = '3754d9c92f7cafb1bbb81d8f6ded6edb855e1509';
const git = (...args) => execFileSync('git', args, {
  cwd: root, maxBuffer: 8 << 20, encoding: 'utf8', env: { ...process.env, GIT_NO_LAZY_FETCH: '1' }
});
const digest = v => createHash('sha256').update(JSON.stringify(v)).digest('hex');
const packed = value => JSON.parse(JSON.stringify(value));

// Extract only the small runtime needed by tests/helpers.mjs. No checkout,
// reset or writes to the working tree, even when testing a historical tag.
async function source(ref) {
  const sha = ref && git('rev-parse', '--verify', '--end-of-options', ref + '^{commit}').trim();
  const dir = sha ? mkdtempSync(join(tmpdir(), 'spellcoco-parity-')) : root;
  const prior = process.env.SPELLCOCO_TEST_ROOT;
  try {
    if (sha) {
      function extract(name) {
        const file = resolve(dir, name);
        assert(file.startsWith(dir + sep));
        const data = git('show', sha + ':' + name);
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, data);
        return data;
      }
      const html = extract('index.html');
      for (const [, name] of html.matchAll(/<script[^>]*\bsrc="([^":]+?)(?:\?[^"]*)?"[^>]*><\/script>/g)) extract(name);
      for (const f of ['tests/helpers.mjs', 'worker/src/index.js', 'dictionary.txt', 'custom_words.txt']) extract(f);
    }
    process.env.SPELLCOCO_TEST_ROOT = dir;
    const { client, state } = await import(pathToFileURL(join(dir, 'tests/helpers.mjs')));
    const read = file => readFileSync(join(dir, file), 'utf8');
    return { c: client(), state, dictionary: read('dictionary.txt'), custom: read('custom_words.txt'),
      name: sha ? ref + ' (' + sha.slice(0, 12) + ')' : 'working tree' };
  } finally {
    if (prior == null) delete process.env.SPELLCOCO_TEST_ROOT;
    else process.env.SPELLCOCO_TEST_ROOT = prior;
    if (sha) rmSync(dir, { recursive: true, force: true });
  }
}

const names = ['Ari', 'Bo'];
const mults = ['DL', 'TL', '2W', '3W'];
const tiers = [{ len: 4, bonus: 3 }, { len: 6, bonus: 11 }, { len: 7, bonus: 19 }];
const rules = [
  {},
  { longWordMode: 'original', longWordTiers: [{ len: 6, bonus: 10 }], startGems: 0, boardGemCount: 1 },
  { longWordMode: 'custom', longWordTiers: tiers, longWordStack: true, startGems: 9, boardGemCount: 25 },
  { longWordMode: 'custom', longWordTiers: [], enabledMults: { '3W': false, 'DL': false } }
];

function exercise({ c, state, dictionary, custom, name }) {
  const { run, doc, ctx } = c;
  const results = [];
  const record = (label, value) => results.push([label, packed(value)]);
  const version = run('APP_VERSION');
  console.log(version, name);
  // The original routes scores through a bubble only on a visible board.
  // An invisible VM would accidentally exercise the fallback toast's RNG.
  doc.getElementById('coco-lounge').offsetParent = doc.body;
  const grid = doc.getElementById('grid');
  Object.defineProperty(grid, 'childElementCount', { get() { return this.children.length; } });
  let now = 1_800_000_000_000, draws = 0, seed = 1, forced = [];
  ctx.parityClock = () => now;
  ctx.parityRandom = () => {
    draws++;
    if (forced.length) return forced.shift();
    seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
    return (seed >>> 0) / 0x100000000;
  };
  ctx.baseList = dictionary; ctx.extraList = custom;
  run(`
    Date.now=parityClock; Math.random=parityRandom;
    customWords=parseWordList(extraList,15);
    processDictionaryText(baseList);
  `);
  if (!run('dictFileLoaded')) c.fireDelay(50);
  assert(run('trieBuilt && dictFileLoaded && baseWordCount>190000'), 'full dictionary required');
  // Compare the original three strategies, including draw order. Only
  // the old Cozy identifier and its display art changed. The new relaxed
  // strategy is exercised separately in tests/solo-moods.test.mjs.
  const classic = run('Object.hasOwn(COCO_MOODS,"playful")') ? 'playful' : 'cozy';
  const tables = run('[COCO_MOODS, COCO_PACE, COCO_SWAP]').map((table,i)=>{
    const legacy = {sleepy:table.sleepy, cozy:table[classic], zoomies:table.zoomies};
    if(i===0) {
      assert.equal(legacy.cozy.label,classic==='playful'?'Playful':'Cozy');
      const {label,emoji,...strength}=legacy.cozy;
      legacy.cozy=strength;
    }
    return legacy;
  });
  record('rules and lexicons', {
    dictionary: digest(dictionary), custom: digest(custom),
    rules: [...run('[CONFIG, CONFIG_DEFAULT, LETTERS, LETTER_BAG, NEIGHBORS]'),...tables],
    counts: run('[baseWordCount, trie.words, customWords]'),
    probes: run(`['', 'A', null, 'paw', 'QuiZZer', 'QUIZZED', 'LEW', "CAN'T", 'ZXQZXQ'].map(isValidWord)`),
    added: run(`['A','ZXQZXQZXQZXQZXQZ','A1','  zxqzxqzxqzxqzxq  ','ZXQZXQZXQZXQZXQ','PAW'].map(w=>addCustomWord(w))`),
    present: run('isValidWord("ZXQZXQZXQZXQZXQ")'),
    removed: run('removeCustomWord("ZXQZXQZXQZXQZXQ"); isValidWord("ZXQZXQZXQZXQZXQ")')
  });

  const config = () => run('CONFIG');
  const game = () => run('game');
  function prepare(s, cfg = {}) {
    assert.equal(forced.length, 0, 'unused controlled draw');
    ctx.testRules = packed(cfg);
    run("NET.cleanup(); NET.mode='local'; UI_MODE='local'; CONFIG=sanitizeConfig(testRules)");
    seed = s; draws = 0; now += 35_000;
  }
  function fresh(s, cfg = {}, startIndex = 0) {
    prepare(s, cfg);
    ctx.options = { names, startIndex };
    return run('game=new Game(options)');
  }
  function snapshot(label) {
    const g = game();
    g.tiles.forEach((t, i) => {
      assert.equal(t.id, i); assert.equal(t.r, Math.floor(i / 5)); assert.equal(t.c, i % 5);
    });
    const players = g.players.map(p => ({
      name: p.name, mood: p.mood===classic?'cozy':p.mood, isCoco: p.isCoco, score: p.score, gems: p.gems, bonus: p.gemBonus,
      totalGems: p.totalGems, abilities: p.abilityLog, last: p.lastWord,
      words: p.wordsPlayed.map(w => [w.word, w.score, w.round, w.gemCount, w.longBonus, w.wordMult,
        w.tiles, w.best?.word, w.best?.score, w.swapBest?.word, w.swapBest?.score])
    }));
    const log = t => t && [t.by, t.round, t.start, t.end,
      t.steps.map(v => [v.k, v.id, v.from, v.to, v.b, v.ids, v.word, v.score, v.gems])];
    record(label, {
      draws, players, board: run('boardCode(game.tiles)'), values: g.tiles.map(t => t.baseValue),
      order: [g.startIndex, g.round, g.turnIndex, g.over], clock: [g.cocoTimerActive, g.timeLeft],
      path: g.selection, log: log(g.turnLog), last: log(g.lastTurn)
    });
  }
  const play = ids => {
    const g = game();
    ids.forEach(id => g.handleTileClick(id));
    assert.deepEqual([...g.selection], [...ids]);
    return g.calculateCurrentScore();
  };

  // Both sides of the opening coin, both online seats, solo and pass-and-play.
  for (const mode of ['local', 'solo', 'host0', 'host1']) for (const coin of [0.1, 0.9]) {
    prepare(0xa47d026b);
    ctx.modeToLaunch = mode; forced.push(coin);
    run(`
      document.getElementById('cfg-coco-enabled').checked=true;
      SEATS={1:{type:'Guest',guest:'Ari'},2:{type:'Guest',guest:'Bo'}};
      SOLO={you:'Guest',guest:'Ari',mood:'sleepy'};
      UI_MODE=modeToLaunch.startsWith('host')?'host':modeToLaunch;
      if(UI_MODE==='host'){
        ONLINE_SIDE={type:'Guest',guest:'Ari',picked:true};
        Object.assign(NET,{mode:'host',async:true,connected:true,seat:Number(modeToLaunch.at(-1)),
          myName:'Ari',oppName:'Bo',code:'TESTROOM'});
      }
      launchGame();
    `);
    snapshot('launch ' + mode + ' ' + coin);
    const ariOpens = mode === 'host1' ? coin >= 0.5 : coin < 0.5;
    assert.equal(game().currentPlayer.name === 'Ari', ariOpens);
  }

  for (let mask = 0; mask < 16; mask++) {
    const enabledMults = Object.fromEntries(mults.map((m, i) => [m, !!(mask & 1 << i)]));
    const g = fresh(0x741ac211 + mask, { enabledMults });
    for (let r = 1; r <= 5; r++) {
      if (r > 1) g.upgradeMultipliersForNewRound();
      const placed = g.tiles.map(t => t.multiplier).filter(Boolean);
      assert(placed.every(m => enabledMults[m]));
      assert.equal(placed.length, Number(!!(mask & 3)) + Number(r > 1 && !!(mask & 12)));
      record('multipliers ' + mask + ' round ' + r, [draws, run('boardCode(game.tiles)')]);
    }
  }

  // One intentionally staged fixture. Only the draws are controlled. The real
  // refill and Fisher-Yates replacement must put the new treat at tile 9.
  const fixtureRules = [...rules, { longWordMode: 'custom', longWordTiers: [{ len: 7, bonus: 22 }] }];
  for (const [i, cfg] of fixtureRules.entries()) {
    prepare(0x6a5b4321, { ...cfg, boardGemCount: 9 });
    record('long-word schedule ' + i, run('Array.from({length:26},(_,n)=>calcLongWordBonus(n))'));
    const st = state(0, 4);
    st.id = 'testfixture'; st.players.forEach((p, n) => { p.name = names[n]; p.gems = 3; });
    st.tiles = [...'TOLDSQUINTHOZPCSNREAFLENW'].map((char, id) => ({
      char, mult: id === 6 ? 'DL' : id === 12 ? '2W' : null, gem: [1,3,5,8,11,14,17,20,24].includes(id)
    }));
    c.load(st);
    const g = game();
    const trail = [13, 0, 19, 24, 19, 19, 13].map(id => {
      g.handleTileClick(id);
      return [...g.selection];
    });
    assert.deepEqual(trail, [[13], [13], [13,19], [13,19,24], [13,19], [13], []]);
    const paw = play([13, 19, 24]);
    assert.deepEqual([paw.word, paw.score, paw.gemCount, paw.isValid], ['PAW', 10, 1, true]);
    const bag = run('LETTER_BAG');
    forced = [...'ZDO'].map(ch => (bag.indexOf(ch) + 0.2) / bag.length);
    for (let j = 16; j > 0; j--) forced.push(j === 5 ? 0 : 0.9999);
    g.submitWord();
    assert.equal(g.tiles.map(t => t.char).join(''), 'TOLDSQUINTHOZZCSNREDFLENO');
    assert(g.tiles[9].hasGem);
    const prefix = [5, 6, 7, 12, 13, 18];
    const comparison = play([...prefix, 19]); g.clearSelection();
    const reply = play([...prefix, 17]);
    const best = run('findBestWord(game.tiles)');
    if (!i) {
      assert.deepEqual([reply.word, reply.score, reply.gemCount], ['QUIZZER', 87, 2]);
      assert.deepEqual([comparison.word, comparison.score, comparison.gemCount], ['QUIZZED', 89, 1]);
      assert.deepEqual([...best.ids], [...prefix, 19]);
    }
    record('fixture ' + i, { paw, comparison, reply, best });
    g.submitWord();
    snapshot('fixture ending ' + i);
  }

  // Exercise the longest accepted custom entry, the solver cache when a
  // dictionary changes under a selection, all four multipliers and the cap.
  {
    prepare(0x5578c15f);
    const st = state(0, 3);
    const path = [0,1,2,3,4,9,8,7,6,5,10,11,12,13,14];
    ctx.synthetic = 'ZXQWERTYUIOPASD';
    st.id = 'testcustom';
    st.players.forEach((p, n) => { p.name = names[n]; p.gems = 9; });
    [...path, 15,16,17,18,19,20,21,22,23,24].forEach((id, i) => {
      st.tiles[id] = { char: (ctx.synthetic + 'GBVLMNKCJF')[i], mult: mults[i] || null, gem: i < 9 };
    });
    c.load(st);
    const g = game();
    assert(!play(path).isValid);
    const before = run('findBestWord(game.tiles)');
    assert(run('addCustomWord(synthetic)'));
    const score = g.calculateCurrentScore();
    assert.deepEqual([score.isValid, score.wordMult, score.longBonus, score.gemCount], [true, 6, 50, 9]);
    const withCustom = run('findBestWord(game.tiles)');
    assert.equal(withCustom.word, ctx.synthetic);
    assert.equal(withCustom.score, score.score);
    run('removeCustomWord(synthetic)');
    assert(!g.calculateCurrentScore().isValid);
    assert.deepEqual(run('findBestWord(game.tiles)'), before);
    assert(run('addCustomWord(synthetic)'));
    record('custom dictionary', { before, withCustom, score });
    g.submitWord();
    assert.equal(g.players[0].gems, 10);
    snapshot('custom word submission');
    run('removeCustomWord(synthetic)');
  }

  let words = 0, shifts = 0, high = 0;
  const seeds = [0xaad65d13, 0x22ff171f, 0xd98a0330];
  for (const [i, cfg] of rules.entries()) for (const s of seeds) for (const first of [0, 1]) {
    const id = 'match ' + [i, s, first].join('/');
    let g = fresh(first ? s ^ 0x65a51cf7 : s, cfg, first);
    snapshot(id + ' start');
    for (let n = 0; n < 10; n++) {
      assert.equal(g.turnIndex, (first + n) % 2);
      assert.equal(g.round, Math.floor(n / 2) + 1);
      assert.equal(g.over, false);
      const options = run('findWordCandidates(game.tiles)');
      assert(options.length > 0);
      const best = run('findBestWord(game.tiles)'), swap = run('findBestWordWithSwap(game.tiles)');
      record(id + ' solver ' + n, [best, swap, options.length, digest(options)]);
      const selected = n % 3 === 1 ? options[Math.floor(options.length / 2)] : best;
      const result = play(selected.ids);
      assert.equal(result.score, selected.score); assert.equal(result.word, selected.word); assert(result.isValid);
      const p = g.currentPlayer, balance = p.gems;
      now += 30_000;
      g.submitWord();
      assert.equal(p.gems, Math.min(config().maxGems, balance + result.gemCount));
      assert.equal(g.tiles.filter(t => t.hasGem).length, config().boardGemCount);
      assert.equal(g.turns.length, n + 1);
      const refill = g.lastTurn.steps.at(-1).b;
      if (n === 0 && refill !== g.lastTurn.end) shifts++;
      if (n > 0 && n % 2 === 0) assert.equal(refill, g.lastTurn.end);
      snapshot(id + ' turn ' + n);
      words++; if (result.score >= 90) high++;
      if (n === 4) { c.load(packed(g.serialize())); g = game(); snapshot(id + ' resume'); }
    }
    assert(g.over);
    const replays = run(`game.turns.map(t =>
      replayFrames(t,game.players).map(f => [f.b, f.sel, f.mark, f.fresh]))`);
    assert.equal(replays.length, 10);
    replays.forEach((frames, t) => {
      assert.equal(frames[0][0], g.turns[t].start);
      assert.equal(frames.at(-1)[0], g.turns[t].end);
    });
    record(id + ' replay boards and paths', digest(replays));
    for (const p of g.players) {
      assert.equal(p.wordsPlayed.length, 5);
      assert.equal(p.score, p.wordsPlayed.reduce((sum, w) => sum + w.score, p.gems));
      assert.equal(p.totalGems, p.wordsPlayed.reduce((sum, w) => sum + w.gemCount, 0));
    }
    run('startRematch()');
    assert.notEqual(g.id, game().id); snapshot(id + ' rematch');
  }
  assert(shifts > 0 && high > 0);

  // Real ability handlers. Compare custom as well as standard costs, plus the
  // clock's 1s ticks, purchase, reload, zero transition and 800ms grace period.
  for (const [i, cfg] of [{}, { costs: { shuffle: 2, swap: 5, hint: 7, zoomies: 8, time: 2 },
    cocoAttackCost: 6, cocoAttackTime: 12, bonusTime: 9 }].entries()) {
    for (const ability of ['shuffle', 'zoomies', 'hint', 'swap', 'time']) {
      const id = 'ability ' + i + ' ' + ability;
      const g = fresh(0x76d526ab, { ...cfg, startGems: 10 });
      const p = g.currentPlayer, q = g.nonActivePlayer, cost = config().costs[ability];
      const initial = run('boardCode(game.tiles)');
      p.gems = cost - 1; g.useAbility(ability);
      assert.equal(p.gems, cost - 1); assert(!g.pendingSwap);
      p.gems = 10; g.useAbility(ability);
      if (ability === 'shuffle') run('confirmShuffle()');
      if (ability === 'zoomies') run('confirmZoomies()');
      if (ability === 'swap') {
        g.handleTileClick(6); now += 500;
        g.performSwap(g.tiles[6].char === 'Z' ? 'A' : 'Z');
      }
      if (ability === 'time') {
        assert.equal(p.gems, 10);
        g.cocoAttack(); g.cocoAttack();
        assert.equal(q.gems, 10 - config().cocoAttackCost);
        assert.equal(g.timeLeft, config().cocoAttackTime);
        assert.equal(c.timers.get(g.timerInterval).ms, 1000);
        c.fire(g.timerInterval); c.fire(g.timerInterval);
        g.useAbility('time');
        assert.equal(g.timeLeft, config().cocoAttackTime - 2 + config().bonusTime);
      }
      assert.equal(p.gems, 10 - cost);
      assert.equal(p.abilityLog[1].gemsSpent, cost);
      snapshot(id);
      if (ability === 'swap') {
        g.requestUndoSwap(); g.requestUndoSwap();
        assert.equal(p.gems, 10); assert.equal(run('boardCode(game.tiles)'), initial);
        snapshot(id + ' refunded once');
      }
      if (ability === 'time') {
        c.load(packed(g.serialize()));
        const resumed = game();
        assert.equal(resumed.timeLeft, g.timeLeft);
        for (let t = resumed.timeLeft; t > 0; t--) {
          c.fire(resumed.timerInterval); assert.equal(resumed.timeLeft, t - 1);
        }
        assert.equal(c.timers.get(resumed._expireTimer).ms, 800);
        assert.equal(resumed.turnIndex, 0);
        c.fire(resumed._expireTimer); assert.equal(resumed.turnIndex, 1);
        snapshot(id + ' timeout');
      }
    }
  }

  let ai = 0, passes = 0, swaps = 0;
  for (const original of ['sleepy', 'cozy', 'zoomies']) for (const s of [...seeds, 1]) for (const funds of [0, 10]) {
    const mood = original==='cozy' ? classic : original;
    prepare(s, { solo: { active: true, mood }, startGems: funds });
    ctx.options = { seats: [{ name: 'Coco', isCoco: true, mood }, { name: names[1] }] };
    const g = run('game=new Game(options)');
    if (s === 1) {
      // A board with no free word. Only a funded, awake Coco can buy a play.
      const st = packed(g.serialize()); st.tl = null;
      st.tiles.forEach(t => { t.char = 'Q'; });
      c.load(st);
    }
    const solo = game(), steps = [];
    while (solo.currentPlayer.isCoco) {
      assert(steps.length < 80, 'Coco must finish');
      assert.equal(solo._aiTimers.size, 1);
      const [timer] = solo._aiTimers, { ms } = c.timers.get(timer);
      now += ms; c.fire(timer);
      steps.push([ms, [...solo.selection], solo.players[0].gems]);
    }
    const id = 'Coco ' + [original, s, funds].join('/');
    record(id + ' pace and path', steps);
    snapshot(id + ' result');
    const actions = solo.lastTurn.steps.map(step => step.k);
    if (s === 1) assert.equal(actions.includes('pass'), !funds || mood === 'sleepy');
    ai++; if (actions.includes('pass')) passes++; if (actions.includes('swap')) swaps++;
  }
  assert(passes > 0 && swaps > 0);
  console.log('  ' + results.length + ' observations, SHA-256 ' + digest(results));
  console.log('  ' + words / 10 + ' five-round matches, ' + words + ' plays, ' + high + ' scoring 90+, ' +
    shifts + ' first-turn treat shifts, ' + ai + ' AI turns (' + swaps + ' swaps, ' + passes + ' passes)');
  return results;
}

const refs = process.argv.slice(2);
if (!refs.length) refs.push(null);
const expected = exercise(await source(reference));
for (const ref of refs) {
  const actual = exercise(await source(ref));
  assert.equal(actual.length, expected.length);
  for (const [i, [caseName, outcome]] of expected.entries()) {
    assert.equal(actual[i][0], caseName);
    try { assert.deepEqual(actual[i][1], outcome); }
    catch (error) { console.error('Changed outcome in ' + caseName); throw error; }
  }
  console.log('  PASS — v102 matches, abilities and all three original strategies agree');
}
