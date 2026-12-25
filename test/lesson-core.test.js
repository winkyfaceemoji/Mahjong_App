// The lesson plan: every generated question must be answerable, and answered correctly by the real rules.
const assert = require('assert');
const M = require('../mahjong');
const { scoreWin } = require('../scoring');
let passed = 0;
function check(name, fn) { try { fn(); passed++; console.log('  ✓', name); }
  catch (e) { console.error('  ✗', name, '\n   ', e.message); process.exitCode = 1; } }

(async () => {
  const L = await import('../public/shared/lesson-core.js');
  const C = await import('../public/shared/coach-core.js');
  const many = (id, fn, n = 150) => { for (let i = 0; i < n; i++) fn(L.makeQuestion(id, i % 2 === 1), i); };
  const key = t => `${t.suit}${t.value}`;
  const lessons = L.STEPS.filter(s => s.lesson);

  check('the plan is 9 lessons then 3 table steps, in four stages', () => {
    assert.strictEqual(lessons.length, 9);
    assert.deepStrictEqual(L.STEPS.slice(9).map(s => s.id), ['coach', 'hint', 'solo']);
    assert.strictEqual(new Set(L.STEPS.map(s => s.stage)).size, 4);
  });
  for (const { id } of lessons) check(`${id}: has a right and a wrong answer, explains both, never uses a fifth copy`, () => many(id, q => {
    const n = q.options.length, picks = q.pick === 3
      ? q.options.flatMap((_, a) => q.options.flatMap((_, b) => q.options.map((_, c) => [a, b, c]))).filter(([a, b, c]) => a < b && b < c)
      : q.options.map((_, i) => [i]);
    const ok = picks.filter(p => q.right(p)), no = picks.filter(p => !q.right(p));
    assert.ok(n >= 2 && ok.length && no.length, `${ok.length} right, ${no.length} wrong`);
    assert.ok(q.ask && q.why(ok[0]).length > 5 && q.wrong(no[0]).length > 5);
    const count = {}; for (const t of q.hand) { count[key(t)] = (count[key(t)] || 0) + 1; assert.ok(count[key(t)] <= 4, key(t)); }
  }, 80));
  check('set questions agree with the game: the tapped tile makes a pong or chow', () => many('sets', q => {
    q.options.forEach((o, i) => {
      const [t] = o.tiles, [a, b] = q.hand, vs = [t, a, b].map(x => x.value).sort();
      const real = [t, a, b].every(x => key(x) === key(a)) || ([t, a, b].every(x => x.suit === a.suit) && typeof t.value === 'number' && vs[1] === vs[0] + 1 && vs[2] === vs[1] + 1);
      assert.strictEqual(q.right([i]), real);
    });
  }));
  check('win questions agree with the real rules', () => {
    let yes = 0;
    many('win', q => { const w = M.checkWin(q.hand, []); yes += w; assert.strictEqual(q.right([0]), w); }, 200);
    assert.ok(yes > 60 && yes < 140, `${yes} of 200 are wins`);
  });
  check('waiting questions agree with the real rules', () => many('wait', q => {
    const melds = Array.from({ length: (13 - q.hand.length) / 3 }, () => ({ type: 'pong', tiles: [] }));
    q.options.forEach((o, i) => assert.strictEqual(q.right([i]), M.checkWin([...q.hand, o.tiles[0]], melds)));
  }));
  check('take-or-pass is a real choice about half the time', () => {
    let take = 0; many('claim', q => { take += q.right([0]); }, 100);
    assert.ok(take > 25 && take < 75, `${take} of 100 are takes`);
  });
  check('hand names match what the score screen calls them', () => {
    const names = {};
    many('name', q => {
      const right = q.options.find((_, i) => q.right([i])).label; names[right] = 1;
      const r = scoreWin({ hand: q.hand, melds: [] });
      assert.ok(JSON.stringify(r).includes(right), `${right} not in ${JSON.stringify(r)}`);
    });
    assert.strictEqual(Object.keys(names).length, 4);
  });
  check('playing again gives different questions', () => {
    for (const { id } of lessons) {
      const s = new Set(); many(id, q => s.add(q.ask + q.hand.map(key) + q.options.map(o => o.label || o.tiles.map(key))), 20);
      assert.ok(s.size > 12, `${id}: ${s.size} of 20 differ`);
    }
  });
  check('a round is 8 questions; a missed one comes back; 7 first-try answers finish it', () => {
    const r = L.newRound('tiles'), first = r.question();
    r.miss(); r.miss(); r.next();
    for (let i = 0; i < 7; i++) { assert.strictEqual(r.over(), false); r.next(); }
    assert.strictEqual(r.over(), false); assert.strictEqual(r.question(), first); r.next();
    assert.strictEqual(r.over(), true); assert.strictEqual(r.score(), 7); assert.strictEqual(r.passed(), true);
    const bad = L.newRound('tiles'); bad.miss(); bad.next(); bad.miss(); bad.next(); while (!bad.over()) bad.next();
    assert.strictEqual(bad.score(), 6); assert.strictEqual(bad.passed(), false);
  });
  check('take it or pass agrees with the coach over every legal claim', () => {
    const G = require('../mahjong');
    for (let i = 0; i < 1500; i++) {
      const q = L.makeQuestion('claim', i % 2 === 1), melds = q.hand.length === 13 ? [] : [{}, {}], d = q.offer, opts = [];
      const same = q.hand.filter(t => C.kind(t) === C.kind(d));
      if (same.length >= 2) opts.push({ type: 'pong', use: same.slice(0, 2) });
      if (same.length === 3) opts.push({ type: 'kong', use: same });
      for (const o of G.getChowOptions(q.hand, d)) opts.push({ type: 'chow', use: o.filter(t => t !== d) });
      const take = C.adviseClaim(q.hand, melds, d, opts).best !== 'pass';
      assert.strictEqual(q.right([0]), take, q.hand.map(C.tileName).join(', ') + ' + ' + C.tileName(d));
    }
  });
  check('table steps need enough good throws', () => {
    assert.strictEqual(L.tablePass('coach', 0, 3), true);
    assert.strictEqual(L.tablePass('hint', 7, 10), true); assert.strictEqual(L.tablePass('hint', 6, 10), false);
    assert.strictEqual(L.tablePass('solo', 8, 10), true); assert.strictEqual(L.tablePass('solo', 7, 10), false);
    assert.strictEqual(L.tablePass('solo', 4, 4), false);
  });
  check('questions are quick to make', () => {
    for (const { id } of lessons) { const t = Date.now(); many(id, () => {}, 20); assert.ok(Date.now() - t < 3000, `${id} ${Date.now() - t}ms`); }
  });
  console.log(`\n${passed} lesson-core checks passed`);
})();
