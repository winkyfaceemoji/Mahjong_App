// Practice at the server: tidy hands, resumable hand-over screen, configurable solo bot pace.
const { spawn } = require('child_process');
const path = require('path');
const assert = require('assert');
const { io } = require('socket.io-client');
const { sortTiles, getValidClaims, checkWin } = require('../mahjong');

const PORT = process.env.PORT || 3104;
const URL = `http://localhost:${PORT}`;
const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT, SOLO_BOT_MS: '15' }, stdio: 'ignore' });
process.on('exit', () => srv.kill());
const watchdog = setTimeout(() => { console.error('FAIL: timeout'); process.exit(1); }, 40000);
const conn = () => new Promise(r => { const s = io(URL, { transports: ['websocket'] }); s.once('connect', () => r(s)); });
const once = (s, e, ok = () => true) => new Promise(r => { const h = d => { if (ok(d)) { s.off(e, h); r(d); } }; s.on(e, h); });
const ids = ts => ts.map(t => t.id);

(async () => {
  const a = await conn();
  a.emit('createRoom', { playerName: 'Learner' });
  const { code, token } = await once(a, 'roomCreated');
  for (let i = 0; i < 3; i++) a.emit('addBot', { difficulty: 'easy' });
  a.emit('setTimers', { turnTimer: 0, reactTimer: 0 });
  const dealt = once(a, 'gameUpdate', s => s.phase === 'discard' && s.currentTurn === 0);
  a.emit('startGame');
  const s = await dealt;
  const tidy = st => { const h = st.players[0].hand, rest = h.filter(t => t.id !== st.drawnId); return ids(rest).join() === ids(sortTiles(rest)).join() && (st.drawnId == null || h.at(-1).id === st.drawnId); };
  assert.ok(tidy(s), 'hand is dealt sorted with the drawn tile last'); assert.strictEqual(s.handArranged, false);
  console.log('  ✓ hand is dealt sorted, drawn tile on the right');

  const moved = once(a, 'gameUpdate', x => x.handArranged);
  a.emit('reorderHand', { order: ids(s.players[0].hand).reverse() });
  assert.strictEqual(ids((await moved).players[0].hand).join(), ids(s.players[0].hand).reverse().join());
  const back = once(a, 'gameUpdate', x => !x.handArranged);
  a.emit('organizeHand'); assert.ok(tidy(await back));
  console.log('  ✓ dragging sticks, Sort goes back to tidy');

  // Practice has no clock: a tile you may take waits for you.
  const mine = st => st.phase === 'claim' && st.lastDiscardPlayer !== 0
    && getValidClaims(st.players[0].hand, st.players[0].melds, st.lastDiscard, st.lastDiscardPlayer === 3, st.ruleset).length > 0;
  let open = null;
  const wait = st => { if (mine(st)) open = st; else if (st.phase === 'discard' && st.currentTurn === 0) a.emit('discard', { tileId: st.players[0].hand.at(-1).id }); };
  a.on('gameUpdate', wait);
  a.emit('requestState');
  await once(a, 'gameUpdate', mine);
  a.off('gameUpdate', wait);
  assert.strictEqual(open.claimDeadline, null, 'no deadline at a practice table');
  await new Promise(r => setTimeout(r, 1500));
  const still = once(a, 'gameUpdate'); a.emit('requestState');
  assert.ok(mine(await still), 'the choice is still open');
  console.log('  ✓ a tile you may take waits until you answer');

  a.on('gameUpdate', st => {
    if (st.phase === 'discard' && st.currentTurn === 0) a.emit('discard', { tileId: st.players[0].hand.at(-1).id });
    else if (st.phase === 'claim' && st.lastDiscardPlayer !== 0) a.emit('pass');
  });
  const over = once(a, 'gameOver');
  a.emit('requestState');
  const result = await over;
  if (result.type === 'draw') assert.strictEqual(result.winnerHand, undefined);
  else assert.ok(checkWin(result.winnerHand.hand, result.winnerHand.melds), 'the hand-over result carries the winning hand');
  a.disconnect();
  const b = await conn(); const again = once(b, 'gameOver');
  b.emit('rejoin', { code, token });
  assert.strictEqual((await again).type, result.type);
  console.log('  ✓ refreshing on the hand-over screen brings it back');
  const next = once(b, 'gameUpdate', x => x.phase === 'discard' && x.wallCount > 60);
  b.emit('nextHandVote', { value: true }); await next;
  console.log('  ✓ and the next hand still starts');
  console.log('\nALL PRACTICE TESTS PASSED'); clearTimeout(watchdog); process.exit(0);
})().catch(e => { console.error('FAIL:', e.message); process.exit(1); });
