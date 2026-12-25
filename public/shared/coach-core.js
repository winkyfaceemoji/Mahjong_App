// Pure hand-reading core (no DOM, sockets or game imports). Shared by the coach and the bots.
// "away" = how many useful tiles a hand still needs before it is ready (0 = ready, -1 = complete).
const BASE = { man: 0, pin: 9, bam: 18 };
const HONOR = { east: 27, south: 28, west: 29, north: 30, red: 31, green: 32, white: 33 };
export const kind = t => (t.suit in BASE ? BASE[t.suit] + t.value - 1 : HONOR[t.value]);
export function countsOf(tiles) {
  const c = new Array(34).fill(0);
  for (const t of tiles) if (t && t.suit !== 'flower' && t !== 'back') c[kind(t)]++;
  return c;
}
// Per suit (or honours): for each (sets, pair) the most partial sets possible. Memoised on the counts.
const memo = new Map();
function suitTable(c, honor) {
  const key = (honor ? 'h' : 's') + c.join('');
  let r = memo.get(key);
  if (r) return r;
  r = Array.from({ length: 10 }, () => -1); // index sets + 5*pair → max partials
  const a = [...c];
  const go = (i, sets, part, pair) => {
    while (i < a.length && a[i] === 0) i++;
    if (i === a.length) { const k = sets + 5 * pair; if (sets < 5 && part > r[k]) r[k] = part; return; }
    if (a[i] >= 3) { a[i] -= 3; go(i, sets + 1, part, pair); a[i] += 3; }
    if (!honor && i < 7 && a[i + 1] && a[i + 2]) { a[i]--; a[i + 1]--; a[i + 2]--; go(i, sets + 1, part, pair); a[i]++; a[i + 1]++; a[i + 2]++; }
    if (a[i] >= 2) {
      a[i] -= 2; if (!pair) go(i, sets, part, 1); go(i, sets, part + 1, pair); a[i] += 2;
    }
    if (!honor && i < 8 && a[i + 1]) { a[i]--; a[i + 1]--; go(i, sets, part + 1, pair); a[i]++; a[i + 1]++; }
    if (!honor && i < 7 && a[i + 2]) { a[i]--; a[i + 2]--; go(i, sets, part + 1, pair); a[i]++; a[i + 2]++; }
    const n = a[i]; a[i] = 0; go(i + 1, sets, part, pair); a[i] = n;
  };
  go(0, 0, 0, 0);
  if (memo.size > 60000) memo.clear();
  memo.set(key, r);
  return r;
}
export function awayFromCounts(c, melds = 0, pairsOk = true) {
  const need = 4 - melds;
  let acc = [[0, 0, 0]];
  for (const [s, e, h] of [[0, 9, 0], [9, 18, 0], [18, 27, 0], [27, 34, 1]]) {
    const t = suitTable(c.slice(s, e), h), best = new Map();
    for (const [S, P, H] of acc) for (let k = 0; k < 10; k++) {
      if (t[k] < 0) continue;
      const S2 = S + (k % 5), H2 = H + (k >= 5 ? 1 : 0);
      if (S2 > need || H2 > 1) continue;
      const id = S2 * 2 + H2, P2 = P + t[k];
      if (!best.has(id) || best.get(id)[1] < P2) best.set(id, [S2, P2, H2]);
    }
    acc = [...best.values()];
  }
  let min = 8;
  for (const [S, P, H] of acc) min = Math.min(min, 2 * (need - S) - Math.min(P, need - S) - H);
  if (melds === 0 && pairsOk) { // seven pairs
    let pairs = 0, kinds = 0;
    for (const n of c) { if (n) kinds++; if (n >= 2) pairs++; }
    min = Math.min(min, 6 - pairs + Math.max(0, 7 - kinds));
  }
  return min;
}
export const away = (hand, melds = [], pairsOk = true) => awayFromCounts(countsOf(hand), melds.length, pairsOk);

// Tiles that bring a 13-tile hand closer, with how many of each are still unseen.
export function helpful(c, melds, seen, pairsOk = true) {
  const now = awayFromCounts(c, melds, pairsOk), out = [];
  for (let k = 0; k < 34; k++) {
    const left = 4 - c[k] - (seen ? seen[k] : 0);
    if (left <= 0) continue;
    c[k]++; if (awayFromCounts(c, melds, pairsOk) < now) out.push({ kind: k, left }); c[k]--;
  }
  return { away: now, tiles: out, total: out.reduce((n, t) => n + t.left, 0) };
}
const links = (c, k) => {
  let s = (c[k] - 1) * 4;
  if (k < 27) for (const d of [-2, -1, 1, 2]) { const j = k + d; if (j >= 0 && Math.floor(j / 9) === Math.floor(k / 9)) s += c[j] ? 3 - Math.abs(d) : 0; }
  return s;
};
// Every possible discard, best first. `seen` = counts of tiles visible outside this hand;
// `scoring` = kinds whose triplet scores (own wind, round wind, dragons), kept longer when tied.
export function rankDiscards(hand, melds = [], seen = null, pairsOk = true, scoring = []) {
  const c = countsOf(hand), done = new Map();
  for (const t of hand) {
    if (t.suit === 'flower') continue;
    const k = kind(t); if (done.has(k)) continue;
    const link = links(c, k); c[k]--;
    const h = helpful(c, melds.length, seen, pairsOk); c[k]++;
    const edge = k >= 27 ? 0 : 4 - Math.abs((k % 9) - 4);
    done.set(k, { tile: t, away: h.away, helps: h.tiles, total: h.total, link, edge });
  }
  return [...done.values()].sort((a, b) => a.away - b.away || b.total - a.total || a.link - b.link || scoring.includes(kind(a.tile)) - scoring.includes(kind(b.tile)) || a.edge - b.edge);
}
// Is taking this discard worth it? Compares the hand before and after (with its best discard).
export function judgeClaim(hand, melds, use, discard, type, pairsOk = true) {
  const before = away(hand, melds, pairsOk);
  const rest = hand.filter(t => !use.includes(t));
  const m = [...melds, { type, tiles: [...use, discard] }];
  const after = type === 'kong' ? away(rest, m) : Math.min(...rankDiscards(rest, m).map(r => r.away));
  return { before, after, closer: after < before };
}
// Split a hand into finished sets, pairs, almost-sets and loose tiles, for showing as pictures.
export function groupHand(hand) {
  const c = countsOf(hand), out = { sets: [], pairs: [], almost: [], loose: [] };
  let best = null;
  const go = (i, g, score) => {
    while (i < 34 && !c[i]) i++;
    if (i === 34) { if (!best || score > best.score) best = { score, g: [...g] }; return; }
    const suited = i < 27, r = i % 9;
    const tryIt = (ks, type, v) => { ks.forEach(k => c[k]--); g.push([type, ks]); go(i, g, score + v); g.pop(); ks.forEach(k => c[k]++); };
    if (c[i] >= 3) tryIt([i, i, i], 'sets', 10);
    if (suited && r < 7 && c[i + 1] && c[i + 2]) tryIt([i, i + 1, i + 2], 'sets', 10);
    if (c[i] >= 2) tryIt([i, i], 'pairs', 4.5);
    if (suited && r < 8 && c[i + 1]) tryIt([i, i + 1], 'almost', r === 0 || r === 7 ? 3 : 4);
    if (suited && r < 7 && c[i + 2]) tryIt([i, i + 2], 'almost', 3);
    c[i]--; g.push(['loose', [i]]); go(i, g, score); g.pop(); c[i]++;
  };
  go(0, [], 0);
  const pool = hand.filter(t => t.suit !== 'flower');
  for (const [type, ks] of best.g) out[type].push(ks.map(k => pool.splice(pool.findIndex(t => kind(t) === k), 1)[0]));
  return out;
}

// ── Words for a learner ──────────────────────────────────────────────────────
export function tileName(t) {
  const suit = { man: 'characters', pin: 'dots', bam: 'bamboo' }[t.suit];
  if (suit) return `${t.value} of ${suit}`;
  const v = String(t.value);
  return t.suit === 'wind' ? `${v[0].toUpperCase()}${v.slice(1)} wind` : t.suit === 'dragon' ? `${v} dragon` : 'flower';
}
export function tileOfKind(k) {
  if (k < 27) return { suit: ['man', 'pin', 'bam'][Math.floor(k / 9)], value: (k % 9) + 1 };
  return k < 31 ? { suit: 'wind', value: ['east', 'south', 'west', 'north'][k - 27] } : { suit: 'dragon', value: ['red', 'green', 'white'][k - 31] };
}
const near = (c, k) => k < 27 && [-2, -1, 1, 2].some(d => k + d >= 0 && Math.floor((k + d) / 9) === Math.floor(k / 9) && c[k + d] > 0);
const list = names => names.length < 2 ? names.join('') : names.length > 3 ? `${names.slice(0, 3).join(', ')} or ${names.length - 3} more` : `${names.slice(0, -1).join(', ')} or ${names.at(-1)}`;

// A throw is good when it keeps the hand as close to winning as the best one and
// leaves at least 80% as many helpful tiles.
export const isGoodThrow = (r, best) => r.away === best.away && r.total >= best.total * 0.8;
export function whyThrow(r, hand, best = r) {
  const c = countsOf(hand), k = kind(r.tile);
  if (r.away === 0 && r.total > 0) return `then you win with the ${list(r.helps.map(h => tileName(tileOfKind(h.kind))))}`;
  if (c[k] === 1 && !near(c, k)) return 'nothing else in your hand goes with it';
  return r.total < best.total ? `it still leaves ${r.total} good draws` : `it leaves the most good draws: ${r.total} tiles help you`;
}
export function whyWorse(r, best, hand) {
  if (r.away === best.away) return `it left ${r.total} good draws, not ${best.total}`;
  const c = countsOf(hand), k = kind(r.tile);
  if (c[k] >= 3) return 'it broke up a triplet';
  if (c[k] === 2) return 'it broke up a pair';
  const d = [-1, 1, -2, 2].find(x => k < 27 && k + x >= 0 && Math.floor((k + x) / 9) === Math.floor(k / 9) && c[k + x]);
  return d ? `it worked with your ${tileName(tileOfKind(k + d))}` : 'it took you a step back from winning';
}
// The best answer to a discard you may take: { best: 'win'|'pong'|'chow'|'kong'|'pass', use }.
// options = [{ type, use }], the legal claims.
export function adviseClaim(hand, melds, discard, options) {
  if (options.some(o => o.type === 'win')) return { best: 'win', use: [] };
  const good = options.map(o => ({ ...o, ...judgeClaim(hand, melds, o.use, discard, o.type) }))
    .filter(o => o.closer).sort((a, b) => a.after - b.after)[0];
  return good ? { best: good.type, use: good.use } : { best: 'pass', use: [] };
}
