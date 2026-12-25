// The lesson plan (pure: no DOM or sockets). Each lesson makes endless questions; the answers come
// from the same hand-reading core as the coach, so lessons and table never disagree.
//
// Question: { ask, given, hand, options, pick, right(indices), why(indices), wrong(indices), show }
//   hand    = tiles the question is about (given: 'hand' shows it above the options,
//             'options' means the options ARE the hand)
//   options = [{ tiles } | { label }]; pick = how many to tap (1 or 3); show = groups to show after a right answer
import { kind, countsOf, away, helpful, rankDiscards, adviseClaim, groupHand, isGoodThrow, whyThrow, whyWorse, tileName, tileOfKind } from './coach-core.js';

const T = str => str.split(' ').map((x, i) => ({
  suit: { m: 'man', p: 'pin', b: 'bam', w: 'wind', d: 'dragon' }[x[0]],
  value: { E: 'east', S: 'south', W: 'west', N: 'north', R: 'red', G: 'green', H: 'white' }[x[1]] || +x[1], id: `x${i}` }));

// intro = rows of [title, words, tiles, captions?] shown before the first question.
export const STEPS = [
  { id: 'tiles', stage: 'Basics', title: 'Know the tiles', sub: 'Three suits, winds and dragons', pic: T('m1 p5 b3'), lesson: true, intro: [
    ['Characters', 'The number is on top.', T('m1 m2 m3 m4 m5 m6 m7 m8 m9'), [1, 2, 3, 4, 5, 6, 7, 8, 9]], ['Dots', 'Count the circles.', T('p1 p2 p3 p4 p5 p6 p7 p8 p9')],
    ['Bamboo', 'Count the sticks. The bird is the 1.', T('b1 b2 b3 b4 b5 b6 b7 b8 b9')], ['Winds', 'Four of them. They only match themselves.', T('wE wS wW wN'), ['East', 'South', 'West', 'North']], ['Dragons', 'The white one is an empty frame.', T('dR dG dH'), ['Red', 'Green', 'White']], ['Flowers', 'A bonus. Set aside, and you draw again.', [1, 2, 3, 4, 5, 6, 7, 8].map(value => ({ suit: 'flower', value, id: `f${value}` }))]] },
  { id: 'sets', stage: 'Basics', title: 'Make a set', sub: 'Sequences and triplets', pic: T('p3 p4 p5'), lesson: true, intro: [
    ['Sequence (chow)', 'Three in a row in one suit.', T('p3 p4 p5')], ['Triplet (pong)', 'Three of the same tile.', T('b7 b7 b7')], ['Winds and dragons', 'They only make triplets, never sequences.', T('wE wE wE')]] },
  { id: 'find', stage: 'Basics', title: 'Find the set', sub: 'Spot it inside a hand', pic: T('b7 b7 b7'), lesson: true, intro: [
    ['Look for neighbours', '5, 6 and 7 of dots make a set.', T('m2 p5 p6 p7 b9 wS')], ['Look for matches', 'Three South winds make a set.', T('m2 m9 b4 wS wS wS')]] },
  { id: 'shapes', stage: 'Patterns', title: 'Strong shapes', sub: 'Which pairs of tiles to keep', pic: T('m4 m5'), lesson: true, intro: [
    ['Open: the best', 'A 3 or a 6 finishes it: 8 tiles.', T('m4 m5')], ['Gap', 'Only a 5 finishes it: 4 tiles.', T('m4 m6')], ['Edge', 'Only a 3 finishes it: 4 tiles.', T('m1 m2')], ['Pair', 'Only 2 more are left.', T('m4 m4')]] },
  { id: 'win', stage: 'Patterns', title: 'Is it a win?', sub: 'Four sets and a pair', pic: T('dG dG dG'), lesson: true, intro: [
    ['A winning hand', 'Four sets and one pair: 14 tiles.', T('m1 m2 m3 p4 p5 p6 b2 b2 b2 dG dG dG wS wS')], ['Not yet', 'Three sets and a pair. The 4 and 5 of dots still need a third, and the North wind is spare.', T('m1 m2 m3 p4 p5 b2 b2 b2 dG dG dG wS wS wN')]] },
  { id: 'wait', stage: 'Patterns', title: 'What are you waiting for?', sub: 'Find the tile that wins', pic: T('p6 p7'), lesson: true, intro: [
    ['Waiting on a sequence', 'Two sets are already on the table. A 5 or an 8 of dots wins.', T('b2 b2 b2 p6 p7 wS wS')], ['Waiting on a pair', 'Two sets on the table. Another West wind wins.', T('b2 b3 b4 p7 p7 p7 wW')], ['Waiting on two pairs', 'Two sets on the table. A 9 of bamboo or an East wind wins.', T('m3 m4 m5 b9 b9 wE wE')]] },
  { id: 'throw', stage: 'Decisions', title: 'Choose what to discard', sub: 'Keep tiles that work together', pic: T('wN m4 m5'), lesson: true, intro: [
    ['Discard lonely tiles first', 'The North wind has no partner here.', T('m2 m3 m4 p5 p6 b7 b7 wN')], ['Then weak shapes', 'No lonely tiles here. 4 and 5 are open, 1 and 2 are an edge, so break those.', T('m4 m5 p1 p2 b4 b5 b7 b7')]] },
  { id: 'claim', stage: 'Decisions', title: 'Take it or pass', sub: 'When another tile really helps', pic: T('p5 p5 p5'), lesson: true, intro: [
    ['Take it', 'Someone discards a 7: it finishes your 5 and 6.', T('p5 p6')], ['Pass', 'You already have 6, 7, 8. Another 7 only breaks it up.', T('p6 p7 p8')], ['Who from', 'Triplets: from anyone. Sequences: only from the player before you.', T('p5 p5 p5')]] },
  { id: 'name', stage: 'Decisions', title: 'Name the hand', sub: 'Patterns that score more', pic: T('p1 p2 p3'), lesson: true, intro: [
    ['All Sequences: 1 faan', 'No triplets.', T('m1 m2 m3 p4 p5 p6 b2 b3 b4 b7 b8 b9 m5 m5')], ['All Triplets: 3 faan', 'No sequences.', T('m3 m3 m3 p8 p8 p8 b1 b1 b1 wN wN wN p2 p2')],
    ['Half Flush: 3 faan', 'One suit plus winds or dragons.', T('b1 b2 b3 b5 b6 b7 b9 b9 b9 wE wE wE dG dG')], ['Full Flush: 7 faan', 'One suit and nothing else.', T('p1 p2 p3 p3 p4 p5 p6 p7 p8 p7 p7 p7 p9 p9')]] },
  { id: 'coach', stage: 'At the table', title: 'With the coach', sub: 'Advice on every turn', pic: T('dR dR dR') },
  { id: 'hint', stage: 'At the table', title: 'With hints', sub: 'Advice only when you ask', pic: T('dG dG dG') },
  { id: 'solo', stage: 'At the table', title: 'On your own', sub: 'No help, just you', pic: T('wE wS wW') },
];
const NEED = { coach: 0, hint: 0.7, solo: 0.8 }, MIN_THROWS = 5;
export const tableNeed = id => NEED[id];
export const tablePass = (id, good, total) => id === 'coach' || (total >= MIN_THROWS && good / total >= NEED[id]);

// ── Random helpers ───────────────────────────────────────────────────────────
const rnd = n => Math.floor(Math.random() * n);
const pickOne = a => a[rnd(a.length)];
function mix(a) { const r = [...a]; for (let i = r.length - 1; i > 0; i--) { const j = rnd(i + 1); [r[i], r[j]] = [r[j], r[i]]; } return r; }
let id = 0;
const tile = k => ({ ...tileOfKind(k), id: `q${id++}` });
const toTiles = ks => [...ks].sort((a, b) => a - b).map(tile);
const legal = ks => { const c = {}; return ks.every(k => (c[k] = (c[k] || 0) + 1) <= 4); };
const run = (suit = rnd(3)) => { const s = suit * 9 + rnd(7); return [s, s + 1, s + 2]; };
const trip = (k = rnd(34)) => [k, k, k];
const anySet = () => rnd(4) ? run() : trip();
const pairOf = (k = rnd(34)) => [k, k];
function until(make) { for (let i = 0; i < 5000; i++) { const r = make(); if (r) return r; } throw new Error('no question found'); }
const others = (n, bad) => { const s = new Set(); while (s.size < n) { const k = rnd(34); if (!bad(k)) s.add(k); } return [...s]; };
const name = k => tileName(tileOfKind(k));
const single = ks => ks.map(k => ({ tiles: [tile(k)] }));
const the = t => `the ${tileName(t)}`;
const groups = hand => { const g = groupHand(hand); return [...g.sets, ...g.pairs, ...g.almost, ...g.loose]; };
const nearby = k => k >= 27 ? [27, 28, 29, 30, 31, 32, 33].filter(x => x !== k)
  : [-2, -1, 1, 2].map(d => k + d).filter(x => x >= 0 && Math.floor(x / 9) === Math.floor(k / 9)).concat([(k + 9) % 27, (k + 18) % 27]);

// ── The lessons ──────────────────────────────────────────────────────────────
const MAKE = {
  tiles(hard) {
    const k = rnd(34), ks = mix([k, ...(hard ? mix(nearby(k)).slice(0, 4) : others(3, x => x === k))]);
    const tip = k === 18 ? 'The bird is the 1 of bamboo.' : k < 9 ? 'The number is on top.' : k < 18 ? 'Count the circles.' : k < 27 ? 'Count the sticks.' : k < 31 ? 'Winds have one large blue character.' : k === 33 ? 'The white dragon is an empty frame.' : 'Dragons have one large character.';
    return { ask: `Click the ${name(k)}`, hand: [], options: single(ks), right: ([i]) => ks[i] === k, why: () => tip, wrong: ([i]) => `That is the ${name(ks[i])}.` };
  },
  sets(hard) {
    const triplet = rnd(3) === 0, s = rnd(3) * 9 + rnd(7), gapAt = hard ? pickOne([0, 1, 1, 2]) : pickOne([0, 2]);
    const have = triplet ? pairOf() : [0, 1, 2].filter(x => x !== gapAt).map(x => s + x);
    const fits = k => triplet ? k === have[0] : k < 27 && Math.floor(k / 9) === Math.floor(have[0] / 9) && !have.includes(k)
      && Math.max(k, ...have) - Math.min(k, ...have) === 2;
    const good = triplet ? have[0] : s + gapAt;
    const bad = hard ? mix(nearby(good).filter(k => !fits(k))).slice(0, 4) : others(3, fits);
    const ks = mix([good, ...bad]);
    return { ask: 'Click the tile that finishes this set', given: 'hand', hand: toTiles(have), options: single(ks), right: ([i]) => fits(ks[i]),
      why: () => triplet ? 'Three of the same tile is a triplet.' : 'Three in a row in one suit is a sequence.',
      wrong: ([i]) => ks[i] >= 27 && !triplet ? 'Winds and dragons never make sequences.' : !triplet && Math.floor(ks[i] / 9) !== Math.floor(have[0] / 9) ? 'All three tiles must be the same suit.' : triplet ? 'A triplet needs the same tile again.' : 'Those three are not in a row.' };
  },
  find(hard) {
    const hand = until(() => { const ks = [...anySet(), ...Array.from({ length: hard ? 7 : 4 }, () => rnd(34))]; return legal(ks) && toTiles(ks); });
    const isSet = p => { const k = p.map(i => kind(hand[i])).sort((a, b) => a - b);
      return k[0] === k[2] || (k[2] < 27 && k[1] === k[0] + 1 && k[2] === k[0] + 2 && Math.floor(k[0] / 9) === Math.floor(k[2] / 9)); };
    return { ask: 'Click the three tiles that make a set', given: 'options', hand, options: hand.map(t => ({ tiles: [t] })), pick: 3, right: isSet,
      why: p => kind(hand[p[0]]) === kind(hand[p[1]]) ? 'That is a triplet.' : 'That is a sequence.', wrong: () => 'Those three are not a set. Look for three in a row in one suit, or three the same.' };
  },
  shapes(hard) {
    const make = { // [tiles, helpful tiles left, words]
      open: () => { const s = rnd(3) * 9 + 1 + rnd(6); return [[s, s + 1], 8, `the ${name(s - 1)} and the ${name(s + 2)}`]; },
      gap: () => { const s = rnd(3) * 9 + rnd(7); return [[s, s + 2], 4, `the ${name(s + 1)}`]; },
      edge: () => { const s = rnd(3) * 9, hi = rnd(2); return hi ? [[s + 7, s + 8], 4, `the ${name(s + 6)}`] : [[s, s + 1], 4, `the ${name(s + 2)}`]; },
      pair: () => { const k = rnd(34); return [[k, k], 2, `another ${name(k)}`]; },
      apart: () => { const s = rnd(3) * 9 + rnd(5); return [[s, s + 4], 0, '']; },
    };
    const kinds = hard ? mix(['open', 'gap', 'edge', 'pair']) : mix(['open', ...mix(['gap', 'edge', 'pair', 'apart']).slice(0, 2)]);
    if (!hard && rnd(3) === 0) kinds.splice(0, 3, ...mix([pickOne(['gap', 'edge']), 'pair', 'apart']));
    const sh = kinds.map(k => make[k]()), top = Math.max(...sh.map(s => s[1]));
    const says = s => s[1] ? `Only ${s[2]} ${s[1] === 8 ? 'finish' : 'finishes'} that one: ${s[1]} tiles.` : 'Those two are too far apart to make a set.';
    return { ask: 'Click the shape with the most ways to become a set', hand: [], options: sh.map(s => ({ tiles: toTiles(s[0]) })), right: ([i]) => sh[i][1] === top,
      why: ([i]) => `${sh[i][2][0].toUpperCase()}${sh[i][2].slice(1)} ${top === 8 ? 'both finish' : 'finishes'} it: ${top} tiles.`, wrong: ([i]) => says(sh[i]) };
  },
  win(hard) {
    const yes = rnd(2) === 0;
    const hand = until(() => {
      const ks = [...anySet(), ...anySet(), ...anySet(), ...anySet(), ...pairOf()];
      if (!yes) { const i = rnd(14); ks[i] = pickOne(nearby(ks[i])); }
      if (!legal(ks)) return null;
      const h = toTiles(ks); return (away(h) === -1) === yes && h;
    });
    const g = groupHand(hand);
    return { ask: 'Is this a winning hand?', given: 'hand', hand, split: hard ? null : groups(hand), options: [{ label: 'Yes, it wins' }, { label: 'Not yet' }], right: ([i]) => (i === 0) === yes, show: hard ? groups(hand) : null,
      why: () => yes ? 'Four sets and a pair.' : `${g.sets.length === 4 ? 'Four sets, but no pair' : `Only ${g.sets.length} finished sets`}.`,
      wrong: () => yes ? 'Look again: every tile belongs to a set or the pair.' : 'Look again: some tiles are not in a set or the pair.' };
  },
  wait(hard) {
    const n = hard ? 3 : 1;
    return until(() => {
      const ks = [...Array.from({ length: n + 1 }, anySet).flat(), ...pairOf()];
      if (!legal(ks)) return null;
      ks.splice(rnd(ks.length), 1);
      const c = countsOf(toTiles(ks)), melds = 3 - n, h = helpful(c, melds);
      if (h.away !== 0 || !h.total) return null;
      const wins = h.tiles.map(t => t.kind), good = pickOne(wins);
      const near = mix([...new Set(ks.flatMap(nearby))].filter(k => !wins.includes(k) && c[k] < 4)).slice(0, hard ? 4 : 3);
      if (near.length < 3) return null;
      const opts = mix([good, ...near]), hand = toTiles(ks), said = wins.map(name);
      return { ask: melds ? 'Two sets are already on the table. Click the tile that wins' : 'Click the tile that wins', given: 'hand', hand, options: single(opts), right: ([i]) => wins.includes(opts[i]),
        show: null, showWith: i => groups([...hand, tile(opts[i])]),
        why: () => said.length === 1 ? 'That is the only tile that wins.' : `You win with ${said.length} different tiles: the ${said.slice(0, -1).join(', the ')} or the ${said.at(-1)}.`,
        wrong: ([i]) => `The ${name(opts[i])} leaves tiles without a set.` };
    });
  },
  throw(hard) {
    return until(() => {
      const n = hard ? 14 : 8, melds = hard ? [] : [{}, {}], ks = [...anySet(), ...(hard ? anySet() : []), ...pairOf()];
      while (ks.length < n) { const s = rnd(3) * 9 + rnd(8); if (rnd(2) && ks.length < n - 1) ks.push(s, s + 1); else ks.push(rnd(34)); }
      if (!legal(ks)) return null;
      const hand = toTiles(ks), r = rankDiscards(hand, melds), best = r[0];
      if (best.away < 0 || away(hand, melds) < 0) return null;
      const by = i => r.find(x => kind(x.tile) === kind(hand[i])), good = i => isGoodThrow(by(i), best);
      if (hand.filter((_, i) => good(i)).length > (hard ? 3 : 2)) return null;
      return { ask: melds.length ? 'Two sets are already on the table. Click the tile to discard' : 'Click the tile to discard', given: 'options', hand, options: hand.map(t => ({ tiles: [t] })), right: ([i]) => good(i),
        why: ([i]) => cap(`${whyThrow(by(i), hand, best)}.`), wrong: ([i]) => cap(`${the(hand[i])} is worth keeping: ${whyWorse(by(i), best, hand).replace(/^it took/, 'discarding it takes').replace(/^it left/, 'discarding it leaves').replace(/^it broke/, 'discarding it breaks').replace(/^it worked/, 'it works')}.`) };
    });
  },
  claim(hard) {
    const want = rnd(2) === 0;
    return until(() => {
      const n = hard ? 13 : 7, melds = hard ? [] : [{}, {}], ks = [...anySet(), ...(hard ? anySet() : [])];
      while (ks.length < n) { const s = rnd(3) * 9 + rnd(8); if (rnd(2) && ks.length < n - 1) ks.push(s, s + 1); else { const k = rnd(34); ks.push(k); if (rnd(2) && ks.length < n) ks.push(k); } }
      const triplet = rnd(2) === 0, hand = toTiles(ks), d = pickOne(ks) + (triplet ? 0 : pickOne([-1, 1]));
      if (d < 0 || d > 33 || !legal([...ks, d]) || away(hand, melds) < 1) return null;
      // Every legal way to take it, judged as the coach would at the table.
      const got = k => hand.find(t => kind(t) === k), same = hand.filter(t => kind(t) === d), ways = [];
      if (same.length >= 2) ways.push({ type: 'pong', use: same.slice(0, 2) });
      if (same.length === 3) ways.push({ type: 'kong', use: same });
      if (d < 27) for (const [a, b] of [[-2, -1], [-1, 1], [1, 2]]) {
        const row = k => k >= 0 && Math.floor(k / 9) === Math.floor(d / 9);
        if (row(d + a) && row(d + b) && got(d + a) && got(d + b)) ways.push({ type: 'chow', use: [got(d + a), got(d + b)] });
      }
      if (!ways.length) return null;
      const dt = tile(d), { best, use } = adviseClaim(hand, melds, dt, ways), yes = best !== 'pass';
      if (yes !== want) return null;
      return { ask: `${melds.length ? 'Two sets are already on the table. ' : ''}The player before you discards this. Take it?`, given: 'hand', hand, offer: dt, options: [{ label: 'Take it' }, { label: 'Pass' }], right: ([i]) => (i === 0) === yes,
        show: yes ? [[...use, dt].sort((a, b) => kind(a) - kind(b))] : groups(hand),
        why: () => yes ? 'It finishes a set and brings you closer to winning.' : 'Taking it would not bring you closer, and it shows everyone part of your hand.',
        wrong: () => yes ? 'Look again: it finishes a set you need.' : 'Not this time: taking it leaves you no closer to winning.' };
    });
  },
  name(hard) {
    const type = pickOne(['All Sequences', 'All Triplets', 'Half Flush', 'Full Flush']), s = rnd(3), honor = () => 27 + rnd(7), inSuit = () => s * 9 + rnd(9);
    const WHY = { 'All Sequences': 'Four sequences and no triplet: 1 faan.', 'All Triplets': 'Four triplets and no sequence: 3 faan.', 'Half Flush': 'One suit plus winds or dragons: 3 faan.', 'Full Flush': 'One suit and nothing else: 7 faan.' };
    const hand = until(() => {
      const ks = type === 'All Sequences' ? [...run(), ...run(), ...run(), ...run(), ...pairOf(rnd(27))]
        : type === 'All Triplets' ? [...trip(), ...trip(), ...trip(), ...trip(), ...pairOf()]
        : type === 'Half Flush' ? [...run(s), ...run(s), ...(hard ? run(s) : trip(inSuit())), ...trip(honor()), ...pairOf(rnd(2) ? honor() : inSuit())]
        : [...run(s), ...run(s), ...(hard ? run(s) : trip(inSuit())), ...trip(inSuit()), ...pairOf(inSuit())];
      if (!legal(ks)) return null;
      const suits = new Set(ks.filter(k => k < 27).map(k => Math.floor(k / 9))), hon = ks.some(k => k >= 27);
      if (type.startsWith('All') && suits.size < 2) return null;
      // Identical runs can also be read as triplets; keep only hands with one clear name.
      const h = toTiles(ks), g = groupHand(h), trips = g.sets.filter(x => kind(x[0]) === kind(x[1])).length;
      if (type === 'All Sequences' && (trips || hon || new Set(ks).size < 9)) return null;
      if (type.endsWith('Flush') && (trips === 0 || trips === 4)) return null;
      return away(h) === -1 && h;
    });
    const names = Object.keys(WHY), opts = names;
    return { ask: 'What is this winning hand called?', given: 'hand', hand, split: hard ? null : groups(hand), options: opts.map(label => ({ label })), right: ([i]) => opts[i] === type, show: hard ? groups(hand) : null,
      why: () => WHY[type], wrong: ([i]) => ({ 'All Sequences': 'This hand has a triplet in it.', 'All Triplets': 'This hand has a sequence in it.', 'Half Flush': type === 'Full Flush' ? 'There are no winds or dragons here.' : 'This hand uses more than one suit.', 'Full Flush': type === 'Half Flush' ? 'There are winds or dragons in it.' : 'This hand uses more than one suit.' })[opts[i]] };
  },
};
const cap = s => s[0].toUpperCase() + s.slice(1);
export function makeQuestion(lesson, hard = false) {
  return { given: null, pick: 1, show: null, split: null, ...MAKE[lesson](hard) };
}

// ── A round: 8 questions, harder in the second half. A missed one comes back at the end. ──
export const ROUND = 8, PASS = 7;
export function newRound(lesson) {
  const queue = Array.from({ length: ROUND }, (_, i) => ({ q: makeQuestion(lesson, i >= ROUND / 2), again: false }));
  let at = 0, missed = false, first = 0;
  return {
    question: () => queue[at].q,
    miss() { missed = true; },
    next() {
      if (missed) queue.push({ q: queue[at].q, again: true }); else if (!queue[at].again) first++;
      missed = false; at++;
    },
    over: () => at >= queue.length,
    progress: () => at / queue.length,
    score: () => first,
    passed: () => first >= PASS,
  };
}
