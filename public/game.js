import { makeTileEl as makeTile, buildHandDock } from '/shared/hand-render.js';
import { TIMING, liveClock, currentDiscard, timerFraction, secondsLeft, rampColor, localClaim } from '/shared/indicator-core.js';
import { buildToken, makeDiscardController, makePerimeterHalo } from '/shared/indicator-dom.js';
import { tileGlyph } from '/shared/rules-client.js';
import { makeCoach } from '/coach.js';

const socket = io();

// Guarded sessionStorage read — corrupt JSON must never throw on boot / reconnect.
function readSession() {
  try { return JSON.parse(sessionStorage.getItem('mahjong') || '{}') || {}; }
  catch (_) { return {}; }
}

const practice = readSession().practice || null; // which lesson step this table is, if any
const coach = makeCoach(practice);
let myIndex = null;
let roomCode = null;
let gameState = null;
let selectedTileId = null;
let claimResponded = false;

const token = buildToken(); token.setSlideMs(TIMING.tokenSlideMs);
const boardHalo = makePerimeterHalo(34, 48, { gap: 3, stroke: 3, radius: 6 }); // .tile.sm size
boardHalo.svg.style.position = 'absolute';
const discardCtl = makeDiscardController({
  onBoardHalo(active, frac, color) {
    if (!active) { boardHalo.svg.remove(); return; }
    placeBoardHalo();              // attach + position over the newest pile tile
    boardHalo.update(frac, color);
  },
});
let tokenTick = null;
let lastDiscardEl = null; // newest discard-pile tile element (captured in renderDiscards for the board halo)
function mountIndicators() {
  const layer = document.getElementById('bubble-layer');
  if (!layer.contains(token.el)) layer.appendChild(token.el);
  const center = document.getElementById('center');
  if (center && !center.contains(discardCtl.el)) center.appendChild(discardCtl.el);
}
function placeBoardHalo() {
  const last = lastDiscardEl;
  if (!last || !last.isConnected) { boardHalo.svg.remove(); return; }
  const pile = last.parentElement;
  if (!pile) { boardHalo.svg.remove(); return; }
  if (getComputedStyle(pile).position === 'static') pile.style.position = 'relative';
  pile.appendChild(boardHalo.svg);
  boardHalo.svg.style.left = (last.offsetLeft + last.offsetWidth / 2) + 'px';
  boardHalo.svg.style.top  = (last.offsetTop + last.offsetHeight / 2) + 'px';
}

// ── Bootstrap ────────────────────────────────────────────────────────────────
function init() {
  const stored = readSession();
  roomCode = stored.code;

  if (!stored.code || !stored.token) {
    window.location.href = '/';
    return;
  }
  // Re-attach this fresh socket to our seat (also covers reconnects mid-game)
  const doRejoin = () => {
    const s = readSession();
    if (s.code && s.token) socket.emit('rejoin', { code: s.code, token: s.token });
  };
  socket.on('connect', doRejoin);
  if (socket.connected) doRejoin();

  document.getElementById('btn-win').addEventListener('click', () => socket.emit('declareWin'));
  document.getElementById('btn-next-hand').addEventListener('click', toggleNextVote);
  document.getElementById('btn-vote-end').addEventListener('click', practice ? coach.leave : toggleEndVote);
  if (practice) {
    document.querySelector('#btn-vote-end .vote-label').textContent = 'Back to lessons';
    document.getElementById('btn-lobby').textContent = 'Back to lessons';
  }
  document.getElementById('btn-lobby').addEventListener('click', () => practice ? coach.leave() : socket.emit('returnToLobby'));
  MahjongChat.initChat(socket, { glyph: tileGlyph, onAction: e => showActionBubble(e.seat, e.type, e.tiles) });
  socket.on('chatMessage', entry => {
    if (!gameState || myIndex == null) return;
    const seat = gameState.players.findIndex(p => p.name === entry.name);
    if (seat !== -1) showChatMsg(seat, entry.text);
  });
}

window.addEventListener('resize', () => { if (gameState) render(); });

if (document.readyState === 'loading') {
  window.addEventListener('DOMContentLoaded', init);
} else {
  init();
}

// ── Socket events ────────────────────────────────────────────────────────────
// Between-hands votes: both are mutually-exclusive toggles; the server is the source
// of truth and its tallies are authoritative.
let myNextVote = false; // this client's current "Next Hand" vote
let myEndVote = false;  // this client's current "End Match" vote
let nextTally = null;   // last authoritative {voted, needed} for Next Hand (null = fresh period)
let endTally = null;    // last authoritative {voted, needed} for End Match

socket.on('rejoined', ({ playerIndex, state }) => {
  myIndex = playerIndex;
  const stored = readSession();
  stored.playerIndex = playerIndex;
  sessionStorage.setItem('mahjong', JSON.stringify(stored));
  if (state === 'waiting') window.location.href = '/';
});

socket.on('rejoinError', () => {
  sessionStorage.removeItem('mahjong');
  window.location.href = '/';
});

socket.on('gameUpdate', state => {
  const prevPhase = gameState?.phase;
  // A fresh game state means a new hand is in progress — clear any game-over overlay.
  const over = document.getElementById('game-over');
  if (over && !over.classList.contains('hidden')) { over.classList.add('hidden'); resetVotes(); }
  gameState = state;
  if (state.playerIndex != null) myIndex = state.playerIndex;
  // Reset response tracking when entering/leaving a claim or rob window
  const respondable = ph => ph === 'claim' || ph === 'rob';
  if (respondable(state.phase) !== respondable(prevPhase)) claimResponded = false;
  render();
});

socket.on('gameOver', (result) => {
  claimResponded = false; // a win or pass that ended this hand must not mute the next one
  resetVotes();   // a fresh hand-over screen starts with no votes cast
  const { type, winnerName, discarderName } = result;
  const wins = winnerName === 'You' ? 'You win' : `${winnerName} wins`;
  if (gameState) { gameState.phase = 'over'; render(); }
  const msg = type === 'draw'   ? 'Draw — no more tiles in the wall.' :
              type === 'tsumo'  ? `${wins} with a drawn tile! 🎉` :
                                  `${wins} ${discarderName ? `with ${discarderName === 'You' ? 'your' : discarderName + "'s"} tile` : 'on a discard'}! 🎉`;
  document.getElementById('game-over-title').textContent = result.matchOver ? '🏁 Match Complete' : 'Hand Over';
  document.getElementById('game-over-msg').textContent = msg;
  renderScoreDetail(result);
  coach.over(document.getElementById('game-over-detail'));
  if (result.matchOver) {
    showFinalStandings(result.standings);
    setOverButtons('matchOver');
  } else {
    showFinalStandings(null);
    setOverButtons('betweenHands');
  }
  document.getElementById('game-over').classList.remove('hidden');
});

// Match ended early by a unanimous vote — no fresh hand result, just standings.
socket.on('matchOver', ({ standings }) => {
  if (gameState) { gameState.phase = 'over'; render(); }
  document.getElementById('game-over-title').textContent = '🏁 Match Complete';
  document.getElementById('game-over-msg').textContent = 'Match ended by vote.';
  document.getElementById('game-over-detail').innerHTML = '';
  showFinalStandings(standings);
  setOverButtons('matchOver');
  document.getElementById('game-over').classList.remove('hidden');
});

socket.on('nextVoteUpdate', ({ voted, needed }) => { nextTally = { voted, needed }; refreshVoteButtons(); });
socket.on('endVoteUpdate',  ({ voted, needed }) => { endTally  = { voted, needed }; refreshVoteButtons(); });

socket.on('backToLobby', () => { window.location.href = '/'; });

socket.on('playerDisconnected', ({ name }) => {
  setStatus(`${name} disconnected`, 'waiting');
});


// Rejected action (e.g. trying to win below the faan minimum).
socket.on('actionError', msg => setStatus(typeof msg === 'string' ? msg : 'Action not allowed', 'waiting'));

// ── Tile helpers ─────────────────────────────────────────────────────────────
// tileGlyph / tileLabel are imported from /shared/rules-client.js (single source of
// truth, shared with the 3D client) — see the import at the top.


// ── Main render ──────────────────────────────────────────────────────────────
function render() {
  if (!gameState) return;
  const s = gameState;
  const n = s.players.length;

  // Seat assignments: me=bottom, +1=right, +2=top, +3=left
  const pos = ['bottom', 'right', 'top', 'left'];
  const atPos = {};
  for (let i = 0; i < 4; i++) {
    if (i < n) atPos[pos[i]] = (myIndex + i) % n;
  }

  // Header
  document.getElementById('wall-info').textContent = `Draw Pile: ${s.wallCount}`;
  updateRoundWind(s);

  // Local hand → the pinned bottom dock; opponents → their seat areas.
  renderDock(atPos.bottom, s);
  renderArea('right', atPos.right, s);
  renderArea('top',   atPos.top,   s);
  renderArea('left',  atPos.left,  s);
  renderDiscards(s);
  fitTable();
  renderNameLabels(atPos, s);
  positionChatMsgDivs();

  renderActions(s);
  updateTimer(s);
  document.body.classList.toggle('bots-only', s.players.filter(p => !p.isBot).length < 2);
  coach.render(s, myIndex, claimResponded);
}


function setStatus(text, cls) {
  const el = document.getElementById('status');
  el.textContent = text;
  el.className = `status ${cls}`;
}

// Escape user-controlled text (player names) before putting it in innerHTML.
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const WIND_CN = { east: '東', south: '南', west: '西', north: '北' };
const WIND_EN = { east: 'East', south: 'South', west: 'West', north: 'North' };

function updateRoundWind(s) {
  const el = document.getElementById('round-wind');
  if (!el) return;
  if (!s.roundWind) { el.textContent = ''; return; }
  let txt = `${WIND_CN[s.roundWind]} ${WIND_EN[s.roundWind]} Round`;
  if (s.handNumber) txt += ` · Hand ${s.handNumber}`;
  if (s.dealerStreak) txt += ` · 連莊 ×${s.dealerStreak}`;
  el.textContent = txt;
}

// Build the faan breakdown + payment summary on the game-over screen.
function renderScoreDetail(result) {
  const el = document.getElementById('game-over-detail');
  if (!el) return;
  el.innerHTML = '';
  const { score, payments, totals } = result;

  if (score) {
    const head = document.createElement('div');
    head.className = 'score-head';
    // MCR additive has no faan — its value IS points; HK modes show 番 → pts.
    head.innerHTML = score.mode === 'mcr-additive'
      ? `<span class="score-faan">${score.value} pts</span>`
      : `<span class="score-faan">${score.faan} 番</span>` +
        (score.isLimit ? '<span class="score-limit">LIMIT</span>' : '') +
        `<span class="score-points">${score.points} pts</span>`;
    el.appendChild(head);

    if (score.breakdown?.length) {
      const ul = document.createElement('ul');
      ul.className = 'score-breakdown';
      score.breakdown.forEach(b => {
        const cnt = b.count ? ` ×${b.count}` : '';
        const li = document.createElement('li');
        li.innerHTML = `<span>${escapeHtml(b.name)}${cnt} <span class="score-cn">${escapeHtml(b.cn)}</span></span><span class="score-b-faan">${b.limit ? 'LIMIT' : '+' + (b.points != null ? b.points : b.faan)}</span>`;
        ul.appendChild(li);
      });
      el.appendChild(ul);
    }
  }

  // Per-player point change and running session total.
  if (totals && gameState?.players) {
    const tbl = document.createElement('div');
    tbl.className = 'score-totals';
    gameState.players.forEach((p, i) => {
      const delta = payments?.[i] || 0;
      const deltaStr = delta
        ? `<span class="${delta > 0 ? 'pay-plus' : 'pay-minus'}">${delta > 0 ? '+' : ''}${delta}</span>`
        : '<span class="pay-zero">·</span>';
      const row = document.createElement('div');
      row.className = 'score-total-row';
      row.innerHTML = `<span class="st-name">${p.isBot ? '🤖 ' : ''}${escapeHtml(p.name)}</span>${deltaStr}<span class="score-running">${totals[i]}</span>`;
      tbl.appendChild(row);
    });
    el.appendChild(tbl);
  }
}

// ── Match end: standings + the between-hands controls ────────────────────────
const MEDALS = ['🥇', '🥈', '🥉'];

function setOverButtons(mode) {
  const next = document.getElementById('btn-next-hand');
  const vote = document.getElementById('btn-vote-end');
  const lobby = document.getElementById('btn-lobby');
  if (mode === 'matchOver') {
    next.classList.add('hidden');
    vote.classList.add('hidden');
    lobby.classList.remove('hidden');
  } else { // betweenHands — both votes shown; each needs EVERY human to agree
    next.classList.remove('hidden');
    vote.classList.remove('hidden');
    lobby.classList.add('hidden');
    refreshVoteButtons();
  }
}

// Fresh between-hands period: no votes cast yet and no server tallies seen.
function resetVotes() { myNextVote = false; myEndVote = false; nextTally = null; endTally = null; }

// The two votes are mutually exclusive: choosing one clears the other (optimistically;
// the server enforces the same and its tallies are authoritative).
function toggleNextVote() {
  myNextVote = !myNextVote;
  if (myNextVote) myEndVote = false;
  socket.emit('nextHandVote', { value: myNextVote });
  refreshVoteButtons();
}
function toggleEndVote() {
  myEndVote = !myEndVote;
  if (myEndVote) myNextVote = false;
  socket.emit('endMatchVote', { value: myEndVote });
  refreshVoteButtons();
}

function refreshVoteButtons() {
  const humans = (gameState?.players || []).filter(p => !p.isBot).length;
  setVoteBtn('btn-next-hand', 'next-count', myNextVote, nextTally, humans);
  setVoteBtn('btn-vote-end',  'end-count',  myEndVote,  endTally,  humans);
}
// Show the live "voted/needed" count under each button (✓ when it's your pick) and
// outline the option you've chosen. Falls back to a local estimate until a tally lands.
function setVoteBtn(btnId, countId, mine, tally, humans) {
  const btn = document.getElementById(btnId);
  const count = document.getElementById(countId);
  if (!btn || !count) return;
  const voted = tally ? tally.voted : (mine ? 1 : 0);
  const needed = tally ? tally.needed : humans;
  count.textContent = `${mine ? '✓ ' : ''}${voted}/${needed}`;
  btn.classList.toggle('vote-active', mine);
}

function showFinalStandings(standings) {
  const el = document.getElementById('final-standings');
  if (!el) return;
  if (!standings) { el.classList.add('hidden'); el.innerHTML = ''; return; }
  el.classList.remove('hidden');
  el.innerHTML = '<div class="standings-title">Final Standings</div>';
  standings.forEach(s => {
    const medal = MEDALS[s.rank - 1] || `#${s.rank}`;
    const row = document.createElement('div');
    row.className = 'standings-row' + (s.rank === 1 ? ' standings-leader' : '');
    row.innerHTML =
      `<span class="st-rank">${medal}</span>` +
      `<span class="st-name">${s.isBot ? '🤖 ' : ''}${escapeHtml(s.name)}</span>` +
      `<span class="st-pts ${s.points >= 0 ? 'pay-plus' : 'pay-minus'}">${s.points > 0 ? '+' : ''}${s.points}</span>`;
    el.appendChild(row);
  });
}

// ── Local player's hand dock (pinned bottom inventory bar) ───────────────────
// Uses the shared buildHandDock with 2D callbacks. Opponents render in renderArea.
function renderDock(pIdx, s) {
  const dock = document.getElementById('dock');
  if (!dock) return;
  const canDiscard = s.phase === 'discard' && s.currentTurn === myIndex;
  document.getElementById('center')?.classList.toggle('discard-target', canDiscard);
  if (pIdx === undefined) { dock.replaceChildren(); return; }
  const p = s.players[pIdx];
  const doDiscard = canDiscard ? (tileId) => {
    coach.threw(tileId);
    socket.emit('discard', { tileId });
    selectedTileId = null;
  } : null;
  dock.replaceChildren(buildHandDock({
    player: p,
    drawnId: s.drawnId ?? null,
    selectedId: selectedTileId,
    canDiscard,
    isTurn: s.currentTurn === pIdx,
    onTileClick: canDiscard ? (id) => {
      if (id === selectedTileId) { doDiscard(id); return; } // second click throws it
      selectedTileId = id;
      socket.emit('selectTile', { tileId: id });
      render();
    } : null,
    onOrganize: s.handArranged ? () => socket.emit('organizeHand') : null,
    onReorder: (ids) => socket.emit('reorderHand', { order: ids }),
    onDiscard: doDiscard,
    layout: 'spread',
  }));
}

// ── Player name labels — fixed divs positioned 10px from each player-area div ──
const _nameWindMap = { east:'東', south:'南', west:'西', north:'北' };
const _nameCfg = [
  { pos: 'top',   areaId: 'player-top',   labelId: 'label-top' },
  { pos: 'left',  areaId: 'player-left',  labelId: 'label-left' },
  { pos: 'right', areaId: 'player-right', labelId: 'label-right' },
];
function renderNameLabels(atPos, s) {
  const OFFSET = 10;

  // Bottom player: fixed label positioned 10px above the hand dock
  const nameBar = document.getElementById('player-name-bar');
  const dock = document.getElementById('dock');
  if (nameBar && dock) {
    nameBar.innerHTML = '';
    const pIdx = atPos.bottom;
    if (pIdx !== undefined) {
      const p = s.players[pIdx];
      if (p) {
        const name = document.createElement('span');
        name.textContent = (p.isBot ? '🤖 ' : '') + p.name;
        const wind = document.createElement('span');
        wind.className = 'seat-wind';
        wind.textContent = _nameWindMap[p.seatWind] || '';
        const pts = document.createElement('span');
        pts.className = 'player-points';
        pts.textContent = p.points ?? 0;
        nameBar.append(name, wind, pts);
        nameBar.style.display = 'flex';
        const r = dock.getBoundingClientRect();
        nameBar.style.top  = (r.top - OFFSET) + 'px';
        nameBar.style.left = (r.left + r.width / 2) + 'px';
        nameBar.style.transform = 'translate(-50%, -100%)';
      } else {
        nameBar.style.display = 'none';
      }
    } else {
      nameBar.style.display = 'none';
    }
  }

  // Top / left / right: fixed-position labels 10px from the player-area div
  for (const { pos, areaId, labelId } of _nameCfg) {
    const label = document.getElementById(labelId);
    const area  = document.getElementById(areaId);
    if (!label || !area) continue;
    const pIdx = atPos[pos];
    if (pIdx === undefined) { label.style.display = 'none'; continue; }
    const p = s.players[pIdx];
    if (!p) { label.style.display = 'none'; continue; }

    label.innerHTML = '';
    const name = document.createElement('span');
    name.textContent = (p.isBot ? '🤖 ' : '') + p.name;
    const wind = document.createElement('span');
    wind.className = 'seat-wind';
    wind.textContent = _nameWindMap[p.seatWind] || '';
    const pts = document.createElement('span');
    pts.className = 'player-points';
    pts.textContent = p.points ?? 0;
    label.append(name, wind, pts);
    label.style.display = 'flex';

    const r = area.getBoundingClientRect();
    label.style.top = ''; label.style.left = ''; label.style.bottom = ''; label.style.right = '';
    if (pos === 'top') {
      label.style.top  = (r.bottom + OFFSET) + 'px';
      label.style.left = (r.left + r.width / 2) + 'px';
      label.style.transform = 'translateX(-50%)';
    } else if (pos === 'left') {
      // CSS applies rotate(90deg); clear inline so CSS takes over
      label.style.transform = '';
      const W = label.offsetWidth, H = label.offsetHeight;
      // After 90° rotation, visual left edge = cx - H/2 → place cx at r.right + OFFSET + H/2
      label.style.left = (r.right + OFFSET - W / 2 + H / 2) + 'px';
      label.style.top  = (r.top + r.height / 2 - H / 2) + 'px';
    } else if (pos === 'right') {
      // CSS applies rotate(-90deg); clear inline so CSS takes over
      label.style.transform = '';
      const W = label.offsetWidth, H = label.offsetHeight;
      // After -90° rotation, visual right edge = cx + H/2 → place cx at r.left - OFFSET - H/2
      label.style.left = (r.left - OFFSET - W / 2 - H / 2) + 'px';
      label.style.top  = (r.top + r.height / 2 - H / 2) + 'px';
    }
  }
}

// ── Player area ──────────────────────────────────────────────────────────────
// Top player: horizontal strip — name (left) | hand (centre, flex:1) | melds (right).
// Side players: name + melds go in the adjacent corner cell; the narrow side column
// holds only the face-down hand track.
function renderArea(position, pIdx, s) {
  if (position === 'left' || position === 'right') {
    renderSideArea(position, pIdx, s);
    return;
  }

  const el = document.getElementById('player-top');
  if (!el) return;
  if (pIdx === undefined) { el.innerHTML = ''; return; }

  const p = s.players[pIdx];
  el.innerHTML = '';
  el.className = 'player-area player-top';

  // Flowers on the left, hand in the middle, melds on the right
  if (p.flowers?.length) {
    const flowersRow = document.createElement('div');
    flowersRow.className = 'player-flowers';
    p.flowers.forEach(f => flowersRow.appendChild(makeTile(f, { small: true })));
    el.appendChild(flowersRow);
  }

  if (p.handCount > 0) {
    const backRow = document.createElement('div');
    backRow.className = 'player-hand-back';
    for (let i = 0; i < p.handCount; i++) backRow.appendChild(makeTile('back', { small: true }));
    el.appendChild(backRow);
  }

  if (p.melds?.length) appendMelds(el, p.melds);
}

function renderSideArea(position, pIdx, s) {
  const cornerId = position === 'left' ? 'corner-tl' : 'corner-tr';
  const cornerEl = document.getElementById(cornerId);
  const handEl   = document.getElementById(`player-${position}`);
  if (!cornerEl || !handEl) return;

  if (pIdx === undefined) {
    cornerEl.innerHTML = '';
    handEl.innerHTML = '';
    return;
  }

  const p = s.players[pIdx];
  cornerEl.className = 'player-area';
  handEl.className   = `player-area player-${position}`;
  cornerEl.innerHTML = '';
  handEl.innerHTML   = '';

  if (p.flowers?.length) {
    const flowersEl = document.createElement('div');
    flowersEl.className = 'player-flowers';
    p.flowers.forEach(f => flowersEl.appendChild(makeTile(f, { small: true })));
    handEl.appendChild(flowersEl);
  }

  if ((p.handCount ?? 0) > 0) {
    const strip = document.createElement('div');
    strip.className = 'player-hand-back';
    for (let i = 0; i < p.handCount; i++) strip.appendChild(makeTile('back', { small: true }));
    handEl.appendChild(strip);
  }

  if (p.melds?.length) appendMelds(handEl, p.melds);
}

function appendMelds(parent, melds) {
  const meldsEl = document.createElement('div');
  meldsEl.className = 'player-melds';
  melds.forEach(meld => {
    const meldEl = document.createElement('div');
    meldEl.className = 'meld';
    const tiles = (meld.type === 'concealed-kong')
      ? ['back', meld.tiles[1], meld.tiles[2], 'back']
      : meld.tiles;
    tiles.forEach(t => meldEl.appendChild(makeTile(t, { small: true })));
    meldsEl.appendChild(meldEl);
  });
  parent.appendChild(meldsEl);
}

// ── Discard pile ─────────────────────────────────────────────────────────────
// Shrink the side hands and the discard piles when the window is too short for them, so
// nothing slides under the dock. Rects stay real, so labels still anchor correctly.
function fitTable() {
  const room = document.getElementById('board-ring').clientHeight;
  for (const id of ['player-left', 'player-right']) {
    const el = document.getElementById(id);
    el.style.zoom = 1;
    el.style.zoom = Math.min(1, room / el.scrollHeight);
  }
  // The piles need about 640 x 300 for a full hand's discards.
  const center = document.getElementById('center'), scale = Math.min(1, center.clientHeight / 300, center.clientWidth / 640);
  center.style.setProperty('--side-pile', `${center.clientHeight / scale - 24}px`);
  center.style.setProperty('--far-pile', `${Math.max(360, center.clientWidth / scale - 340)}px`);
  for (const zone of center.querySelectorAll('.discard-zone')) zone.style.zoom = scale;
}
function renderDiscards(s) {
  lastDiscardEl = null;
  const zoneNames = ['bottom', 'right', 'top', 'left'];
  for (const z of zoneNames) {
    const el = document.getElementById(`discard-${z}`);
    if (el) el.innerHTML = '';
  }
  if (!s.discardPile) return;
  const n = s.players.length;
  s.discardPile.forEach(tile => {
    const seat = tile.seat ?? 0;
    const rel = (((seat - myIndex) % n) + n) % n;
    const zone = document.getElementById(`discard-${zoneNames[rel]}`);
    if (!zone) return;
    lastDiscardEl = zone.appendChild(makeTile(tile, { small: true }));
  });
  if (s.lastDiscard) lastDiscardEl?.classList.add('last-discard');
}


// ── Action bar ───────────────────────────────────────────────────────────────
// Build a claim button that shows the tiles forming the set above the label.
// discardTile is highlighted with a gold ring so the player can see which tile
// triggers the claim vs which came from their hand.
function makeClaimBtn(label, className, tiles, discardTile) {
  const btn = document.createElement('button');
  btn.className = `action-btn ${className} claim-tile-btn`;
  const tilesRow = document.createElement('div');
  tilesRow.className = 'claim-btn-tiles';
  tiles.forEach(t => {
    const el = makeTile(t, { small: true, highlight: t === discardTile });
    tilesRow.appendChild(el);
  });
  const labelEl = document.createElement('span');
  labelEl.className = 'claim-btn-label';
  labelEl.textContent = label;
  btn.append(tilesRow, labelEl);
  return btn;
}

function renderActions(s) {
  const btnWin    = document.getElementById('btn-win');
  const selfPanel  = document.getElementById('self-panel');
  const claimPanel = document.getElementById('claim-panel');

  btnWin.classList.add('hidden');
  selfPanel.innerHTML = '';
  claimPanel.innerHTML = '';

  const me = s.players[myIndex];
  if (!me) return;

  // My discard turn
  if (s.phase === 'discard' && s.currentTurn === myIndex && me.hand) {

    // Self-draw win check
    if (Mahjong.checkWin(me.hand, me.melds, s.ruleset)) btnWin.classList.remove('hidden');

    // Concealed kong
    const groups = {};
    me.hand.forEach(t => { const k = `${t.suit}:${t.value}`; (groups[k] = groups[k] || []).push(t); });
    Object.values(groups).forEach(grp => {
      if (grp.length === 4) {
        const btn = makeClaimBtn('Kong', 'kong-btn', grp, null);
        btn.onclick = () => socket.emit('declareKong', { tileId: grp[0].id });
        selfPanel.appendChild(btn);
      }
    });

    // Added kong (加槓): upgrade an exposed pong with the matching 4th tile
    me.melds.forEach(meld => {
      if (meld.type !== 'pong') return;
      const t = me.hand.find(h => h.suit === meld.tiles[0].suit && h.value === meld.tiles[0].value);
      if (!t) return;
      const btn = makeClaimBtn('Kong', 'kong-btn', [...meld.tiles, t], t);
      btn.onclick = () => socket.emit('declareAddedKong', { tileId: t.id });
      selfPanel.appendChild(btn);
    });
  }

  // Claim window — not my discard
  if (s.phase === 'claim' && s.lastDiscardPlayer !== myIndex && !claimResponded && me.hand) {
    const isNext = (s.lastDiscardPlayer + 1) % s.players.length === myIndex;
    const claims = Mahjong.getValidClaims(me.hand, me.melds, s.lastDiscard, isNext, s.ruleset);

    if (claims.length > 0) {
      claims.forEach(type => {
        if (type === 'chow') {
          Mahjong.getChowOptions(me.hand, s.lastDiscard).forEach(opt => {
            const fromHand = opt.filter(t => t !== s.lastDiscard);
            const tiles = [...opt].sort((a, b) => a.value - b.value);
            const btn = makeClaimBtn('Chow', 'chow-btn', tiles, s.lastDiscard);
            btn.onclick = () => {
              socket.emit('claim', { type: 'chow', tileIds: fromHand.map(t => t.id) });
              markClaimResponded(claimPanel);
            };
            claimPanel.appendChild(btn);
          });
        } else if (type === 'pong') {
          const matches = me.hand.filter(t => t.suit === s.lastDiscard.suit && t.value === s.lastDiscard.value).slice(0, 2);
          const btn = makeClaimBtn('Pong', 'pong-btn', [s.lastDiscard, ...matches], s.lastDiscard);
          btn.onclick = () => { socket.emit('claim', { type: 'pong' }); markClaimResponded(claimPanel); };
          claimPanel.appendChild(btn);
        } else if (type === 'kong') {
          const matches = me.hand.filter(t => t.suit === s.lastDiscard.suit && t.value === s.lastDiscard.value).slice(0, 3);
          const btn = makeClaimBtn('Kong', 'kong-btn', [s.lastDiscard, ...matches], s.lastDiscard);
          btn.onclick = () => { socket.emit('claim', { type: 'kong' }); markClaimResponded(claimPanel); };
          claimPanel.appendChild(btn);
        } else {
          const btn = document.createElement('button');
          btn.className = `action-btn ${type}-btn`;
          btn.textContent = type === 'win' ? '🏆 Win!' : type[0].toUpperCase() + type.slice(1);
          btn.onclick = () => { socket.emit('claim', { type }); markClaimResponded(claimPanel); };
          claimPanel.appendChild(btn);
        }
      });
    }

    // Only show Pass when there are claim options — no actions means nothing to decline
    if (claims.length > 0) {
      const passBtn = document.createElement('button');
      passBtn.className = 'action-btn pass-btn';
      passBtn.textContent = 'Pass';
      passBtn.onclick = () => {
        socket.emit('pass');
        markClaimResponded(claimPanel);
      };
      claimPanel.appendChild(passBtn);
    }
  }

  // Robbing-the-kong window — anyone but the declarer may win on the added tile
  if (s.phase === 'rob' && s.robKong && s.robKong.seat !== myIndex && !claimResponded && me.hand) {
    const canRob = Mahjong.checkWin([...me.hand, s.robKong.tile], me.melds, s.ruleset);
    if (canRob) {
      const btn = document.createElement('button');
      btn.className = 'action-btn win-btn';
      btn.textContent = '🏆 Rob!';
      btn.onclick = () => { socket.emit('claim', { type: 'win' }); markClaimResponded(claimPanel); };
      claimPanel.appendChild(btn);
      const passBtn = document.createElement('button');
      passBtn.className = 'action-btn pass-btn';
      passBtn.textContent = 'Pass';
      passBtn.onclick = () => { socket.emit('pass'); markClaimResponded(claimPanel); };
      claimPanel.appendChild(passBtn);
    }
  }
}

function markClaimResponded(claimPanel) {
  claimResponded = true;
  const sp = document.getElementById('self-panel');
  const panel = claimPanel || document.getElementById('claim-panel');
  if (panel) panel.innerHTML = '<span class="claim-sent">✓ Response sent</span>';
  if (sp) sp.innerHTML = '';
}

// ── Indicators (token glide + discard reveal + claim halo) ───────────────────
// Place the turn-token just outside the center-facing edge of the active player's name
// label. "Center-facing" means: above the bottom label, below the top label, right of
// the left label, left of the right label. Uses the label's live getBoundingClientRect
// so it works with the fixed-position labels regardless of window size.
function positionToken(s) {
  const n = s.players.length;
  if (myIndex == null) return;

  let rel;
  if (s.phase === 'claim' || s.phase === 'rob') {
    // Only divert the puck to the local player if they actually have a decision to make
    // and haven't responded yet. Otherwise keep it on the next player in natural rotation.
    let hasDecision = false;
    if (!claimResponded) {
      const me = s.players[myIndex];
      if (me?.hand) {
        if (s.phase === 'rob' && s.robKong) {
          hasDecision = s.robKong.seat !== myIndex
            && Mahjong.checkWin([...me.hand, s.robKong.tile], me.melds, s.ruleset);
        } else {
          const lc = localClaim(s, myIndex, Mahjong.getValidClaims, Mahjong.getChowOptions);
          hasDecision = !!(lc.action || lc.ambiguous);
        }
      }
    }
    if (hasDecision) {
      rel = 0;
    } else {
      const nextSeat = s.lastDiscardPlayer != null
        ? (s.lastDiscardPlayer + 1) % n
        : s.currentTurn;
      rel = (((nextSeat - myIndex) % n) + n) % n;
    }
  } else {
    rel = (((s.currentTurn - myIndex) % n) + n) % n;
  }

  const R = 33; // puck ring radius
  const GAP = 6;

  const labelIds = ['player-name-bar', 'label-right', 'label-top', 'label-left'];
  const label = document.getElementById(labelIds[rel]);
  if (!label) return;
  const r = label.getBoundingClientRect();
  if (!r.width && !r.height) return; // label not rendered yet

  let x, y;
  if (rel === 0) {
    // Bottom: center puck+buttons as a group above the name bar.
    // Shift puck left by half the buttons width so the whole group is centered.
    const centerX = r.left + r.width / 2;
    const actionBar = document.getElementById('action-bar');
    const btnsWidth = actionBar?.offsetWidth ?? 0;
    x = btnsWidth > 0 ? centerX - 4 - btnsWidth / 2 : centerX;
    y = r.top - R - GAP;
  } else if (rel === 1) {
    // Right player: puck to the left of label (toward center)
    x = r.left - R - GAP;
    y = r.top + r.height / 2;
  } else if (rel === 2) {
    // Top player: puck below label (toward center)
    x = r.left + r.width / 2;
    y = r.bottom + R + GAP;
  } else {
    // Left player: puck to the right of label (toward center)
    x = r.right + R + GAP;
    y = r.top + r.height / 2;
  }

  token.el.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;

  const actionBar = document.getElementById('action-bar');
  if (actionBar) {
    actionBar.style.left      = (Math.round(x) + R + 8) + 'px';
    actionBar.style.top       = Math.round(y) + 'px';
    actionBar.style.transform = 'translateY(-50%)';
  }
}

function updateTimer(s) { driveIndicators(s); }

function driveIndicators(s) {
  mountIndicators();

  // Token: glide to the active seat (or local player during a claim/rob window).
  positionToken(s);

  if (tokenTick) { clearInterval(tokenTick); tokenTick = null; }
  const clock = liveClock(s);
  if (clock) {
    const tick = () => {
      const left = Math.max(0, clock.deadline - Date.now());
      const frac = timerFraction(left, clock.totalMs);
      token.update({ frac, color: rampColor(frac), seconds: secondsLeft(left) });
      if (left <= 0) { clearInterval(tokenTick); tokenTick = null; }
    };
    tick(); tokenTick = setInterval(tick, 80);
  } else {
    token.update({ frac: 1, color: rampColor(1), seconds: '' }); // bot turn / no clock
  }

  // Reaction panel: reveal every discard; during a claim or rob window upgrade to a
  // countdown + tap-to-act. Hidden outright at game over (no stale tile lingering).
  if (s.phase === 'over') { discardCtl.hide(); return; }
  const me = s.players[myIndex];

  let tile = null, caption = '', claim = null;
  if (s.phase === 'rob' && s.robKong) {
    tile = s.robKong.tile;
    caption = `${s.players[s.robKong.seat]?.name || ''} kong`;
    const canRob = s.robKong.seat !== myIndex && !claimResponded && me?.hand
      && Mahjong.checkWin([...me.hand, s.robKong.tile], me.melds, s.ruleset);
    claim = canRob
      ? { clock, action: { type: 'win', tileIds: [] }, onClaim: () => sendClaim({ type: 'win', tileIds: [] }) }
      : { clock };   // everyone sees the countdown; only the eligible seat can act
  } else {
    tile = currentDiscard(s);
    const who = (s.lastDiscardPlayer != null) ? (s.players[s.lastDiscardPlayer]?.name || '') : '';
    caption = tile ? `${who} discarded` : '';
    if (tile && !claimResponded && me?.hand) {
      const lc = localClaim(s, myIndex, Mahjong.getValidClaims, Mahjong.getChowOptions);
      if (lc.action)         claim = { clock, action: lc.action, onClaim: () => sendClaim(lc.action) };
      else if (lc.ambiguous) claim = { clock, ambiguous: true };  // tap → flare; use the chow buttons
    }
  }
  discardCtl.update({ tile, tileId: tile ? tile.id : null, caption, claim });
}

function sendClaim(action) {
  if (claimResponded) return;   // already answered this window (e.g. via a claim button) — no double-emit
  socket.emit('claim', { type: action.type, tileIds: action.tileIds });
  markClaimResponded();   // existing helper used by the claim panel buttons
}


// Win/claim button logic uses the shared rules engine (window.Mahjong, served
// from mahjong.js) — see Mahjong.checkWin / getValidClaims / getChowOptions above.

// ── Action bubbles (chat itself is handled by the shared chat.js / window.MahjongChat) ──
// Float a short-lived bubble over the acting player's seat. Lives in a separate
// overlay layer so the next board render() (which clears player areas) can't wipe it.
function showActionBubble(seat, type, tiles) {
  if (practice && seat === myIndex) return; // the coach's line is there, and you know what you did
  if (gameState == null || myIndex == null) return;
  const n = gameState.players.length;
  const posList = ['bottom', 'right', 'top', 'left'];
  const rel = (((seat - myIndex) % n) + n) % n;
  // Local seat: bubble over the dock. Side seats (rel 1=right, rel 3=left): bubble over
  // the corner cell where the name badge lives. Top seat: over player-top.

  const nameLabelMap = { 1: 'label-right', 3: 'label-left' };
  const area = rel === 0 ? document.getElementById('dock')
             : nameLabelMap[rel] ? document.getElementById(nameLabelMap[rel])
             : document.getElementById(`player-${posList[rel]}`);
  const layer = document.getElementById('bubble-layer');
  if (!area || !layer) return;

  const r = area.getBoundingClientRect();
  const bubble = document.createElement('div');
  bubble.className = 'action-bubble';
  const glyphs = (tiles || []).map(tileGlyph).join('');
  bubble.textContent = `${MahjongChat.ACTION_LABELS[type] || type} ${glyphs}`;
  if (rel === 1) {
    // Right player: anchor to inner (left) edge of label strip, vertically centered
    bubble.style.left = r.left + 'px';
    bubble.style.top  = (r.top + r.height / 2) + 'px';
  } else if (rel === 3) {
    // Left player: anchor to inner (right) edge of label strip, vertically centered
    bubble.style.left = r.right + 'px';
    bubble.style.top  = (r.top + r.height / 2) + 'px';
  } else {
    bubble.style.left = (r.left + r.width / 2) + 'px';
    bubble.style.top  = (r.top + 8) + 'px';
  }
  layer.appendChild(bubble);
  setTimeout(() => bubble.remove(), 2500);
}

// ── Per-player chat message divs ─────────────────────────────────────────────
const _chatMsgLabelIds = ['player-name-bar', 'label-right', 'label-top', 'label-left'];
const _chatMsgDivIds   = ['chat-msg-bottom', 'chat-msg-right', 'chat-msg-top', 'chat-msg-left'];
const _chatMsgTimers   = {};

// Called from render() to keep chat divs anchored to their name labels.
function positionChatMsgDivs() {
  const GAP = 8;
  for (let rel = 0; rel < 4; rel++) {
    const div   = document.getElementById(_chatMsgDivIds[rel]);
    const label = document.getElementById(_chatMsgLabelIds[rel]);
    if (!div || !label) continue;
    const r = label.getBoundingClientRect();
    if (!r.width && !r.height) continue;

    if (rel === 0) {
      // Bottom: sits directly on top of the name bar (no gap — bottom of chat div = top of label)
      div.style.left      = (r.left + r.width / 2) + 'px';
      div.style.top       = r.top + 'px';
      div.style.transform = 'translate(-50%, -100%)';
    } else if (rel === 1) {
      // Right player: push message to the left of the rotated label strip, vertically centered.
      div.style.left      = r.left + 'px';
      div.style.top       = (r.top + r.height / 2) + 'px';
      div.style.transform = 'translate(-100%, -50%)';
    } else if (rel === 2) {
      // Top: above the label in screen space (bleeds toward player-top tiles)
      div.style.left      = (r.left + r.width / 2) + 'px';
      div.style.top       = (r.top - GAP) + 'px';
      div.style.transform = 'translate(-50%, -100%)';
    } else {
      // Left player: push message to the right of the rotated label strip, vertically centered.
      div.style.left      = r.right + 'px';
      div.style.top       = (r.top + r.height / 2) + 'px';
      div.style.transform = 'translate(0, -50%)';
    }
  }
}

function showChatMsg(seat, text) {
  if (!gameState || myIndex == null) return;
  const n = gameState.players.length;
  const rel = (((seat - myIndex) % n) + n) % n;
  const key = _chatMsgDivIds[rel];
  const div = document.getElementById(key);
  if (!div) return;

  if (_chatMsgTimers[key]) { clearTimeout(_chatMsgTimers[key]); delete _chatMsgTimers[key]; }

  div.textContent = text;
  div.style.display = 'block';
  positionChatMsgDivs();

  _chatMsgTimers[key] = setTimeout(() => {
    div.style.display = 'none';
    div.textContent = '';
    delete _chatMsgTimers[key];
  }, 5000);
}
