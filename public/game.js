import { makeTileEl as makeTile, buildHandDock } from '/shared/hand-render.js';
import { liveClock, currentDiscard, timerFraction, secondsLeft, rampColor, localClaim } from '/shared/indicator-core.js';
import { makeDiscardController } from '/shared/indicator-dom.js';
import { statusLine, tileName } from '/shared/status-core.js';
import { makeCoach } from '/coach.js';
import { groupHand } from '/shared/coach-core.js';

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

const discardCtl = makeDiscardController();
let clockTick = null;
let lastDiscardEl = null; // newest discard-pile tile element (captured in renderDiscards)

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
  document.getElementById('btn-discard').addEventListener('click', () => {
    if (selectedTileId != null) discardTile(selectedTileId);
  });
  document.getElementById('last-discard').appendChild(discardCtl.el);
  MahjongChat.initChat(socket, { onAction: e => showSeatAction(e.seat, e.type) });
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
  if (practice) sessionStorage.setItem('mj-note', 'The game restarted, so that hand is gone. Your progress is saved.');
  sessionStorage.removeItem('mahjong');
  window.location.href = '/';
});

socket.on('disconnect', () => {
  const el = document.getElementById('status');
  el.textContent = 'Connection lost. Trying to reconnect…';
  el.classList.remove('act');
  document.body.classList.add('offline');
});

socket.on('gameUpdate', state => {
  const prevPhase = gameState?.phase;
  // A fresh game state means a new hand is in progress — clear any game-over overlay.
  const over = document.getElementById('game-over');
  if (over && !over.classList.contains('hidden')) { over.classList.add('hidden'); resetVotes(); }
  document.body.classList.remove('offline');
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
  if (gameState) { gameState.phase = 'over'; render(); }
  const wins = winnerName === 'You' ? 'You win' : `${winnerName} wins`; // practice names you "You"
  const msg = type === 'draw'   ? 'Draw: no tiles left in the wall' :
              type === 'tsumo'  ? `${wins} by drawing the winning tile` :
                                  `${wins}${discarderName ? ` on ${discarderName === 'You' ? 'your' : `${discarderName}'s`} discard` : ''}`;
  document.getElementById('game-over-title').textContent = result.matchOver ? 'Match over' : 'Hand over';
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
  document.getElementById('game-over-title').textContent = 'Match over';
  document.getElementById('game-over-msg').textContent = 'Everyone voted to end the match';
  document.getElementById('game-over-detail').innerHTML = '';
  showFinalStandings(standings);
  setOverButtons('matchOver');
  document.getElementById('game-over').classList.remove('hidden');
});

socket.on('nextVoteUpdate', ({ voted, needed }) => { nextTally = { voted, needed }; refreshVoteButtons(); });
socket.on('endVoteUpdate',  ({ voted, needed }) => { endTally  = { voted, needed }; refreshVoteButtons(); });

socket.on('backToLobby', () => { window.location.href = '/'; });

const gone = new Set(); // players this page has seen drop
socket.on('playerDisconnected', ({ name }) => {
  gone.add(name);
  showNotice(`${name} lost connection`);
});

socket.on('playerReconnected', ({ name }) => {
  // Everyone "rejoins" when the game page opens, so only welcome back who left.
  if (gone.delete(name)) showNotice(`${name} is back`);
});

// Rejected action (e.g. trying to win below the faan minimum).
socket.on('actionError', msg => showNotice(typeof msg === 'string' ? msg : 'You can\'t do that right now'));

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
  document.getElementById('wall-info').textContent = s.wallCount;
  updateRoundWind(s);

  // Local hand → the pinned bottom dock; opponents → their seat areas.
  renderDock(atPos.bottom, s);
  renderArea('right', atPos.right, s);
  renderArea('top',   atPos.top,   s);
  renderArea('left',  atPos.left,  s);
  renderNameLabels(atPos, s);

  renderDiscards(s);
  renderActions(s);
  renderStatus(s);
  driveClock(s);
  driveReveal(s);
  positionChatMsgDivs();
  document.body.classList.toggle('bots-only', s.players.filter(p => !p.isBot).length < 2);
  coach.render(s, myIndex, claimResponded);
}

// Every way to discard (second click, button, drag) ends here.
function discardTile(tileId) {
  coach.threw(tileId);
  socket.emit('discard', { tileId });
  selectedTileId = null;
}

function renderStatus(s) {
  const me = s.players[myIndex];
  const canWin = !!me?.hand && Mahjong.checkWin(me.hand, me.melds, s.ruleset);
  const { text, act } = statusLine(s, myIndex, { canAct: canAct(s), canWin, responded: claimResponded });
  const el = document.getElementById('status');
  if (el.textContent !== text) el.textContent = text;   // aria-live: only announce changes
  el.classList.toggle('act', act);
}

// Short-lived message under the header (rejected action, someone's connection).
let noticeTimer = null;
function showNotice(text) {
  const el = document.getElementById('notice');
  el.textContent = text;
  el.classList.remove('hidden');
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => el.classList.add('hidden'), 5000);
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
  let txt = `${WIND_EN[s.roundWind]} round`;
  if (s.handNumber) txt += `, hand ${s.handNumber}`;
  if (s.dealerStreak) txt += `, dealer repeat ${s.dealerStreak}`;
  el.textContent = txt;
}

// Build the faan breakdown + payment summary on the game-over screen.
function renderScoreDetail(result) {
  const el = document.getElementById('game-over-detail');
  if (!el) return;
  el.innerHTML = '';
  const { score, payments, totals, winnerHand } = result;

  if (winnerHand) {   // show what won
    const row = document.createElement('div');
    row.className = 'won-hand';
    const g = groupHand(winnerHand.hand), whole = g.almost.length || g.loose.length; // special hands stay in one row
    [...winnerHand.melds.map(m => m.tiles), ...(whole ? [winnerHand.hand] : [...g.sets, ...g.pairs])].forEach(ts => {
      const g = document.createElement('div'); g.className = 'meld';
      ts.forEach(t => g.appendChild(makeTile(t, { small: true })));
      row.appendChild(g);
    });
    el.appendChild(row);
  }

  if (score) {
    const head = document.createElement('div');
    head.className = 'score-head';
    // MCR additive has no faan — its value IS points; HK modes show 番 → pts.
    head.innerHTML = score.mode === 'mcr-additive'
      ? `<span class="score-faan">${score.value} points</span>`
      : `<span class="score-faan">${score.faan} faan</span>` +
        (score.isLimit ? '<span class="score-limit">Limit hand</span>' : '') +
        `<span class="score-points">${score.points} ${score.points === 1 ? 'point' : 'points'}</span>`;
    el.appendChild(head);

    if (score.breakdown?.length) {
      const ul = document.createElement('ul');
      ul.className = 'score-breakdown';
      score.breakdown.forEach(b => {
        const cnt = b.count ? ` ×${b.count}` : '';
        const li = document.createElement('li');
        li.innerHTML = `<span>${escapeHtml(b.name)}${cnt} <span class="score-cn">${escapeHtml(b.cn)}</span></span><span class="score-b-faan">${b.limit ? 'Limit' : '+' + (b.points != null ? b.points : b.faan)}</span>`;
        ul.appendChild(li);
      });
      el.appendChild(ul);
    }
  }

  // Per-player point change and running session total.
  if (totals && gameState?.players) {
    const tbl = document.createElement('div');
    tbl.className = 'score-totals';
    tbl.innerHTML = '<div class="score-total-row score-total-head"><span>Player</span><span>This hand</span><span>Total</span></div>';
    gameState.players.forEach((p, i) => {
      const delta = payments?.[i] || 0;
      const deltaStr = delta
        ? `<span class="${delta > 0 ? 'pay-plus' : 'pay-minus'}">${delta > 0 ? '+' : ''}${delta}</span>`
        : '<span class="pay-zero">0</span>';
      const row = document.createElement('div');
      row.className = 'score-total-row';
      row.innerHTML = `<span class="st-name">${escapeHtml(p.name)}</span>${deltaStr}<span class="score-running">${totals[i]}</span>`;
      tbl.appendChild(row);
    });
    el.appendChild(tbl);
  }
}

// ── Match end: standings + the between-hands controls ────────────────────────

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
// Show the live "voted/needed" count under each button and
// outline the option you've chosen. Falls back to a local estimate until a tally lands.
function setVoteBtn(btnId, countId, mine, tally, humans) {
  const btn = document.getElementById(btnId);
  const count = document.getElementById(countId);
  if (!btn || !count) return;
  const voted = tally ? tally.voted : (mine ? 1 : 0);
  const needed = tally ? tally.needed : humans;
  count.textContent = `${mine ? 'You voted, ' : ''}${voted} of ${needed}`;
  btn.classList.toggle('vote-active', mine);
}

function showFinalStandings(standings) {
  const el = document.getElementById('final-standings');
  if (!el) return;
  if (!standings) { el.classList.add('hidden'); el.innerHTML = ''; return; }
  el.classList.remove('hidden');
  el.innerHTML = '<div class="standings-title">Final standings</div>';
  standings.forEach(s => {
    const row = document.createElement('div');
    row.className = 'standings-row' + (s.rank === 1 ? ' standings-leader' : '');
    row.innerHTML =
      `<span class="st-rank">${s.rank}</span>` +
      `<span class="st-name">${escapeHtml(s.name)}</span>` +
      `<span class="st-pts ${s.points > 0 ? 'pay-plus' : s.points < 0 ? 'pay-minus' : 'pay-zero'}">${s.points > 0 ? '+' : ''}${s.points}</span>`;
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
  dock.replaceChildren(buildHandDock({
    player: p,
    drawnId: s.drawnId ?? null,
    selectedId: selectedTileId,
    canDiscard,
    isTurn: s.currentTurn === pIdx,
    onTileClick: canDiscard ? (id) => {
      if (id === selectedTileId) { discardTile(id); return; } // second click discards it
      selectedTileId = id;
      socket.emit('selectTile', { tileId: id });
      render();
    } : null,
    onOrganize: s.handArranged ? () => socket.emit('organizeHand') : null,
    onReorder: (ids) => socket.emit('reorderHand', { order: ids }),
    onDiscard: canDiscard ? discardTile : null,
    layout: 'spread',
  }));
}

// ── Player name labels — one horizontal tag per seat ─────────────────────────
// Index = seat relative to the local player (0 = me, then right, top, left).
const LABEL_IDS = ['player-name-bar', 'label-right', 'label-top', 'label-left'];
const REL_POS   = ['bottom', 'right', 'top', 'left'];
const relSeat = seat => (((seat - myIndex) % gameState.players.length) + gameState.players.length) % gameState.players.length;

function renderNameLabels(atPos, s) {
  LABEL_IDS.forEach((id, rel) => {
    const label = document.getElementById(id);
    const p = s.players[atPos[REL_POS[rel]]];
    label.replaceChildren();
    if (!p) return;
    const span = (cls, text) => { const e = document.createElement('span'); e.className = cls; e.textContent = text; label.appendChild(e); };
    span('seat-wind', WIND_CN[p.seatWind] || '');
    label.firstChild.title = `${WIND_EN[p.seatWind] || ''} seat`;
    span('seat-name', p.name);
    span('player-points', p.points > 0 ? `+${p.points}` : String(p.points ?? 0));
    label.lastChild.title = 'Match points';
    span('seat-clock', '');
  });
}

// ── Player area ──────────────────────────────────────────────────────────────
// Every opponent uses the same block: face-down hand, flowers, melds. The seat's name
// tag is a static sibling in game.html, filled by renderNameLabels.
function renderArea(position, pIdx, s) {
  const el = document.getElementById(`tiles-${position}`);
  el.replaceChildren();
  const p = s.players[pIdx];
  if (!p) return;

  if (p.handCount > 0) {
    const backs = document.createElement('div');
    backs.className = 'player-hand-back';
    backs.title = `${p.handCount} hidden tiles`;
    for (let i = 0; i < p.handCount; i++) backs.appendChild(makeTile('back', { small: true }));
    el.appendChild(backs);
  }
  if (p.flowers?.length) {
    const flowers = document.createElement('div');
    flowers.className = 'player-flowers';
    p.flowers.forEach(f => flowers.appendChild(makeTile(f, { small: true })));
    el.appendChild(flowers);
  }
  if (p.melds?.length) appendMelds(el, p.melds);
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
function renderDiscards(s) {
  lastDiscardEl = null;
  for (const z of REL_POS) {
    const el = document.getElementById(`discard-${z}`);
    if (el) el.innerHTML = '';
  }
  if (!s.discardPile) return;
  s.discardPile.forEach(tile => {
    const zone = document.getElementById(`discard-${REL_POS[relSeat(tile.seat ?? 0)]}`);
    lastDiscardEl = zone.appendChild(makeTile(tile, { small: true }));
  });
  // Once someone takes the newest discard it leaves the pile, so nothing is ringed.
  if (lastDiscardEl && s.discardPile.at(-1).id === s.lastDiscard?.id) lastDiscardEl.classList.add('last-discard');
  // Long piles get smaller tiles on phones (style.css).
  const longest = Math.max(...REL_POS.map(z => document.getElementById(`discard-${z}`).children.length));
  document.getElementById('center').classList.toggle('crowded', longest > 12);
}


// ── Action bar ───────────────────────────────────────────────────────────────
// Build a claim button that shows the tiles forming the set above the label.
// discardTile is ringed so the player can see which tile triggers the claim.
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
  const btnDiscard = document.getElementById('btn-discard');
  btnDiscard.classList.add('hidden');
  selfPanel.innerHTML = '';
  claimPanel.innerHTML = '';

  const me = s.players[myIndex];
  if (!me) return;

  // My discard turn
  if (s.phase === 'discard' && s.currentTurn === myIndex && me.hand) {
    const picked = me.hand.find(t => t.id === selectedTileId);
    if (picked) {
      btnDiscard.textContent = `Discard ${tileName(picked)}`;
      btnDiscard.classList.remove('hidden');
    }

    // Self-draw win check
    if (Mahjong.checkWin(me.hand, me.melds, s.ruleset)) btnWin.classList.remove('hidden');

    // Concealed kong
    const groups = {};
    me.hand.forEach(t => { const k = `${t.suit}:${t.value}`; (groups[k] = groups[k] || []).push(t); });
    Object.values(groups).forEach(grp => {
      if (grp.length === 4) {
        const btn = document.createElement('button');
        btn.className = 'action-btn kong-btn';
        btn.textContent = `Kong, ${tileName(grp[0])}`;
        btn.onclick = () => socket.emit('declareKong', { tileId: grp[0].id });
        selfPanel.appendChild(btn);
      }
    });

    // Added kong (加槓): upgrade an exposed pong with the matching 4th tile
    me.melds.forEach(meld => {
      if (meld.type !== 'pong') return;
      const t = me.hand.find(h => h.suit === meld.tiles[0].suit && h.value === meld.tiles[0].value);
      if (!t) return;
      const btn = document.createElement('button');
      btn.className = 'action-btn kong-btn';
      btn.textContent = `Add ${tileName(t)} to kong`;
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
          btn.textContent = type === 'win' ? 'Win' : type[0].toUpperCase() + type.slice(1);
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
      btn.textContent = 'Win with this tile';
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
  if (panel) panel.innerHTML = '<span class="claim-sent">Answer sent</span>';
  if (sp) sp.innerHTML = '';
  renderStatus(gameState);
  driveClock(gameState);
  coach.render(gameState, myIndex, true);
}

// ── Turn clock + discard reveal ──────────────────────────────────────────────
// Does the local player have a claim (or kong to rob) to answer right now?
function canAct(s) {
  const me = s.players[myIndex];
  if (claimResponded || !me?.hand) return false;
  if (s.phase === 'rob' && s.robKong) {
    return s.robKong.seat !== myIndex && Mahjong.checkWin([...me.hand, s.robKong.tile], me.melds, s.ruleset);
  }
  const lc = localClaim(s, myIndex, Mahjong.getValidClaims, Mahjong.getChowOptions);
  return !!(lc.action || lc.ambiguous);
}

// My clock is the bar in the action row. Another player's clock is the seconds in their tag.
// Bots have no clock, so their tag is only highlighted.
function driveClock(s) {
  clearInterval(clockTick); clockTick = null;
  const myMove = canAct(s) || (s.phase === 'discard' && s.currentTurn === myIndex);
  const activeRel = myMove ? 0 : s.phase === 'discard' ? relSeat(s.currentTurn) : -1;
  LABEL_IDS.forEach((id, rel) => document.getElementById(id).classList.toggle('active', rel === activeRel));

  const bar = document.getElementById('my-clock');
  const clock = liveClock(s);
  bar.classList.toggle('idle', !(clock && myMove));
  if (!clock || activeRel < 0) return;
  const seatClock = document.querySelector(`#${LABEL_IDS[activeRel]} .seat-clock`);
  const tick = () => {
    const left = Math.max(0, clock.deadline - Date.now());
    const frac = timerFraction(left, clock.totalMs);
    if (myMove) {
      bar.style.setProperty('--frac', frac);
      bar.style.setProperty('--col', rampColor(frac));
      bar.lastElementChild.textContent = `${secondsLeft(left)} s`;
    } else seatClock.textContent = `${secondsLeft(left)} s`;
    if (left <= 0) { clearInterval(clockTick); clockTick = null; }
  };
  tick(); clockTick = setInterval(tick, 80);
}

function driveReveal(s) {
  const clock = liveClock(s);
  // Reaction panel: reveal every discard; during a claim or rob window upgrade to a
  // countdown + tap-to-act. Hidden outright at game over (no stale tile lingering).
  if (s.phase === 'over') { discardCtl.hide(); return; }
  const me = s.players[myIndex];

  let tile = null, caption = '', claim = null;
  if (s.phase === 'rob' && s.robKong) {
    tile = s.robKong.tile;
    caption = `${s.players[s.robKong.seat]?.name || ''} added to a kong`;
    claim = canAct(s)
      ? { clock, action: { type: 'win', tileIds: [] }, onClaim: () => sendClaim({ type: 'win', tileIds: [] }) }
      : { clock };   // everyone sees the countdown; only the eligible seat can act
  } else {
    tile = currentDiscard(s);
    if (tile && s.discardPile?.at(-1)?.id !== tile.id) { discardCtl.hide(); return; } // taken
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

// ── Seat actions and chat bubbles (the chat log itself is chat.js) ───────────
// Pong/kong/chow shows as a chip on the acting player's name tag, so it never covers tiles.
function showSeatAction(seat, type) {
  if (!gameState || myIndex == null) return;
  const chip = document.getElementById(`action-${REL_POS[relSeat(seat)]}`);
  chip.textContent = type[0].toUpperCase() + type.slice(1);
  chip.classList.remove('hidden');
  clearTimeout(chip._t);
  chip._t = setTimeout(() => chip.classList.add('hidden'), 2500);
}

// Chat messages sit in the free space beside a name tag, never over tiles: above the side
// seats' tags, left of the top player's and mine. Long ones are cut; the chat has them whole.
function positionChatMsgDivs() {
  const GAP = 8;
  LABEL_IDS.forEach((id, rel) => {
    const div = document.getElementById(`chat-msg-${REL_POS[rel]}`);
    if (!div.textContent) return;
    const tag = document.getElementById(id).getBoundingClientRect();
    const side = rel === 1 || rel === 3 || tag.left < 120;   // phones have no room on the left
    const seat = rel ? document.getElementById(`player-${REL_POS[rel]}`).getBoundingClientRect() : tag;
    div.style.maxWidth = `${side ? Math.max(110, seat.width) : Math.min(280, tag.left - 2 * GAP)}px`;
    const w = div.offsetWidth, h = div.offsetHeight;
    div.style.left = `${side ? Math.min(innerWidth - w - GAP, tag.left) : tag.left - w - GAP}px`;
    div.style.top = `${side ? Math.max(GAP, tag.top - h - 4) : tag.top + (tag.height - h) / 2}px`;
  });
}

function showChatMsg(seat, text) {
  if (!gameState || myIndex == null) return;
  const div = document.getElementById(`chat-msg-${REL_POS[relSeat(seat)]}`);
  div.textContent = text;
  div.style.display = '';
  div.classList.add('open');
  positionChatMsgDivs();
  clearTimeout(div._t);
  div._t = setTimeout(() => { div.classList.remove('open'); div.textContent = ''; }, 5000);
}
