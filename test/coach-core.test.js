// Hand reading for the coach, the lessons and the bots. Expected values are worked by hand.
const assert = require('assert');
let passed = 0;
function check(name, fn) { try { fn(); passed++; console.log('  ✓', name); }
  catch (e) { console.error('  ✗', name, '\n   ', e.message); process.exitCode = 1; } }
const S = { m: 'man', p: 'pin', b: 'bam', w: 'wind', d: 'dragon' };
const V = { E: 'east', S: 'south', W: 'west', N: 'north', R: 'red', G: 'green', H: 'white' };
let id = 0;
const T = s => s.split(' ').map(x => ({ suit: S[x[0]], value: V[x[1]] || +x[1], id: id++ }));

(async () => {
  const C = await import('../public/shared/coach-core.js');
  const M = require('../mahjong');
  const B = require('../bot');
  const away = s => C.away(T(s));

  check('counts tiles from ready', () => {
    assert.strictEqual(away('m1 m2 m3 m4 m5 m6 p1 p2 p3 b5 b5 b5 wE wE'), -1);
    assert.strictEqual(away('m1 m2 m3 m4 m5 m6 p1 p2 p3 b5 b5 b5 wE'), 0);
    assert.strictEqual(away('m1 m2 m3 m4 m5 m6 p1 p2 wE wE b5 b5 b5'), 0);
    assert.strictEqual(away('m1 m1 m3 m3 p5 p5 b2 b2 b9 b9 wE wE dR'), 0);
    assert.strictEqual(away('m1 m4 m7 p1 p4 p7 b1 b4 b7 wE wS wW wN'), 6);
  });
  check('ignores seven pairs when the ruleset forbids them', () => {
    const h = T('m1 m1 m3 m3 p5 p5 b2 b2 b9 b9 wE wE dR');
    assert.ok(C.away(h, [], false) > 0);
  });
  check('counts melds already on the table', () => {
    assert.strictEqual(C.away(T('p4 p5 wE wE'), [{}, {}, {}]), 0);
  });
  check('never calls a hand finished unless the rules agree', () => {
    for (let i = 0; i < 3000; i++) {
      const suit = M.shuffle(M.createDeck().filter(t => t.suit === 'man' || t.suit === 'wind')).slice(0, 14);
      if (new Set(suit.map(t => `${t.suit}${t.value}`)).size === 13 ) continue;
      assert.strictEqual(C.away(suit) === -1, M.checkWin(suit, []), suit.map(C.tileName).join());
    }
  });
  check('throws the lonely tile and says why', () => {
    const h = T('m1 m2 m3 p4 p5 p6 b2 b3 b4 b7 b7 p8 p9 wN'), r = C.rankDiscards(h)[0];
    assert.strictEqual(C.tileName(r.tile), 'North wind');
    assert.match(C.whyThrow(r, h), /7 of dots/);
  });
  check('tiles already on the table count as gone', () => {
    const h = T('m1 m2 m3 p4 p5 p6 b2 b3 b4 b7 b7 p8 p9 wN');
    const seen = C.countsOf(T('p7 p7 p7'));
    assert.strictEqual(C.rankDiscards(h, [], null)[0].total, 4);
    assert.strictEqual(C.rankDiscards(h, [], seen)[0].total, 1);
  });
  check('takes a tile that helps, passes one that does not', () => {
    const [d] = T('p7');
    const h = T('m1 m2 m3 p5 p6 b2 b3 b4 b9 b9 wE wS dR');
    assert.strictEqual(C.adviseClaim(h, [], d, [{ type: 'chow', use: h.slice(3, 5) }]).best, 'chow');
    const done = T('m1 m2 m3 p6 p7 p8 b2 b3 b4 b9 b9 wE wE');
    assert.strictEqual(C.adviseClaim(done, [], d, [{ type: 'chow', use: [done[3], done[5]] }]).best, 'pass');
  });
  check('a hard bot passes a claim that breaks a finished run', () => {
    const hand = T('m1 m2 m3 p6 p7 p8 b2 b3 b4 b9 b9 b5 b6');
    assert.strictEqual(B.decideClaim(hand, [], T('p7')[0], true, 'hard'), null);
  });
  check('every bot takes a win', () => {
    const hand = T('m1 m2 m3 p6 p7 p8 b2 b3 b4 b9 b9 wE wE');
    for (const l of ['easy', 'normal', 'hard']) assert.deepStrictEqual(B.decideClaim(hand, [], T('wE')[0], false, l), { type: 'win' });
  });
  check('only the best throw is called the most helpful', () => {
    const h = T('m4 m6 m7 m8 p1 p2 p3 p6 p7 p7 p8 b2 b3 b3'), r = C.rankDiscards(h), top = r[0];
    const other = r.find(x => C.isGoodThrow(x, top) && x.total < top.total);
    assert.ok(other, 'two good throws with different counts');
    assert.match(C.whyThrow(top, h, top), /the most/);
    assert.doesNotMatch(C.whyThrow(other, h, top), /the most/);
  });
  check('a weaker discard is explained by what it broke', () => {
    const h = T('m4 m5 p2 p2 p6 p7 p8 b1 b1 b1 b5 b6 b7 wN'), r = C.rankDiscards(h), best = r[0];
    const why = n => C.whyWorse(r.find(x => C.kind(x.tile) === C.kind(T(n)[0])), best, h);
    assert.strictEqual(best.tile.value, 'north');
    assert.match(why('p2'), /pair/); assert.match(why('b1'), /triplet/); assert.match(why('m4'), /5 of characters/);
  });
  check('between two lone winds, the worthless one goes first', () => {
    const h = T('wE m2 m3 m4 p5 p6 p7 b2 b3 b4 b7 b8 p9 p9'.replace('p9 p9', 'p9 wN')), east = C.kind(T('wE')[0]);
    assert.strictEqual(C.tileName(C.rankDiscards(h, [], null, true, [east]).filter(r => r.tile.suit === 'wind')[0].tile), 'North wind');
  });
  check('choosing a throw stays quick', () => {
    const t0 = Date.now();
    for (let i = 0; i < 100; i++) C.rankDiscards(M.shuffle(M.createDeck().filter(t => t.suit !== 'flower')).slice(0, 14));
    assert.ok((Date.now() - t0) / 100 < 40, `${(Date.now() - t0) / 100}ms each`);
  });
  console.log(`\n${passed} coach-core checks passed`);
})();
