const { checkWin, getValidClaims, getChowOptions } = require('./mahjong');
const Coach = require('./public/shared/coach-core.js');

const pairsOk = ruleset => ruleset?.allow?.sevenPairs !== false;

const BOT_NAMES = ['Bot Mei', 'Bot Kai', 'Bot Lin', 'Bot Bao', 'Bot Yu', 'Bot Jin'];

function pickBotName(existingNames) {
  const free = BOT_NAMES.filter(n => !existingNames.includes(n));
  return free[0] || `Bot ${Math.floor(Math.random() * 900) + 100}`;
}

// How much a tile contributes to the rest of the hand. Higher = keep.
function tileUsefulness(tile, hand) {
  const others = hand.filter(t => t !== tile);
  let score = 0;

  const matches = others.filter(t => t.suit === tile.suit && t.value === tile.value).length;
  score += matches * 50; // pair partner 50, triplet partners 100

  if (['man', 'pin', 'bam'].includes(tile.suit)) {
    for (const t of others) {
      if (t.suit !== tile.suit) continue;
      const d = Math.abs(t.value - tile.value);
      if (d === 1) score += 25;
      else if (d === 2) score += 10;
    }
    // Central tiles connect to more sequences
    if (tile.value >= 3 && tile.value <= 7) score += 3;
    else if (tile.value === 2 || tile.value === 8) score += 1;
  }

  return score;
}

// Pick a tile to discard.
//   easy   - a beginner: usually throws its loneliest tile, sometimes a random one
//   normal - the old tile-usefulness rule
//   hard   - gets closest to a finished hand, counting tiles already on the table
function chooseDiscard(hand, difficulty = 'normal', discardPile = [], { melds = [], ruleset } = {}) {
  if (!hand.length) return null;
  if (difficulty === 'easy' && Math.random() < 0.12) return hand[Math.floor(Math.random() * hand.length)];
  if (difficulty === 'hard') return Coach.rankDiscards(hand, melds, Coach.countsOf(discardPile), pairsOk(ruleset))[0].tile;
  return hand.map(t => ({ t, s: tileUsefulness(t, hand) })).sort((x, y) => x.s - y.s)[0].t;
}

// Find a concealed 4-of-a-kind worth declaring, if any
function findConcealedKong(hand) {
  const groups = {};
  for (const t of hand) {
    const k = `${t.suit}:${t.value}`;
    (groups[k] = groups[k] || []).push(t);
  }
  for (const grp of Object.values(groups)) {
    if (grp.length === 4) return grp[0];
  }
  return null;
}

function countPairs(tiles) {
  const groups = {};
  for (const t of tiles) {
    const k = `${t.suit}:${t.value}`;
    groups[k] = (groups[k] || 0) + 1;
  }
  return Object.values(groups).filter(c => c >= 2).length;
}

// Decide how to respond to a discard. Returns {type, tileIds} or null to pass.
// Wins are always taken. Normal/hard only take a tile that brings them closer to winning;
// easy passes most chances.
function decideClaim(hand, melds, discard, isNext, difficulty = 'normal', ruleset) {
  const valid = getValidClaims(hand, melds, discard, isNext, ruleset);
  if (valid.includes('win')) return { type: 'win' };
  if (difficulty === 'easy' && Math.random() < 0.6) return null;
  const same = hand.filter(t => t.suit === discard.suit && t.value === discard.value);
  const worth = (use, type) => Coach.judgeClaim(hand, melds, use, discard, type, pairsOk(ruleset));
  if (valid.includes('kong') && worth(same.slice(0, 3), 'kong').after <= Coach.away(hand, melds, pairsOk(ruleset))) return { type: 'kong' };
  if (valid.includes('pong') && worth(same.slice(0, 2), 'pong').closer) return { type: 'pong' };
  if (valid.includes('chow')) {
    for (const o of getChowOptions(hand, discard)) {
      const use = o.filter(t => t !== discard);
      if (worth(use, 'chow').closer) return { type: 'chow', tileIds: use.map(t => t.id) };
    }
  }
  return null;
}

module.exports = { pickBotName, chooseDiscard, findConcealedKong, decideClaim, checkWin };
