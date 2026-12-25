// Pure, dependency-free wording for the 2D status line: what is happening and what the
// local player should do. NO DOM, NO sockets. Unit-tested in Node (test/status-core.test.js).

// Same names as the lessons and the coach.
import { tileName } from './coach-core.js';
export { tileName };

// canAct = the local player has a claim (or a kong to rob) to answer.
// Returns { text, act } where act means the local player has to do something.
export function statusLine(gs, myIndex, { canAct = false, canWin = false, responded = false } = {}) {
  const who = seat => (seat === myIndex ? 'You' : gs.players[seat]?.name || 'Someone');
  if (gs.phase === 'over') return { text: 'Hand over', act: false };
  if (gs.phase === 'claim' || gs.phase === 'rob') {
    if (responded) return { text: 'Waiting for the other players', act: false };
    const rob = gs.phase === 'rob';
    // Won hand: the server has already cleared the tile, and gameOver follows.
    if (rob && !gs.robKong) return { text: 'Hand over', act: false };
    const text = rob
      ? `${who(gs.robKong.seat)} added the ${tileName(gs.robKong.tile)} to a kong`
      : `${who(gs.lastDiscardPlayer)} discarded the ${tileName(gs.lastDiscard)}`;
    return canAct ? { text: `${text}: ${rob ? 'win with it' : 'claim it'} or pass`, act: true } : { text: `${text}: waiting for the others`, act: false };
  }
  if (gs.currentTurn === myIndex) {
    return { text: `Your turn: ${canWin ? 'you can win, or discard a tile' : 'choose a tile to discard'}`, act: true };
  }
  return { text: `Waiting for ${who(gs.currentTurn)} to discard`, act: false };
}
