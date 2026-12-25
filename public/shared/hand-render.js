// hand-render.js — shared DOM builders for tile elements and the bottom hand dock.
// Imported by BOTH clients: the 2D board (game.js, an ES module) and the 3D HUD
// overlay (hud.js). Visual styling lives in /shared/hand-dock.css; this module owns
// the DOM structure so the two clients stay in lockstep. (buildHandDock is added in
// a later task.) Pure of sockets/Three.js — it only builds DOM from data + callbacks.
import { tileImageSrc, tileLabel, tileGlyph } from '/shared/rules-client.js';

// makeTileEl(tile, opts) → a .tile card. Renders a PNG face (man/pin/bam/wind/
// dragon), a CSS back (the 'back' sentinel / null), or a glyph + label (flowers).
export function makeTileEl(tile, { small = false, selected = false, clickable = false, highlight = false, onClick = null } = {}) {
  const el = document.createElement('div');
  const kind =
    (!tile || tile === 'back') ? 'tile-back' :
    (tile.suit === 'flower')   ? 'tile-flower' : '';
  el.className = ['tile', kind, small && 'sm', selected && 'selected', clickable && 'clickable', highlight && 'last-discard'].filter(Boolean).join(' ');
  if (tile && tile !== 'back') el.title = tileLabel(tile);

  const src = tileImageSrc(tile);
  if (src) {
    const img = document.createElement('img');
    img.className = 'tile-face';
    img.src = src; img.alt = tileLabel(tile); img.draggable = false;
    el.appendChild(img);
  } else if (tile && tile !== 'back') {
    const g = document.createElement('span'); g.className = 'tile-glyph'; g.textContent = tileGlyph(tile);
    const l = document.createElement('span'); l.className = 'tile-label'; l.textContent = tileLabel(tile);
    el.append(g, l);
  }
  // else: face-down 'back' / null — the CSS .tile-back draws itself, no children.

  if (onClick) el.addEventListener('click', onClick);
  return el;
}

// buildHandDock(opts) → the .hand-dock element (header + hand row) for the local
// player. Client-agnostic: the caller supplies data + callbacks so 2D and 3D wire
// their own select/discard/organize paths. Built with createElement + textContent
// (no innerHTML), so player names need no escaping.
export function buildHandDock({
  player, drawnId = null, selectedId = null, canDiscard = false, isTurn = false,
  onTileClick = null, onOrganize = null, onReorder = null, onDiscard = null,
  dragToDiscard = true, onToggleDrag = null,
  layout = 'compact',
} = {}) {
  const dock = document.createElement('div');
  dock.className = 'hand-dock';
  // Layout. 'compact' (default) is one centred header row above the hand. 'spread' (the 2D
  // board) flanks the centred hand with a flowers/melds cluster (far left) + controls
  // (right); its CSS lives in style.css. 'bare' (the 3D HUD) is ONLY the hand-tile row —
  // no header (name/flowers/melds/controls) and no background bar (see .hand-dock--bare in
  // hand-dock.css) — so organize/shuffle move to the 3D o/s hotkeys.
  const spread = layout === 'spread';
  const bare = layout === 'bare';
  if (spread) dock.classList.add('hand-dock--spread');
  if (bare) dock.classList.add('hand-dock--bare');
  if (!player) return dock;

  // Hand row (freshly-drawn tile gapped on the right) — present in EVERY layout; the
  // lift+spread hover (attachSeamlessHover) and click-to-discard ride on it.
  const row = document.createElement('div');
  row.className = 'hand-dock-row';
  const hand = player.hand || [];
  // Force the drawn tile to the visual far-right ONLY if the server already has it last
  // (meaning it hasn't been explicitly sorted or dragged). Once the user sorts or drags,
  // the server returns it at its intentional position — honour that instead.
  const drawnIsServerLast = drawnId != null && hand.length > 0 && hand[hand.length - 1].id === drawnId;
  const ordered = drawnIsServerLast
    ? [...hand.filter(t => t.id !== drawnId), ...hand.filter(t => t.id === drawnId)]
    : hand;
  ordered.forEach(tile => {
    const el = makeTileEl(tile, {
      selected: tile.id === selectedId,
      clickable: canDiscard,
      onClick: (canDiscard && onTileClick) ? () => onTileClick(tile.id) : null,
    });
    el.dataset.tileId = String(tile.id);
    if (tile.id === drawnId && drawnIsServerLast) el.classList.add('just-drawn');
    if (onReorder) el.classList.add('can-drag');
    if (!dragToDiscard && canDiscard && onDiscard) {
      el.addEventListener('dblclick', (e) => { e.stopPropagation(); onDiscard(tile.id); });
    }
    row.appendChild(el);
  });
  attachSeamlessHover(row);
  if (onReorder) attachDragReorder(row, { onReorder, onDiscard: dragToDiscard ? onDiscard : null });

  // 3D 'bare': just the hand-tile bar — no header at all.
  if (bare) { dock.appendChild(row); return dock; }

  const windMap = { east: '東', south: '南', west: '西', north: '北' };

  // Header: player identity (wind + name + session points).
  const header = document.createElement('div');
  header.className = 'hand-dock-header';
  const id = document.createElement('div');
  id.className = 'hand-dock-id';
  const wind = document.createElement('span'); wind.className = 'seat-wind'; wind.textContent = windMap[player.seatWind] || '';
  const name = document.createElement('span'); name.textContent = player.name || '';
  const pts = document.createElement('span'); pts.className = 'player-points'; pts.title = 'Session score'; pts.textContent = player.points ?? 0;
  id.append(name, wind, pts);
  header.appendChild(id);

  // Flowers, melds, controls — built here, then placed by layout (header row vs body grid).
  let flowersEl = null;
  if (player.flowers && player.flowers.length) {
    flowersEl = document.createElement('div'); flowersEl.className = 'hand-dock-flowers';
    player.flowers.forEach(f => flowersEl.appendChild(makeTileEl(f, { small: true })));
  }
  let meldsEl = null;
  if (player.melds && player.melds.length) {
    meldsEl = document.createElement('div'); meldsEl.className = 'hand-dock-melds';
    player.melds.forEach(meld => {
      const m = document.createElement('div'); m.className = 'meld';
      meld.tiles.forEach(t => m.appendChild(makeTileEl(t, { small: true })));
      meldsEl.appendChild(m);
    });
  }
  let controlsEl = null;
  if (onOrganize || onToggleDrag) {
    controlsEl = document.createElement('div'); controlsEl.className = 'hand-dock-controls';
    if (onToggleDrag) {
      const dragBtn = ctrlBtn(
        dragToDiscard ? 'Discard by dragging' : 'Discard by double-click',
        dragToDiscard
          ? 'Drag a tile onto the table to discard it. Click to switch to double-click.'
          : 'Double-click a tile to discard it. Click to switch to dragging.',
        onToggleDrag
      );
      controlsEl.appendChild(dragBtn);
    }
    if (onOrganize) controlsEl.appendChild(ctrlBtn('Sort hand', 'Auto-sort your hand', onOrganize));
  }

  if (spread) {
    // 3-zone body: [flowers left | hand centre | melds+controls right].
    // Col 1 flowers and col 3 melds flank the hand with border separators for visual clarity.
    const body = document.createElement('div'); body.className = 'hand-dock-body';
    const side = document.createElement('div'); side.className = 'hand-dock-side';
    if (flowersEl) side.appendChild(flowersEl);
    const centerGroup = document.createElement('div'); centerGroup.className = 'hand-center-group';
    centerGroup.appendChild(row);
    const rightGroup = document.createElement('div'); rightGroup.className = 'hand-dock-right';
    if (meldsEl) rightGroup.appendChild(meldsEl);
    if (controlsEl) rightGroup.appendChild(controlsEl);
    body.append(side, centerGroup, rightGroup);
    dock.append(header, body);
  } else {
    // Compact: identity + flowers + melds + controls share the header row above the hand.
    if (flowersEl) header.appendChild(flowersEl);
    if (meldsEl) header.appendChild(meldsEl);
    if (controlsEl) header.appendChild(controlsEl);
    dock.append(header, row);
  }
  return dock;
}

// Seamless hover: drive the hovered tile from the pointer's X over the (gapless) row,
// using transform-independent layout positions (offsetLeft/offsetWidth) so the lift +
// neighbour-spread transforms never open a dead zone the cursor can fall into — the
// mouse travels the whole hand (incl. across the drawn-tile gap) without flicker. The
// row is position:relative, so a tile's offsetLeft is measured from the row's edge.
function attachSeamlessHover(row) {
  let last = null;
  const pick = (clientX, clientY) => {
    const all = [...row.children].filter(t => t.classList.contains('tile'));
    if (!all.length) return null;
    const box = row.getBoundingClientRect();
    const x = clientX - box.left, y = clientY - box.top; // pointer in the row's space
    // On a phone the hand wraps to two lines: only consider the line nearest the pointer.
    const lineDist = t => Math.abs(y - (t.offsetTop + t.offsetHeight / 2));
    const line = all.reduce((a, b) => (lineDist(b) < lineDist(a) ? b : a)).offsetTop;
    const tiles = all.filter(t => t.offsetTop === line);
    const lastTile = tiles[tiles.length - 1];
    // Outside the tiles' span (in the empty margin beside the hand) → no tile hovered.
    if (x < tiles[0].offsetLeft || x >= lastTile.offsetLeft + lastTile.offsetWidth) return null;
    let best = null, bestDist = Infinity;
    for (const t of tiles) {
      const l = t.offsetLeft, r = l + t.offsetWidth;
      if (x >= l && x < r) return t;       // inside a tile
      const d = x < l ? l - x : x - r;     // else nearest (bridges the drawn-tile gap)
      if (d < bestDist) { bestDist = d; best = t; }
    }
    return best;
  };
  row.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;              // no hover on touch
    if (row.classList.contains('row-dragging')) return; // suppress hover during drag
    const t = pick(e.clientX, e.clientY);
    if (t === last) return;
    if (last) last.classList.remove('is-hover');
    if (t) t.classList.add('is-hover');
    last = t;
  });
  row.addEventListener('pointerleave', () => {
    if (last) last.classList.remove('is-hover');
    last = null;
  });
}

function attachDragReorder(row, { onReorder, onDiscard } = {}) {
  row.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    const tile = e.target.closest('.tile[data-tile-id]');
    if (!tile) return;

    const dragId = Number(tile.dataset.tileId);
    const rect = tile.getBoundingClientRect();
    const offX = e.clientX - rect.left;
    const offY = e.clientY - rect.top;

    let isDragging = false;
    let placeholder = null;

    // Returns all tile elements in the row EXCEPT the dragged tile
    function otherTiles() {
      return [...row.querySelectorAll('.tile[data-tile-id]')]
        .filter(t => Number(t.dataset.tileId) !== dragId);
    }

    // Move the placeholder (the visible gap) to the correct insertion slot
    function movePlaceholder(cx, cy) {
      if (!placeholder || !otherTiles().length) return;
      // Pick the line nearest the pointer first (the hand wraps on phones), then the slot
      // on it by X alone, so drifting above or below the tiles doesn't change the slot.
      const tiles = otherTiles();
      const box = new Map(tiles.map(t => [t, t.getBoundingClientRect()]));
      const dist = t => Math.abs(cy - (box.get(t).top + box.get(t).height / 2));
      const top = box.get(tiles.reduce((a, b) => (dist(b) < dist(a) ? b : a))).top;
      const line = tiles.filter(t => Math.abs(box.get(t).top - top) < 2);
      const insertBefore = line.find(t => cx < box.get(t).left + box.get(t).width / 2)
        || tiles[tiles.indexOf(line[line.length - 1]) + 1];
      if (insertBefore) row.insertBefore(placeholder, insertBefore);
      else              row.appendChild(placeholder);
    }

    function onMove(e2) {
      const dx = e2.clientX - e.clientX, dy = e2.clientY - e.clientY;
      if (!isDragging) {
        if (dx * dx + dy * dy < 25) return;
        isDragging = true;

        // Placeholder holds the tile's gap while it floats
        placeholder = document.createElement('div');
        placeholder.className = 'drag-placeholder';
        Object.assign(placeholder.style, {
          width: rect.width + 'px', height: rect.height + 'px',
          display: 'inline-block', flexShrink: '0', pointerEvents: 'none',
        });
        row.insertBefore(placeholder, tile);
        row.classList.add('row-dragging');

        // Lift the actual tile — no ghost clone
        Object.assign(tile.style, {
          position: 'fixed',
          left: rect.left + 'px', top: rect.top + 'px',
          width: rect.width + 'px', height: rect.height + 'px',
          margin: '0', zIndex: '9999', pointerEvents: 'none',
          transform: 'rotate(5deg) scale(1.12)',
          boxShadow: '4px 12px 20px rgba(0,0,0,0.65)',
          transition: 'none', opacity: '1',
        });

        for (const t of row.querySelectorAll('.tile.is-hover')) t.classList.remove('is-hover');
      }

      tile.style.left = (e2.clientX - offX) + 'px';
      tile.style.top  = (e2.clientY - offY) + 'px';

      const under = document.elementFromPoint(e2.clientX, e2.clientY);
      const overCenter = !!under?.closest('#center');
      document.getElementById('center')?.classList.toggle('drag-over', overCenter);

      if (!overCenter && onReorder) movePlaceholder(e2.clientX, e2.clientY);
    }

    function onUp(e2) {
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onUp);
      if (!isDragging) return;

      tile.addEventListener('click', ev => ev.stopPropagation(), { once: true, capture: true });

      const under = document.elementFromPoint(e2.clientX, e2.clientY);
      const overCenter = !!under?.closest('#center');
      document.getElementById('center')?.classList.remove('drag-over');

      // Read the intended order from DOM before we clean up
      const finalIds = [];
      for (const child of [...row.children]) {
        if (child === tile)        continue;          // dragged tile — represented by placeholder
        if (child === placeholder) finalIds.push(dragId);
        else if (child.dataset?.tileId) finalIds.push(Number(child.dataset.tileId));
      }

      // Restore: slot the tile back where the placeholder sits, then remove placeholder
      row.classList.remove('row-dragging');
      row.insertBefore(tile, placeholder);
      tile.removeAttribute('style');
      placeholder.remove();
      placeholder = null;

      if (overCenter && onDiscard) { onDiscard(dragId); return; }
      if (onReorder && finalIds.length) onReorder(finalIds);
    }

    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp);
  });
}

function ctrlBtn(label, title, fn) {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'hand-ctrl-btn';
  b.textContent = label; b.title = title;
  b.addEventListener('click', fn);
  return b;
}
