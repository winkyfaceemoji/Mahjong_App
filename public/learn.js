// Home screen: the lesson plan, the lessons themselves, and one-click practice tables.
import { STEPS, ROUND, PASS, newRound } from '/shared/lesson-core.js';
import { readProgress, saveStep } from '/shared/progress.js';
import { h, button, tileEl, tileGroup, pictureRows, openGuide } from '/shared/guide.js';

const root = document.getElementById('section-learn');
const PRACTICE_BOTS = { coach: 'easy', hint: 'easy', solo: 'normal' };

function showPlan(error = '') {
  const progress = readProgress(), next = STEPS.find(s => !progress[s.id]?.done);
  const done = STEPS.filter(s => progress[s.id]?.done).length;
  const bar = h('div', 'learn-bar', h('i')); bar.firstChild.style.width = `${done / STEPS.length * 100}%`;
  const card = (s, i) => {
    const p = progress[s.id], isNext = s === next;
    const state = isNext ? (p ? 'Try again' : 'Next') : p?.done ? 'Done' : '';
    const best = p?.best ? (s.lesson ? `Best ${p.best} of ${ROUND}` : `Best ${p.best}% good discards`) : s.sub;
    const b = h('button', `step ${isNext ? 'next' : ''} ${p?.done ? 'done' : ''}`, h('span', 'step-pic', tileGroup(s.pic)),
      h('span', 'step-text', h('b', '', `${i + 1}. ${s.title}`), h('small', '', best)), state ? h('span', 'step-state', state) : null);
    b.type = 'button'; b.addEventListener('click', () => s.lesson ? showIntro(s) : startPractice(s, b));
    return b;
  };
  const stages = [...new Set(STEPS.map(s => s.stage))];
  root.replaceChildren(h('div', 'learn-head', h('div', '', h('h1', '', 'Learn to play'), h('p', '', done === STEPS.length ? 'You finished the plan. Every lesson has fresh questions whenever you want them.' : `${done} of ${STEPS.length} steps done`)),
    h('div', 'learn-links', button('Guide', openGuide), button('Play with friends', () => window.showFriends()))), bar,
    h('div', 'plan', ...stages.map(st => h('div', 'stage', h('h2', '', st), h('div', 'steps', ...STEPS.map((s, i) => s.stage === st ? card(s, i) : null))))),
    h('div', 'error-msg', error));
}

function frame(...kids) { root.replaceChildren(h('div', 'lesson', ...kids)); }
const backBtn = () => button('Back to lessons', () => showPlan(), 'lesson-back');

function showIntro(step) {
  if (!history.state?.lesson) history.pushState({ lesson: step.id }, ''); // so Back returns to the plan
  frame(backBtn(), h('h1', '', step.title), pictureRows(step.intro), button('Start', () => play(step, newRound(step.id)), 'main'));
}

function play(step, round) {
  if (round.over()) return showResult(step, round);
  const q = round.question(), picked = new Set();
  const bar = h('div', 'learn-bar', h('i')); bar.firstChild.style.width = `${round.progress() * 100}%`;
  const msg = h('div', 'lesson-msg'), below = h('div', 'lesson-shown');
  let solved = false;
  const isHand = q.given === 'options', big = !q.options[0].tiles || q.options[0].tiles.length === 1;
  const opts = q.options.map((o, i) => {
    const b = o.tiles ? h('button', 'opt-tile', ...o.tiles.map(t => tileEl(t, false))) : h('button', 'btn btn-secondary opt-label', o.label);
    b.type = 'button'; b.addEventListener('click', () => tap(i)); return b;
  });
  function tap(i) {
    if (solved || opts[i].classList.contains('no')) return;
    if (q.pick > 1) {
      if (picked.has(i)) { picked.delete(i); opts[i].classList.remove('picked'); return; }
      picked.add(i); opts[i].classList.add('picked');
      if (picked.size < q.pick) return;
    } else { picked.clear(); picked.add(i); }
    const p = [...picked];
    if (!q.right(p)) {
      round.miss(); msg.className = 'lesson-msg bad'; msg.textContent = q.wrong(p);
      if (q.pick > 1) { p.forEach(x => opts[x].classList.remove('picked')); picked.clear(); } else opts[i].classList.add('no');
      return;
    }
    solved = true;
    p.forEach(x => { opts[x].classList.remove('picked'); opts[x].classList.add('ok'); });
    opts.forEach(o => { o.disabled = true; });
    msg.className = 'lesson-msg good'; msg.textContent = `Right. ${q.why(p)}`;
    const show = q.showWith ? q.showWith(p[0]) : q.show;
    if (show) below.replaceChildren(...show.map(g => tileGroup(g)));
    const next = button('Next', () => { round.next(); play(step, round); }, 'main');
    foot.replaceChildren(next); next.focus();
  }
  const foot = h('div', 'lesson-foot');
  frame(backBtn(), bar, h('h1', '', q.ask),
    q.offer ? h('div', 'lesson-offer', tileEl(q.offer, false)) : null,
    q.given === 'hand' ? h('div', 'lesson-hand', ...(q.split || [q.hand]).map(g => tileGroup(g, false))) : null,
    h('div', `lesson-opts ${isHand ? 'as-hand' : ''} ${big ? '' : 'shapes'}`, ...opts), msg, below, foot);
}

function showResult(step, round) {
  const score = round.score(), ok = round.passed();
  saveStep(step.id, { done: ok, best: score });
  const open = s => !readProgress()[s.id]?.done, at = STEPS.indexOf(step);
  const next = STEPS.slice(at).find(open) || STEPS.find(open);
  frame(h('h1', '', ok ? 'Lesson done' : score >= 5 ? 'Nearly there' : 'Keep practising'), h('div', 'lesson-score', `${score} of ${ROUND}`),
    h('p', '', ok ? 'right on the first try.' : `right on the first try. You need ${PASS} to finish this lesson.`),
    h('div', 'lesson-foot', ok && next?.lesson ? button(`Next: ${next.title}`, () => showIntro(next), 'main') : ok ? button('Back to lessons', () => showPlan(), 'main') : button('Try again', () => play(step, newRound(step.id)), 'main'),
      ok && !next?.lesson ? null : button('Back to lessons', () => showPlan())));
}

// One click: make a private table, seat three bots, no clock, deal.
let starting = false;
function startPractice(step, card) {
  if (starting) return;
  starting = true;
  let state = card.querySelector('.step-state'); if (!state) { state = h('span', 'step-state'); card.append(state); }
  state.textContent = 'Dealing…';
  const s = io({ forceNew: true });
  const fail = setTimeout(() => { s.disconnect(); starting = false; showPlan("Can't reach the game server. Check that it's running, then try again."); }, 6000);
  s.on('roomCreated', ({ code, playerIndex, token }) => {
    sessionStorage.setItem('mahjong', JSON.stringify({ code, playerIndex, token, practice: step.id }));
    for (let i = 0; i < 3; i++) s.emit('addBot', { difficulty: PRACTICE_BOTS[step.id] });
    s.emit('setTimers', { turnTimer: 0, reactTimer: 0 });
    s.emit('startGame');
  });
  s.on('gameStarted', () => { clearTimeout(fail); location.href = '/game.html'; });
  s.emit('createRoom', { playerName: 'You' });
}
window.addEventListener('popstate', () => showPlan());
window.addEventListener('pageshow', () => { starting = false; });

const wanted = STEPS.find(s => s.lesson && s.id === new URLSearchParams(location.search).get('lesson'));
if (wanted) { history.replaceState(null, '', '/'); showIntro(wanted); } else {
  showPlan(sessionStorage.getItem('mj-note') || ''); // why a practice hand ended by itself
  sessionStorage.removeItem('mj-note');
}
window.showPlan = showPlan;
