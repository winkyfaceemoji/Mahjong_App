// The main flows on the real server: every page and module loads, all nine lessons make
// questions, a coached practice hand plays to the end, and two friends play and chat.
// Guests only: it never touches the accounts database's contents.
const { spawn } = require('child_process');
const net = require('net');
const path = require('path');
const { io } = require('socket.io-client');
const { getValidClaims, checkWin } = require('../mahjong');

let srv;
const done = code => { srv?.kill(); process.exit(code); };
const fail = m => { console.error('SMOKE FAILED:', m); done(1); };
setTimeout(() => fail('timed out'), 60000);
const ok = m => console.log('  ✓', m);
const once = (s, e, want = () => true) => new Promise((r, no) => {
  const t = setTimeout(() => no(new Error(`no ${e} within 20 s`)), 20000);
  const h = d => { if (want(d)) { clearTimeout(t); s.off(e, h); r(d); } }; s.on(e, h);
});

(async () => {
  const port = await new Promise(r => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => r(p)); }); });
  const url = `http://localhost:${port}`;
  srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT: port, SOLO_BOT_MS: '15', BOT_DELAY_MS: '15' }, stdio: ['ignore', 'ignore', 'inherit'] });
  srv.on('exit', c => fail(`the server stopped (${c})`));
  for (let i = 0; ; i++) { try { await fetch(url); break; } catch (_) { if (i > 50) fail('the server never answered'); await new Promise(r => setTimeout(r, 100)); } }

  // Follow every script, module and stylesheet from each page.
  const seen = new Set(), queue = ['/', '/game.html', '/game3d.html', '/sandbox.html'];
  while (queue.length) {
    const u = queue.pop(); if (seen.has(u)) continue; seen.add(u);
    const res = await fetch(url + u); if (!res.ok) fail(`${u} answered ${res.status}`);
    if (!/\.(js|css|html)$|\/$/.test(u)) continue;
    const text = await res.text();
    for (const m of text.matchAll(/(?:src|href)="([^":?#]+\.(?:js|css|svg|png))"|(?:from|import)\s*\(?\s*'([./][^']+\.js)'/g)) queue.push(new URL(m[1] || m[2], url + u).pathname);
  }
  // Every element game.js looks up by a fixed id must exist in game.html.
  const html = await (await fetch(`${url}/game.html`)).text(), js = await (await fetch(`${url}/game.js`)).text();
  for (const [, id] of js.matchAll(/getElementById\('([\w-]+)'\)/g)) if (!html.includes(`id="${id}"`)) fail(`game.js uses #${id}, missing from game.html`);
  ok(`${seen.size} pages, modules and styles load`);

  const L = await import('../public/shared/lesson-core.js'), C = await import('../public/shared/coach-core.js');
  for (const s of L.STEPS.filter(x => x.lesson)) { const r = L.newRound(s.id); while (!r.over()) { if (!r.question().ask) fail(s.id); r.next(); } if (!r.passed()) fail(`${s.id} can't be passed`); }
  ok('all 9 lessons run');

  const player = async () => {
    const s = io(url, { transports: ['websocket'] }); await once(s, 'connect');
    s.on('gameUpdate', g => {
      const me = g.players[g.playerIndex], i = g.playerIndex;
      if (g.phase === 'discard' && g.currentTurn === i) {
        if (checkWin(me.hand, me.melds, g.ruleset)) s.emit('declareWin'); else s.emit('discard', { tileId: C.rankDiscards(me.hand, me.melds)[0].tile.id });
      } else if (g.phase === 'claim' && g.lastDiscardPlayer !== i) {
        const v = getValidClaims(me.hand, me.melds, g.lastDiscard, (g.lastDiscardPlayer + 1) % 4 === i, g.ruleset);
        if (v.includes('win')) s.emit('claim', { type: 'win' }); else s.emit('pass');
      }
    });
    return s;
  };
  const over2 = s => once(s, 'gameOver');
  const a = await player();
  a.emit('createRoom', { playerName: 'You' }); await once(a, 'roomCreated');
  for (let i = 0; i < 3; i++) a.emit('addBot', { difficulty: ['easy', 'normal', 'hard'][i] });
  a.emit('setTimers', { turnTimer: 0, reactTimer: 15 }); a.emit('startGame');
  const r = await once(a, 'gameOver'); a.disconnect();
  ok(`a practice hand plays to the end (${r.type})`);

  const b = await player(), c = await player();
  b.emit('createRoom', { playerName: 'Ann' }); const { code } = await once(b, 'roomCreated');
  c.emit('joinRoom', { code, playerName: 'Ben' }); await once(c, 'roomJoined');
  b.emit('addBot', {}); b.emit('addBot', {});
  const heard = once(c, 'chatMessage', m => m.text === 'hello'); b.emit('chat', { text: 'hello' }); await heard;
  const over = Promise.all([once(b, 'gameOver'), once(c, 'gameOver')]);
  b.emit('startGame'); await over;
  const next = once(c, 'gameUpdate', g => g.phase === 'discard' && g.discardPile.length === 0);
  b.emit('nextHandVote', { value: true }); c.emit('nextHandVote', { value: true }); await next;
  const ended = once(b, 'matchOver');
  await Promise.race([over2(b), ended]);
  b.emit('endMatchVote', { value: true }); c.emit('endMatchVote', { value: true });
  if ((await ended).standings.length !== 4) fail('final standings are missing players');
  ok('two friends join by code, chat, play two hands and end the match');
  console.log('\nSMOKE PASSED'); srv.removeAllListeners('exit'); done(0);
})().catch(e => fail(e.message));
