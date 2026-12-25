// The picture guide and the small DOM helpers the lessons and the table coach share.
import { makeTileEl } from '/shared/hand-render.js';
import { STEPS } from '/shared/lesson-core.js';
import { tileName } from '/shared/coach-core.js';

export function h(tag, cls = '', ...kids) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  e.append(...kids.filter(k => k != null));
  return e;
}
export function button(label, onClick, cls = '') {
  const b = h('button', `btn ${cls.includes('main') ? 'btn-primary' : 'btn-secondary'} ${cls}`, label);
  b.type = 'button'; b.addEventListener('click', onClick);
  return b;
}
export function tileEl(t, small = true) { const e = makeTileEl(t, { small }); e.title = tileName(t); return e; }
export const tileGroup = (ts, small = true) => h('span', 'tile-group', ...ts.map(t => tileEl(t, small)));
// Rows of [title, words, tiles] with the picture beside the words.
export const pictureRows = rows => h('div', 'picture-rows', ...rows.flatMap(([title, words, ts, names]) =>
  [h('div', '', h('b', '', title), h('small', '', words)),
    names ? h('span', 'tile-group named', ...ts.map((t, i) => h('span', '', tileEl(t), h('small', '', names[i])))) : tileGroup(ts)]));

const intro = id => STEPS.find(s => s.id === id).intro;
const MORE = [
  ['How mahjong works', 'History, rules and setup', 'https://en.wikipedia.org/wiki/Mahjong'],
  ['Hong Kong scoring', 'Every hand and what it is worth', 'https://en.wikipedia.org/wiki/Hong_Kong_mahjong_scoring_rules'],
  ['All the tiles', 'Names and meanings', 'https://en.wikipedia.org/wiki/Mahjong_tiles'],
];
const TABS = {
  Tiles: () => ['There are four of every tile, but only one of each flower.', pictureRows(intro('tiles'))],
  Sets: () => ['Win with four sets and one pair. Seven different pairs also win.', pictureRows([...intro('sets').slice(0, 2),
    ['Four of a kind (kong)', 'Counts as one set, and you draw again.', STEPS.find(s => s.id === 'coach').pic.concat(STEPS.find(s => s.id === 'coach').pic[0])],
    intro('win')[0]])],
  Points: () => ['Any winning hand counts. Rarer hands score more faan, and each faan pays more points.', h('div', '', pictureRows(intro('name')), h('p', 'guide-note', 'Extra faan: drawing the winning tile yourself, keeping your hand hidden, a triplet of dragons, of your own wind or of the round\'s wind, seven pairs (4 faan), and a flower that matches your seat.'))],
  More: () => ['These open in a new tab. Your game stays here.', h('div', 'guide-links', ...MORE.map(([t, d, url]) => {
    const a = h('a', '', h('b', '', t), h('small', '', `${d} (Wikipedia)`)); a.href = url; a.target = '_blank'; a.rel = 'noopener'; return a;
  }))],
};
export function openGuide() {
  if (document.getElementById('guide')) return;
  const card = h('div', 'guide-card'), wrap = h('div', '', card);
  wrap.id = 'guide';
  const close = () => { wrap.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = e => { if (e.key === 'Escape') close(); };
  const draw = tab => {
    const [note, body] = TABS[tab]();
    card.replaceChildren(h('div', 'guide-top', ...Object.keys(TABS).map(t => button(t, () => draw(t), t === tab ? 'on' : '')), button('Close', close, 'guide-close')), h('p', 'guide-note', note), body);
  };
  wrap.addEventListener('click', e => { if (e.target === wrap) close(); });
  document.addEventListener('keydown', onKey);
  draw('Tiles'); document.body.append(wrap);
}
