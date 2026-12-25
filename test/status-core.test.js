// Unit tests for the 2D status line (public/shared/status-core.js).
const assert = require('assert');

(async () => {
const { statusLine, tileName } = await import('../public/shared/status-core.js');

const players = [{ name: 'Alex' }, { name: 'Bot Mei' }, { name: 'Bot Kai' }, { name: 'Bot Lin' }];
const six = { suit: 'man', value: 6, id: 1 };
const line = (gs, opts) => statusLine({ players, currentTurn: 1, ...gs }, 0, opts);

assert.equal(tileName(six), '6 of characters');
assert.equal(tileName({ suit: 'pin', value: 1 }), '1 of dots');
assert.equal(tileName({ suit: 'bam', value: 9 }), '9 of bamboo');
assert.equal(tileName({ suit: 'wind', value: 'east' }), 'East wind');
assert.equal(tileName({ suit: 'dragon', value: 'red' }), 'red dragon');

assert.deepEqual(line({ phase: 'discard', currentTurn: 0 }), { text: 'Your turn: choose a tile to discard', act: true });
assert.deepEqual(line({ phase: 'discard', currentTurn: 0 }, { canWin: true }), { text: 'Your turn: you can win, or discard a tile', act: true });
assert.deepEqual(line({ phase: 'discard' }), { text: 'Waiting for Bot Mei to discard', act: false });

const claim = { phase: 'claim', lastDiscard: six, lastDiscardPlayer: 3 };
assert.deepEqual(line(claim, { canAct: true }), { text: 'Bot Lin discarded the 6 of characters: claim it or pass', act: true });
assert.deepEqual(line(claim), { text: 'Bot Lin discarded the 6 of characters: waiting for the others', act: false });
assert.deepEqual(line({ ...claim, lastDiscardPlayer: 0 }), { text: 'You discarded the 6 of characters: waiting for the others', act: false });
assert.deepEqual(line(claim, { responded: true }), { text: 'Waiting for the other players', act: false });

const rob = { phase: 'rob', robKong: { seat: 2, tile: six } };
assert.deepEqual(line(rob, { canAct: true }), { text: 'Bot Kai added the 6 of characters to a kong: win with it or pass', act: true });
assert.deepEqual(line(rob), { text: 'Bot Kai added the 6 of characters to a kong: waiting for the others', act: false });
// The server clears the tile before the last broadcast of a won hand, phase unchanged.
assert.deepEqual(line({ phase: 'rob', robKong: null }), { text: 'Hand over', act: false });
assert.deepEqual(line({ phase: 'over' }), { text: 'Hand over', act: false });

console.log('status-core tests passed');
})().catch(e => { console.error(e); process.exit(1); });
