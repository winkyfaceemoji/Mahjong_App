// Pure, dependency-free wording for the 2D status line: what is happening and what the
// local player should do. NO DOM, NO sockets. Unit-tested in Node (test/status-core.test.js).

const SUIT_NAMES = { man: 'Character', pin: 'Dot', bam: 'Bamboo' };
const cap = s => s[0].toUpperCase() + s.slice(1);

export function tileName(tile) {
  if (tile.suit === 'wind' || tile.suit === 'dragon') return `${cap(tile.value)} ${tile.suit}`;
  const plural = tile.value === 1 || tile.suit === 'bam' ? '' : 's';
  return `${tile.value} ${SUIT_NAMES[tile.suit]}${plural}`;
}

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
      ? `${who(gs.robKong.seat)} added ${tileName(gs.robKong.tile)} to a kong`
      : `${who(gs.lastDiscardPlayer)} discarded ${tileName(gs.lastDiscard)}`;
    return canAct ? { text: `${text}: ${rob ? 'win with it' : 'claim it'} or pass`, act: true } : { text, act: false };
  }
  if (gs.currentTurn === myIndex) {
    return { text: `Your turn: ${canWin ? 'you can win, or discard a tile' : 'choose a tile to discard'}`, act: true };
  }
  return { text: `Waiting for ${who(gs.currentTurn)} to discard`, act: false };
}
