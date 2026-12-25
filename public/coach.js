// The coach at a practice table. Does nothing in games with friends, except the Guide button.
// Modes (session.practice): coach = advice every turn, hint = advice on request, solo = none.
import * as C from '/shared/coach-core.js';
import { STEPS, tablePass, tableNeed } from '/shared/lesson-core.js';
import { readProgress, saveStep } from '/shared/progress.js';
import { h, button, tileGroup, openGuide } from '/shared/guide.js';

const LOG = 'mj-throws';
export function makeCoach(mode) {
  const line = h('div'); line.id = 'coach-line';
  let state = null, me = null, ranks = null, turn = null, hinted = false, praise = '', rated = null;
  const talks = mode === 'coach' || mode === 'hint';

  const header = document.getElementById('game-header');
  if (mode) header.prepend(button('Lessons', leave, 'to-lessons'));
  header.append(button('Guide', openGuide, 'guide-btn'));
  document.body.classList.toggle('coached', talks);
  function leave() { sessionStorage.removeItem('mahjong'); sessionStorage.removeItem(LOG); location.href = '/'; }

  const handKey = s => `${s.roundWind}:${s.handNumber}`;
  function readLog(s) {
    try { const l = JSON.parse(sessionStorage.getItem(LOG)); if (l?.key === handKey(s)) return l; } catch (_) { /* start fresh */ }
    return { key: handKey(s), throws: [] };
  }
  const seen = (s, i) => C.countsOf([...s.discardPile, ...s.players.flatMap(p => p.melds.flatMap(m => m.tiles))]);

  // What to do now, or null when there is nothing to decide.
  function advise(s, responded) {
    const p = s.players[me];
    if (!p?.hand) return null;
    if (s.phase === 'discard' && s.currentTurn === me) {
      ranks = C.rankDiscards(p.hand, p.melds, seen(s));
      if (Mahjong.checkWin(p.hand, p.melds, s.ruleset)) return { press: '#btn-win', head: 'Press Win', why: 'your hand is complete' };
      const best = ranks[0], count = C.countsOf(p.hand);
      const four = p.hand.find(t => count[C.kind(t)] === 4), added = p.hand.find(t => p.melds.some(m => m.type === 'pong' && C.kind(m.tiles[0]) === C.kind(t)));
      const kong = four && C.away(p.hand.filter(t => C.kind(t) !== C.kind(four)), [...p.melds, {}]) <= best.away
        || added && C.away(p.hand.filter(t => t !== added), p.melds) <= best.away;
      if (kong && s.wallCount) return { press: '#self-panel .kong-btn', head: 'Press Kong', why: 'four of a kind counts as a set, and you draw again' };
      return { tile: best.tile, head: `Throw the ${C.tileName(best.tile)}`, why: C.whyThrow(best, p.hand) };
    }
    if (responded) return null; // already took it or passed
    if (s.phase === 'rob' && s.robKong && s.robKong.seat !== me && Mahjong.checkWin([...p.hand, s.robKong.tile], p.melds, s.ruleset))
      return { press: '#claim-panel .win-btn', head: 'Press Rob', why: 'their tile finishes your hand' };
    if (s.phase !== 'claim' || s.lastDiscardPlayer === me || !s.lastDiscard) return null;
    const next = (s.lastDiscardPlayer + 1) % s.players.length === me, d = s.lastDiscard;
    const same = p.hand.filter(t => C.kind(t) === C.kind(d)), options = [];
    for (const type of Mahjong.getValidClaims(p.hand, p.melds, d, next, s.ruleset)) {
      if (type === 'chow') Mahjong.getChowOptions(p.hand, d).forEach(o => options.push({ type, use: o.filter(t => t !== d) }));
      else options.push({ type, use: type === 'win' ? [] : same.slice(0, type === 'kong' ? 3 : 2) });
    }
    if (!options.length) return null;
    const a = C.adviseClaim(p.hand, p.melds, d, options);
    if (a.best === 'win') return { press: '#claim-panel .win-btn', head: 'Press Win', why: 'their tile finishes your hand' };
    if (a.best === 'pass') return { press: '#claim-panel .pass-btn', head: 'Pass', why: 'taking it would not bring you closer' };
    const nth = a.best === 'chow' ? options.filter(o => o.type === 'chow').findIndex(o => o.use === a.use) : 0;
    return { press: `#claim-panel .${a.best}-btn`, nth, head: `Take the ${a.best}`, why: 'it finishes a set and brings you closer' };
  }

  function statusFor(s, a, mine, responded) {
    if (mine) return talks ? 'Your turn' : 'Your turn. Click a tile to lift it, click again to throw it';
    if (a) return 'Take it or pass?';
    if (s.phase === 'claim' || s.phase === 'rob') return responded ? 'Waiting for the others' : `${s.players[s.lastDiscardPlayer]?.name || 'Someone'} threw a tile`;
    const name = s.players[s.currentTurn]?.name || '';
    return name === 'You' ? 'Your turn' : `${name}'s turn`;
  }

  return {
    render(s, myIndex, responded) {
      state = s; me = myIndex;
      const status = document.getElementById('status');
      if (s.phase === 'over' || me == null) { line.remove(); status.textContent = 'Hand over'; status.className = 'status waiting'; return; }
      const key = `${handKey(s)}:${s.phase}:${s.currentTurn}:${s.wallCount}:${s.lastDiscard?.id}`;
      if (key !== turn) { turn = key; hinted = false; }
      const mine = s.phase === 'discard' && s.currentTurn === me, a = advise(s, responded);
      status.textContent = statusFor(s, a, mine, responded);
      status.className = `status ${mine ? 'my-turn' : a ? 'claiming' : 'waiting'}`;
      if (!talks) return;
      if (a && (mode === 'coach' || hinted)) {
        if (a.tile) document.querySelector(`.hand-dock-row [data-tile-id="${a.tile.id}"]`)?.classList.add('coach-mark');
        if (a.press) document.querySelectorAll(a.press)[a.nth || 0]?.classList.add('coach-press');
        line.replaceChildren(h('span', '', h('b', '', a.head), `: ${a.why}`));
      } else if (a) {
        line.replaceChildren(h('span', '', mine ? 'Click a tile to lift it, click again to throw it' : 'You can take this tile, or pass'), button('Hint', () => { hinted = true; this.render(state, me, responded); }));
      } else line.replaceChildren(h('span', '', praise || 'Watch what the others throw'));
      document.getElementById('dock').append(line);
    },
    // Rate a throw against the best one, once per turn.
    threw(tileId) {
      if (!mode || !ranks || rated === state) return;
      rated = state;
      const p = state.players[me], t = p.hand.find(x => x.id === tileId), best = ranks[0], r = t && ranks.find(x => C.kind(x.tile) === C.kind(t));
      if (!r) return;
      const won = Mahjong.checkWin(p.hand, p.melds, state.ruleset), good = !won && C.isGoodThrow(r, best);
      const log = readLog(state);
      log.throws.push({ good, tile: t, best: won ? null : best.tile, why: good ? '' : won ? 'your hand had already won' : C.whyWorse(r, best), loss: won ? 1e6 : (r.away - best.away) * 1000 + best.total - r.total });
      sessionStorage.setItem(LOG, JSON.stringify(log));
      praise = good ? 'Good throw' : won ? 'That hand had already won' : mode === 'hint' ? 'There was a better throw. Press Hint next time' : `The ${C.tileName(best.tile)} was the better throw`;
    },
    // The hand is over: score it, save progress, show the weaker throws.
    over(detail) {
      if (!mode || !state) return;
      praise = '';
      const { throws } = readLog(state), n = throws.length, good = throws.filter(t => t.good).length;
      if (!n) { if (mode === 'coach') saveStep(mode, { done: true, best: 0 }); return; }
      const pct = Math.round(good / n * 100), old = readProgress()[mode] || {}, ok = tablePass(mode, good, n);
      saveStep(mode, { done: ok, best: n >= 5 ? pct : 0 });
      const title = STEPS.find(s => s.id === mode).title, need = Math.round(tableNeed(mode) * 100);
      const say = ok ? (old.done ? (pct > (old.best || 0) ? 'Your best yet' : `Your best is ${old.best || pct}%`) : `Step done: ${title}`)
        : n < 5 ? 'Too short to count. Play another hand' : `${need}% finishes this step`;
      const box = h('div', 'review', h('div', 'review-head', h('b', '', `${good} of ${n} good throws`), h('span', '', say)));
      for (const t of throws.filter(x => !x.good).sort((a, b) => b.loss - a.loss).slice(0, 3))
        box.append(h('div', 'review-row', h('span', '', 'You threw'), tileGroup([t.tile]), t.best ? h('span', '', 'better was') : null, t.best ? tileGroup([t.best]) : null, h('small', '', t.why)));
      if (!ok && n >= 5) { const a = h('a', '', 'Practise choosing what to throw'); a.href = '/?lesson=throw'; box.append(a); }
      detail.append(box);
    },
    leave,
  };
}
