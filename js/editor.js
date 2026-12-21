// Layout editor: drag the walls of a drafted plan to resize rooms. It edits the band plan itself (rows from the road
// to the back, rooms left to right), so every edit stays a valid tiling of the plot; the rule check is re-run live.
//   wall between two rooms in a row  -> one room grows, its neighbour shrinks
//   wall between two rows            -> one row gets deeper, the next one shallower
//   inner edges of a washroom        -> the washroom gets wider / deeper inside its room
import { planFrame, planSVG } from './svg.js';
import { fmtLen } from './units.js';
import { OPEN } from './bands.js';
import { turningStair } from './layout.js';

const SNAP = 0.5;
const snap = (v) => Math.round(v / SNAP) * SNAP;
const clone = (p) => JSON.parse(JSON.stringify(p));
const FIXED = new Set(['void', 'lawn']);                       // setback strips: not walls you drag

// ---------------------------------------------------------------- slicing trees: every cut is a wall you can drag
const at = (node, path) => path.reduce((n, k) => n.kids[k], node);

function treeHandles(plan, all = false) {
  const out = [];
  // the front lawn band stays as drawn; the open strips around the house are its outer walls, which can be dragged (the plot setbacks)
  const isFixed = (n) => n.k === 'room' && (all ? FIXED.has(n.t) : n.t === 'lawn');
  const isOpen = (n) => n.k === 'room' && OPEN.has(n.t);
  const go = (node, x, y, w, d, path) => {
    if (node.k === 'room') {
      if (node.bath) {
        const [bw, bd, side] = node.bath;
        const bx = side === 'L' ? x : x + w - bw;
        out.push({ kind: 'bw', tree: true, path, rw: w, rd: d, x: side === 'L' ? x + bw : x + w - bw, z0: y + d - bd, z1: y + d });
        out.push({ kind: 'bd', tree: true, path, rw: w, rd: d, z: y + d - bd, x0: bx, x1: bx + bw });
      }
      return;
    }
    const total = node.k === 'H' ? d : w;
    const parts = [...node.sizes, total - node.sizes.reduce((a, b) => a + b, 0)];
    let pos = 0;
    parts.forEach((sz, k) => {
      const kid = node.kids[k];
      if (node.k === 'H') go(kid, x, y + pos, w, sz, [...path, k]); else go(kid, x + pos, y, sz, d, [...path, k]);
      pos += sz;
      const next = node.kids[k + 1];
      if (!next || (!all && (isFixed(kid) || isFixed(next))) || (isOpen(kid) && isOpen(next))) return;
      out.push(node.k === 'H'
        ? { kind: 'row', tree: true, path, k, parts, z: y + pos, x0: x, x1: x + w }
        : { kind: 'col', tree: true, path, k, parts, x: x + pos, z0: y, z1: y + d });
    });
  };
  go(plan.tree, 0, 0, plan.plot.w, plan.plot.d, []);
  return out;
}

function applyTree(p, h, dx, dz) {
  if (h.kind === 'bw' || h.kind === 'bd') {
    const leaf = at(p.tree, h.path);
    if (h.kind === 'bw') leaf.bath[0] = Math.max(3, Math.min(h.rw - 1, leaf.bath[0] + snap(leaf.bath[2] === 'L' ? dx : -dx)));
    else leaf.bath[1] = Math.max(3, Math.min(h.rd - 2, leaf.bath[1] - snap(dz)));
    return p;
  }
  const node = at(p.tree, h.path);
  const horiz = node.k === 'H';
  // smallest a part may get: room for its washroom, a walkable corridor, a usable room; yards and setbacks 3 ft
  // (a split along the same axis needs the sum of its parts, a split across it the largest part)
  const minOf = (n) => {
    if (n.k !== 'room') {
      const mins = n.kids.map(minOf);
      return (n.k === 'H') === horiz ? mins.reduce((a, b) => a + b, 0) : Math.max(...mins);
    }
    if (n.bath) return Math.max(7, horiz ? n.bath[1] + 2 : n.bath[0] + 1);
    if (n.t === 'passage' || n.t === 'lobby' || n.t === 'stairs') return 3.5;
    return OPEN.has(n.t) || n.t === 'void' ? 3 : 7;
  };
  const a = h.parts[h.k], b = h.parts[h.k + 1];
  const d = Math.max(minOf(node.kids[h.k]) - a, Math.min(b - minOf(node.kids[h.k + 1]), snap(horiz ? dz : dx)));
  node.sizes[h.k] += d;
  if (h.k + 1 < node.sizes.length) node.sizes[h.k + 1] -= d;           // the last part takes what is left by itself
  return p;
}

const NAMES = { bedKing: 'Double bed', bedQueen: 'Double bed', bedSingle: 'Single bed', bedside: 'Bedside table', wardrobe: 'Wardrobe', wardrobeSmall: 'Wardrobe', tvUnit: 'TV unit', sofa3: 'Sofa', sofa2: 'Sofa', armchair: 'Armchair', coffeeTable: 'Coffee table', sideTable: 'Side table', tableDining6: 'Dining table', tableDining4: 'Dining table', tableRound: 'Table', chair: 'Chair', sideboard: 'Sideboard', desk: 'Desk', deskChair: 'Desk chair', bookcase: 'Shelves', kcounter: 'Counter', sink: 'Sink', stove: 'Cooker', fridge: 'Fridge', toilet: 'Toilet', basin: 'Basin', shower: 'Shower', bathtub: 'Bathtub', plant: 'Plant', floorLamp: 'Floor lamp', coat: 'Coat rack', rug: 'Rug', mat: 'Prayer mat', pot: 'Plant' };

// ---------------------------------------------------------------- changing what a room is
const RETYPE = { bed: 'Bedroom', master: 'Master bedroom', study: 'Study', store: 'Store', dress: 'Dressing room', servant: 'Servant room', prayer: 'Prayer room',
  dining: 'Dining', lounge: 'Lounge', drawing: 'Drawing room', kitchen: 'Kitchen', other: 'Other room' };
const FIXED_TYPES = new Set(['stairs', 'passage', 'lobby', 'bath', 'gbath', ...OPEN, ...FIXED]);   // these stay as drawn: they hold the plan together

/** The i-th room of the plan (same order as the rects the layout is built from), or null. */
function leafAt(plan, i) {
  if (!plan.tree) return plan.bands.flatMap((b) => b.rooms)[i] || null;
  const out = [];
  const walk = (n) => { if (n.k === 'room') { if (n.t !== 'bath') out.push(n); } else n.kids.forEach(walk); };
  walk(plan.tree);
  return out[i] || null;
}

/** Take a room out of a slicing-tree plan: the room beside it grows over its space (a room before an open strip), and a cut left with
 *  one part disappears. Bedrooms and washrooms taken out are taken off the counts. Returns a changed copy, or null. */
function removeLeaf(plan, idx) {
  if (!plan.tree) return null;
  const p = clone(plan), leaf = leafAt(p, idx);
  if (!leaf) return null;
  let ok = false;
  const go = (node, w, d) => {
    if (node.k === 'room') return node;
    const total = node.k === 'H' ? d : w;
    const parts = [...node.sizes, total - node.sizes.reduce((a, b) => a + b, 0)];
    const at = node.kids.indexOf(leaf);
    if (at >= 0) {
      const cand = [at - 1, at + 1].filter((j) => j >= 0 && j < parts.length);
      cand.sort((a, b) => (node.kids[a].k === 'room' && OPEN.has(node.kids[a].t) ? 1 : 0) - (node.kids[b].k === 'room' && OPEN.has(node.kids[b].t) ? 1 : 0));
      if (!cand.length) return node;
      const j = cand[0];
      parts[j] += parts[at];
      parts.splice(at, 1); node.kids.splice(at, 1);
      node.sizes = parts.slice(0, -1).map((v) => Math.round(v * 100) / 100);
      ok = true;
      return node.kids.length === 1 ? node.kids[0] : node;
    }
    node.kids = node.kids.map((kid, k) => (node.k === 'H' ? go(kid, w, parts[k]) : go(kid, parts[k], d)));
    return node;
  };
  p.tree = go(p.tree, p.plot.w, p.plot.d);
  if (!ok) return null;
  if (leaf.t === 'bed' || leaf.t === 'master') p.beds = Math.max(0, p.beds - 1);
  if (leaf.bath && p.baths != null) p.baths = Math.max(0, p.baths - 1);
  return p;
}

/** Copy of a slicing-tree plan with its i-th room (same order as leafAt) replaced by fn(leaf, w, d); null when there is no such room. */
function mapLeaf(plan, idx, fn) {
  if (!plan.tree) return null;
  const p = clone(plan);
  let k = -1, done = false;
  const go = (node, w, d) => {
    if (node.k === 'room') {
      if (node.t === 'bath') return node;
      k += 1;
      if (k !== idx || done) return node;
      done = true;
      return fn(node, w, d);
    }
    const total = node.k === 'H' ? d : w;
    const parts = [...node.sizes, total - node.sizes.reduce((a, b) => a + b, 0)];
    node.kids = node.kids.map((kid, j) => (node.k === 'H' ? go(kid, w, parts[j]) : go(kid, parts[j], d)));
    return node;
  };
  p.tree = go(p.tree, p.plot.w, p.plot.d);
  return done ? p : null;
}

/** Cut a room in two across its longer side: one half stays what it was (with its washroom), the other becomes a room of its own. */
function splitLeaf(plan, idx) {
  let ok = false;
  const p = mapLeaf(plan, idx, (leaf, w, d) => {
    const deep = d >= w, len = deep ? d : w, a = snap(len / 2);
    if (a < 4 || len - a < 4) return leaf;
    ok = true;
    const extra = { k: 'room', t: 'other' }, keep = { ...leaf };
    if (deep) return { k: 'H', sizes: [a], kids: [extra, keep] };          // a washroom sits at the back of its room: the back half keeps it
    return { k: 'V', sizes: [a], kids: leaf.bath && leaf.bath[2] === 'R' ? [extra, keep] : [keep, extra] };
  });
  return ok ? p : null;
}

/** Make a room part of the room beside it (type `into`): no wall between them, so that room becomes L- or T-shaped. */
function joinLeaf(plan, idx, into) {
  const old = leafAt(plan, idx);
  const p = mapLeaf(plan, idx, () => ({ k: 'room', t: 'other', join: into }));
  if (!p || !old) return null;
  if (old.t === 'bed' || old.t === 'master') p.beds = Math.max(0, p.beds - 1);
  if (old.bath && p.baths != null) p.baths = Math.max(0, p.baths - 1);
  return p;
}

/** Two rooms change places (what each is and its washroom); the walls stay where they are. */
function swapLeaves(plan, i, j) {
  const a = leafAt(plan, i), b = leafAt(plan, j);
  if (!a || !b || i === j) return null;
  const pick = (n) => ({ t: n.t, bath: n.bath, join: n.join });
  const A = pick(a), B = pick(b);
  const put = (leaf, v) => { const n = { ...leaf, t: v.t }; delete n.bath; delete n.join; if (v.bath) n.bath = [...v.bath]; if (v.join) n.join = v.join; return n; };
  const p = mapLeaf(plan, i, (leaf) => put(leaf, B));
  return p && mapLeaf(p, j, (leaf) => put(leaf, A));
}

const stairRects = (lay) => (lay.rects || []).filter((r) => r.t === 'stairs');
/** A straight stair is at most 4 ft wide and 18 ft long, a turning stair (two flights side by side) at most 9 x 18: the wall stops there. */
const stairsTooBig = (lay) => stairRects(lay).some((r) => { const wid = Math.min(r.w, r.d), len = Math.max(r.w, r.d); return wid >= 5.4 ? wid > 9.01 || len > 18.01 : (wid > 4.01 && len >= 14) || len > 18.01; });
/** A proper turning stair (flights of 2.5 ft or more, 9 steps each) never drags down to a stair that is cut short: the wall stops there. */
const stairsTooSmall = (lay, was) => stairRects(was).some(turningStair) && !stairRects(lay).some(turningStair);

/** Wall positions of a plan (rows of rooms or a slicing tree), in feet. */
function handles(plan, L) {
  const doors = ((L && L.openings) || []).filter((o) => (o.kind === 'door' || o.kind === 'window') && o.key).map((o) => ({ ...o, kind: 'door', win: o.kind === 'window' }));
  const hide = (L && L.hidden) || [];                               // walls that no longer exist in the drawing (a merged entrance room)
  const gone = (h) => hide.some((w) => (h.kind === 'col' && w.o === 'v' && Math.abs(h.x - w.c) < 0.02 && h.z0 < w.hi + 0.01 && h.z1 > w.lo - 0.01)
    || (h.kind === 'row' && w.o === 'h' && Math.abs(h.z - w.c) < 0.02 && h.x0 < w.hi + 0.01 && h.x1 > w.lo - 0.01));
  return [...wallHandles(plan).filter((h) => !gone(h)), ...doors];
}

function wallHandles(plan, all = false) {          // all: also the edges of setback strips (for the automatic polish)
  if (plan.tree) return treeHandles(plan, all);
  const out = [];
  let z = 0;
  plan.bands.forEach((b, bi) => {
    if (bi > 0) out.push({ kind: 'row', band: bi, z, x0: 0, x1: plan.plot.w });
    let x = 0;
    b.rooms.forEach((r, ri) => {
      const next = b.rooms[ri + 1];
      if (next && (all || (!FIXED.has(r.t) && !FIXED.has(next.t))) && !(OPEN.has(r.t) && OPEN.has(next.t))) {
        out.push({ kind: 'col', band: bi, i: ri, x: x + r.w, z0: z, z1: z + b.d });
      }
      if (r.bath) {
        const [bw, bd, side] = r.bath;
        const bx = side === 'L' ? x : x + r.w - bw;
        out.push({ kind: 'bw', band: bi, i: ri, x: side === 'L' ? x + bw : x + r.w - bw, z0: z + b.d - bd, z1: z + b.d });
        out.push({ kind: 'bd', band: bi, i: ri, z: z + b.d - bd, x0: bx, x1: bx + bw });
      }
      x += r.w;
    });
    z += b.d;
  });
  return out;
}

/** Apply a drag of (dx, dz) feet to handle h on a copy of plan; sizes are kept within sensible limits. */
function apply(base, h, dx, dz) {
  const p = clone(base);
  if (h.kind === 'furn') {                                       // a piece of furniture: moved by whole half feet, kept as an offset from where it was put
    const fp = (p.furnPos ||= {}), o = { ...(fp[h.key] || {}) };
    o.dx = Math.round(((h.base.dx || 0) + snap(dx)) * 100) / 100;
    o.dz = Math.round(((h.base.dz || 0) + snap(dz)) * 100) / 100;
    fp[h.key] = o;
    return p;
  }
  if (h.kind === 'door') {                                       // slide along its wall; saved as a fraction of the wall
    const [lo, hi] = h.span, half = h.w / 2 + 0.3;
    const at = Math.max(lo + half, Math.min(hi - half, snap(h.at + (h.o === 'h' ? dx : dz))));
    (p.doorPos ||= {})[h.key] = hi > lo ? (at - lo) / (hi - lo) : 0.5;
    return p;
  }
  if (h.tree) return applyTree(p, h, dx, dz);
  const minW = (r) => Math.max(3, r.bath ? r.bath[0] + 1 : 3);
  const minD = (b) => Math.max(b.rooms.some((r) => !OPEN.has(r.t)) ? 4 : 1, ...b.rooms.map((r) => (r.bath ? r.bath[1] + 2 : 0)));
  if (h.kind === 'col') {
    const rs = p.bands[h.band].rooms, a = rs[h.i], b = rs[h.i + 1];
    const d = Math.max(minW(a) - a.w, Math.min(b.w - minW(b), snap(dx)));
    a.w += d; b.w -= d;
  } else if (h.kind === 'row') {
    const a = p.bands[h.band - 1], b = p.bands[h.band];
    const d = Math.max(minD(a) - a.d, Math.min(b.d - minD(b), snap(dz)));
    a.d += d; b.d -= d;
  } else {
    const band = p.bands[h.band], r = band.rooms[h.i];
    if (h.kind === 'bw') r.bath[0] = Math.max(3, Math.min(r.w - 1, r.bath[0] + snap(r.bath[2] === 'L' ? dx : -dx)));
    else r.bath[1] = Math.max(3, Math.min(band.d - 2, r.bath[1] - snap(dz)));
  }
  return p;
}

/**
 * Mount an editor for one layout.
 *   rebuild(plan) -> layout object (rule check, doors, windows) for an edited plan
 *   onChange(layout, live) after every change; live = true while a wall is still being dragged
 *   state = { original, history } kept by the caller per layout, so switching layouts keeps undo and reset
 *   accept(plan) -> false refuses an edit (the wall stops where it is)
 */
export function mountEditor(host, layout, { rebuild, onChange, undoBtn, resetBtn, furnBtn, state, accept = () => true }) {
  const st = state || {};
  st.original ||= clone(layout.plan);
  st.history ||= [];
  const { original, history } = st;
  let L = layout, drag = null;
  const OPTS = { maxW: 600, maxH: 710, landscape: !matchMedia('(max-width: 700px)').matches };
  const prefix = layout.upper ? 'u' : '';
  const list = document.getElementById(prefix+'roomList');
  const info = document.getElementById(prefix+'roomInfo');
  const edit = document.getElementById(prefix+'roomEdit');
  const rectOf = r => r && L.rects.find(q => q.i === r.rectIndex);
  function identify() {
    const r = L.rooms.find(room => room.id === list.value);
    for (const node of host.querySelectorAll('[data-room]')) node.classList.toggle('located', node.dataset.room === r?.id);
    const hit = rectOf(r);
    edit.disabled = !hit || FIXED_TYPES.has(hit.t);
    if (!r) { info.textContent = 'Select a room to locate it or drag a wall to resize.'; return; }
    const location = (r.z+r.d/2-L.B.z)/L.B.d;
    const position = location < 0.34 ? 'Front, near the road' : location > 0.66 ? 'Back of the house' : 'Middle of the house';
    info.textContent = position + ' · ' + fmtLen(r.w) + ' × ' + fmtLen(r.d) + (edit.disabled ? ' · Fixed room type' : '');
  }
  function roomChoices() {
    const selected = list.value;
    list.replaceChildren(new Option('Highlight a room',''));
    for (const r of L.rooms) {
      const owner = L.rooms.find(q => q.id === r.parent);
      list.add(new Option(r.name + (owner ? ' · '+owner.name : r.annex ? ' · extension' : ''), r.id));
    }
    if (L.rooms.some(r => r.id === selected)) list.value = selected;
    identify();
  }                        // read the other way round when the plan lies on its side
  const off = new AbortController();                            // removes the listeners when another layout is edited
  const sig = { signal: off.signal };
  document.getElementById(prefix+'rotatePlan')?.addEventListener('click',()=>{
    OPTS.landscape=host.querySelector('svg').dataset.turn ? false : 'rotate';
    render();
  },sig);

  // washroom edges are drawn first so a wall's grip is never hidden under a washroom edge's touch area
  const overlay = (f) => handles(L.plan, L).map((h, k) => {
    if (h.kind === 'door') {
      const [cx, cy] = h.o === 'h' ? [f.X(h.at), f.Y(h.c)] : [f.X(h.c), f.Y(h.at)];
      return [false, `<g class="h door${h.win ? ' win' : ''} ${h.o === 'h' ? 'dh' : 'dv'}" data-k="${k}"><circle class="hit" cx="${cx}" cy="${cy}" r="6"/><circle class="grip" cx="${cx}" cy="${cy}" r="3"/></g>`];
    }
    const horiz = h.kind === 'row' || h.kind === 'bd';
    const [x1, y1, x2, y2] = horiz ? [f.X(h.x0), f.Y(h.z), f.X(h.x1), f.Y(h.z)] : [f.X(h.x), f.Y(h.z0), f.X(h.x), f.Y(h.z1)];
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
    const bath = h.kind === 'bw' || h.kind === 'bd';
    return [bath, `<g class="h ${horiz ? 'hz' : 'vt'}${bath ? ' bath' : ''}" data-k="${k}">`
      + `<line class="hit" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`
      + `<line class="show" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`
      + `<circle class="grip" cx="${mx}" cy="${my}" r="${bath ? 3.2 : 4.2}"/></g>`];
  }).sort((a, b) => b[0] - a[0]).map((x) => x[1]).join('');

  function render() {
    pick = null;
    host.innerHTML = planSVG(L, { ...OPTS, overlay, furniture: st.showFurniture !== false });
    if (list && !drag) roomChoices();
    undoBtn.disabled = !history.length;
    resetBtn.disabled = JSON.stringify(L.plan) === JSON.stringify(original);
  }

  function set(plan, push) {
    const next=rebuild(plan);
    if (push && (next.review.cramped || next.review.invalidBath || next.review.missed.length || next.review.through.length)) {
      info.textContent='That change would disrupt access, shrink a bedroom too far or misplace a bathroom.';
      return;
    }
    if (push) history.push(L.plan);
    L = next;
    render();
    onChange(L, false);
  }

  // pointer position in SVG units (the SVG is scaled to its box on screen)
  const svgPoint = (e) => {
    const svg = host.querySelector('svg');
    const box = svg.getBoundingClientRect();
    const vb = svg.viewBox.baseVal;
    const ox = ((e.clientX - box.left) / box.width) * vb.width, oy = ((e.clientY - box.top) / box.height) * vb.height;
    return svg.dataset.turn ? { px: oy, py: vb.width - ox } : { px: ox, py: oy };          // a plan on its side: back to the upright drawing's coordinates
  };

  // the edit is computed once per animation frame from the latest pointer position, and once more on release
  function update() {
    if (!drag || !drag.last) return;
    const dx = (drag.last.px - drag.start.px) / drag.s, dz = -(drag.last.py - drag.start.py) / drag.s;   // screen y grows toward the road
    const next = apply(drag.base, drag.h, dx, dz);
    if (!accept(next)) return;                                   // e.g. a wall that would move the stairs of a first floor stays put
    if (JSON.stringify(next) !== JSON.stringify(L.plan)) {
      const nl = rebuild(next);
      if (nl.review.cramped || nl.review.invalidBath || nl.review.missed.length || nl.review.through.length) return;
      if (stairsTooBig(nl) && !stairsTooBig(L)) return;           // the stairs do not grow past their proper size
      if (stairsTooSmall(nl, L)) return;                           // ... nor shrink into a stair that is cut short: the wall stops there
      L = nl; drag.moved = true; render(); onChange(L, true);
    }
  }
  function end(commit) {
    if (!drag) return;
    if (drag.raf) cancelAnimationFrame(drag.raf);
    if (commit) update();                                        // a quick flick may not have reached a frame yet
    else if (drag.moved) { L = rebuild(drag.base); drag.moved = false; render(); }   // cancelled: put it back
    if (commit && drag.h.kind === 'furn' && !drag.moved) {       // a click, not a drag
      const { key } = drag.h, c = drag.client;
      host.classList.remove('dragging'); drag = null;
      openFurn(key, c.x, c.y);
      return;
    }
    if (drag.moved) history.push(drag.base);
    host.classList.remove('dragging');
    drag = null;
    render();
    onChange(L, false);
  }

  // click a room (without dragging) to change what it is
  let pick = null, swapFrom = null;                              // swapFrom: "Move" was chosen on this room, the next room clicked changes places with it
  const closePick = () => { pick?.remove(); pick = null; };
  function openPick(e, chosen) {
    const svg = host.querySelector('svg');
    if (!svg) return;
    const { px, py } = svgPoint(e), f = planFrame(L, OPTS);
    const x = (px - f.m) / f.s, z = L.plot.d - (py - f.m) / f.s;
    const hit = chosen || (L.rects || []).filter((r) => r.t !== 'bath' && x >= r.x && x <= r.x + r.w && z >= r.y && z <= r.y + r.d)
      .sort((a, b) => a.w * a.d - b.w * b.d)[0];
    closePick();
    const box = host.getBoundingClientRect();
    const place = (el) => { el.style.left = Math.min(box.width - 220, Math.max(0, e.clientX - box.left - 20)) + 'px'; el.style.top = Math.max(0, e.clientY - box.top + 10) + 'px'; };
    if (swapFrom != null) {                                        // second click of "Move": the room it changes places with
      const from = swapFrom;
      swapFrom = null; host.classList.remove('swapping');
      if (!hit || hit.i === from) return;
      const next = !FIXED_TYPES.has(hit.t) && swapLeaves(L.plan, from, hit.i);
      if (next && accept(next)) { set(next, true); return; }
      pick = document.createElement('div'); pick.className = 'retype'; place(pick);
      pick.innerHTML = '<span class="msg" role="status">Those two rooms cannot change places: the stairs, entrance and washrooms stay put, and a room must keep its washroom fitting.</span>';
      host.append(pick);
      return;
    }
    if (!hit || FIXED_TYPES.has(hit.t)) return;
    if (list) {
      list.value = L.rooms.find(r => r.rectIndex === hit.i)?.id || '';
      identify();
    }
    const leaf = leafAt(L.plan, hit.i);
    if (!leaf || leaf.t !== hit.t) return;
    // rooms beside this one (a wall of 3 ft or more in common) it can be joined to
    const common = (a, b) => {
      const e = 0.02;
      if (Math.abs(a.x + a.w - b.x) < e || Math.abs(b.x + b.w - a.x) < e) return Math.min(a.y + a.d, b.y + b.d) - Math.max(a.y, b.y);
      if (Math.abs(a.y + a.d - b.y) < e || Math.abs(b.y + b.d - a.y) < e) return Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      return 0;
    };
    const nbrs = [...new Set((L.rects || []).filter((r) => r !== hit && r.t !== 'bath' && !r.join && !OPEN.has(r.t) && !['stairs', 'void'].includes(r.t) && common(hit, r) >= 3).map((r) => r.t))];
    const label = (t) => RETYPE[t] || ({ lobby: 'Entrance', passage: 'Corridor' })[t] || t;
    pick = document.createElement('div');
    pick.className = 'retype';
    place(pick);
    pick.innerHTML = hit.join
      ? `<b>Part of the ${label(hit.join).toLowerCase()}</b><div class="row"><button type="button" class="unjoin">Separate it</button></div><span class="msg" role="status"></span>`
      : `<label>This room is a<select class="type">${Object.entries(RETYPE).map(([k, v]) => `<option value="${k}"${k === hit.t ? ' selected' : ''}>${v}</option>`).join('')}</select></label>`
        + (nbrs.length ? `<label>Join it to<select class="join"><option value="">a room beside it...</option>${nbrs.map((t) => `<option value="${t}">${label(t)}</option>`).join('')}</select></label>` : '')
        + `<div class="row"><button type="button" class="split">Split in two</button><button type="button" class="move">Move</button></div>`
        + `<button type="button" class="rm">Remove this room</button><span class="msg" role="status"></span>`;
    host.append(pick);
    const msg = pick.querySelector('.msg');
    if (!hit.join) {
      const swap = document.createElement('select');
      swap.setAttribute('aria-label','Swap with another room');
      swap.add(new Option('Swap positions with…',''));
      for (const r of L.rooms) {
        const q = rectOf(r);
        if (q && !r.annex && q.i !== hit.i && !FIXED_TYPES.has(q.t)) swap.add(new Option(r.name,q.i));
      }
      swap.onchange = () => {
        if (swap.value === '') return;
        tryIt(swapLeaves(L.plan,hit.i,+swap.value),'These rooms cannot exchange positions with their current dimensions.');
      };
      msg.before(swap);
    }
    const done = document.createElement('button');
    done.type = 'button';
    done.textContent = 'Close';
    done.onclick = closePick;
    pick.append(done);
    const tryIt = (next, why) => {
      if (!next) { msg.textContent = why; return; }
      if (!accept(next)) { msg.textContent = 'That would break a rule this floor must keep (a kitchen, a drawing room, the number of bedrooms).'; return; }
      closePick(); set(next, true);
    };
    if (hit.join) {
      pick.querySelector('.unjoin').onclick = () => tryIt(mapLeaf(L.plan, hit.i, (lf) => { const n = { ...lf }; delete n.join; return n; }), 'This part cannot be separated.');
      return;
    }
    pick.querySelector('.split').onclick = () => tryIt(splitLeaf(L.plan, hit.i), 'This room is too small to split (each half needs 4 ft).');
    pick.querySelector('.move').onclick = () => { swapFrom = hit.i; host.classList.add('swapping'); closePick(); };
    const js = pick.querySelector('.join');
    if (js) js.onchange = () => js.value && tryIt(joinLeaf(L.plan, hit.i, js.value), 'This room cannot be joined.');
    const sel = pick.querySelector('select.type');
    sel.focus();
    pick.querySelector('.rm').onclick = () => {
      if (hit.t === 'kitchen' || hit.t === 'drawing') { msg.textContent = `A house needs a ${hit.t === 'kitchen' ? 'kitchen' : 'drawing room'}; change what it is instead.`; return; }
      const next = removeLeaf(L.plan, hit.i);
      if (!next) { msg.textContent = 'This room cannot be taken out of the plan.'; return; }
      if (!accept(next)) { msg.textContent = 'That would break a rule this floor must keep.'; return; }
      closePick();
      set(next, true);
    };
    sel.onchange = () => {
      const next = clone(L.plan);
      leafAt(next, hit.i).t = sel.value;
      if (!accept(next)) { msg.textContent = 'That would break a rule this floor must keep (such as the number of bedrooms).'; sel.value = hit.t; return; }
      closePick();
      set(next, true);
    };
  }
  // click a piece of furniture to turn it, take it out or put it back where it was
  function openFurn(key, cx, cy) {
    closePick();
    const it = (L.furniture || []).find((i) => i.key === key);
    if (!it) return;
    pick = document.createElement('div');
    pick.className = 'retype furnpick';
    const box = host.getBoundingClientRect();
    pick.style.left = Math.min(box.width - 190, Math.max(0, cx - box.left - 20)) + 'px';
    pick.style.top = Math.max(0, cy - box.top + 10) + 'px';
    const moved = !!(L.plan.furnPos && L.plan.furnPos[key]);
    pick.innerHTML = `<b>${NAMES[it.k] || 'Piece'}</b><div class="row"><button type="button" data-a="turn">Turn</button><button type="button" data-a="hide">Remove</button>${moved ? '<button type="button" data-a="reset">Put back</button>' : ''}</div>${it.clash || it.blocked ? '<span class="msg">That spot is taken (another piece or a doorway), so it stays here. Drag it somewhere free.</span>' : '<span class="msg muted">Drag it to move it.</span>'}`;
    host.append(pick);
    pick.querySelectorAll('button').forEach((b) => b.onclick = () => {
      const next = clone(L.plan), fp = (next.furnPos ||= {}), o = { ...(fp[key] || {}) };
      if (b.dataset.a === 'turn') { o.rot = ((o.rot || 0) + 1) % 4; fp[key] = o; }
      else if (b.dataset.a === 'hide') { o.hide = true; fp[key] = o; }
      else delete fp[key];
      if (!Object.keys(fp).length) delete next.furnPos;
      closePick();
      set(next, true);
    });
  }
  host.style.position = 'relative';
  let down = null;
  host.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.retype')) return;
    if (e.target.closest('g.fp') && !e.target.closest('g.h')) {               // grab a piece of furniture
      const key = e.target.closest('g.fp').dataset.key;
      if (!key || e.button > 0) return;
      e.preventDefault(); closePick();
      const base = (L.plan.furnPos && L.plan.furnPos[key]) || {};
      drag = { h: { kind: 'furn', key, base }, start: svgPoint(e), last: null, base: L.plan, s: planFrame(L, OPTS).s, moved: false, raf: 0, client: { x: e.clientX, y: e.clientY } };
      host.classList.add('dragging');
      return;
    }
    if (!e.target.closest('g.h') && e.button <= 0) down = { x: e.clientX, y: e.clientY }; else closePick();
  }, sig);
  host.addEventListener('pointerup', (e) => {
    if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 5 && !e.target.closest('.retype')) openPick(e);
    down = null;
  }, sig);
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closePick(); swapFrom = null; host.classList.remove('swapping'); } }, sig);

  host.addEventListener('pointerdown', (e) => {
    const g = e.target.closest('g.h');
    if (!g || e.button > 0) return;
    e.preventDefault();
    const h = handles(L.plan, L)[+g.dataset.k];
    drag = { h, start: svgPoint(e), last: null, base: L.plan, s: planFrame(L, OPTS).s, moved: false, raf: 0 };
    host.classList.add('dragging');
  }, sig);
  window.addEventListener('pointermove', (e) => {
    if (!drag) return;
    drag.last = svgPoint(e);
    if (!drag.raf) drag.raf = requestAnimationFrame(() => { if (drag) { drag.raf = 0; update(); } });
  }, sig);
  window.addEventListener('pointerup', () => end(true), sig);
  window.addEventListener('pointercancel', () => end(false), sig);   // system gesture, second finger: undo the drag

  if (list) {
    list.addEventListener('change', () => { closePick(); identify(); }, sig);
    edit.addEventListener('click', () => {
      const hit = rectOf(L.rooms.find(r => r.id === list.value));
      if (!hit) return;
      swapFrom = null;
      host.classList.remove('swapping');
      const box = host.getBoundingClientRect();
      openPick({clientX:box.left+24,clientY:box.top},hit);
      pick?.querySelector('select')?.focus();
    }, sig);
  }
  if (furnBtn) {
    const label = () => (furnBtn.textContent = st.showFurniture === false ? 'Show furniture' : 'Hide furniture');
    label();
    furnBtn.onclick = () => { st.showFurniture = st.showFurniture === false; label(); render(); };
  }
  undoBtn.onclick = () => { if (history.length) set(history.pop(), false); };
  resetBtn.onclick = () => set(clone(original), true);
  render();
  return { get layout() { return L; }, destroy: () => { if (drag) end(true); off.abort(); } };
}

// the same wall moves, for the automatic polish (polish.js)
export { wallHandles, apply as applyEdit, splitLeaf, joinLeaf, swapLeaves, leafAt, stairsTooSmall, stairsTooBig };
