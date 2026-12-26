// Turns a model-drafted plan (rows of rooms or a slicing tree) into the layout object the planner (2D plan, rule check,
// 3D walkthrough) uses.
import { reviewPlan } from './planning.js';
import { score, check as rowCheck, OPEN, MARLA_SQFT, toRects, outsideDoors } from './bands.js';
import { wrap, serialize, toRects as treeRects, check as treeCheck } from './tree.js';
import { finalize, ruleFor, supportsBay, turningStair, hasOpenStair } from './layout.js';
import { furnish, applyOverrides } from './furniture.js';
import { tidyRects } from './tidy.js';
import { familyCourt, frontStairPlan, proportionBaths, balconyRoom, reshapeFor, applyReshape, dropTerrace, dropGuestBath, dropLoungeBath, addPorchRoom, standardStairs, sizePorch, dropRoom, lawnToPorch, scaleTerrace, upperDrawing, refitBox, growUpperStairs, varyBaths } from './plantweak.js';
import { draftPlans, sampleDrafts, knowsStyles, knowsStoreys } from './model.js';

const KNOWN = new Set(['drawing', 'lobby', 'lounge', 'dining', 'kitchen', 'bed', 'master', 'stairs', 'passage', 'store', 'dress', 'servant', 'study', 'prayer', 'other']);
const NAMES = { drawing: 'Drawing Room', lobby: 'Entrance', dining: 'Dining', kitchen: 'Kitchen', stairs: 'Stairs', passage: 'Corridor',
  store: 'Store', dress: 'Dressing', servant: 'Servant Room', study: 'Study', prayer: 'Prayer Room', other: 'Room' };
// layout families the model was trained on (STYLE tag) and how the planner names them
export const FAMILY = { rows: 'Classic rows', compact: 'Compact', corridor: 'Side corridor', wing: 'Bedroom wing' };
const TITLE = {
  setbacks: 'Setbacks applied', coverage: 'Plot coverage', 'min room sizes': 'Minimum room sizes', 'attached baths': 'Attached baths',
  'entrance on road side': 'Entrance on the road side', 'every room reachable': 'Every room reachable', 'guest privacy': 'Guest privacy',
  'bedroom not opening into kitchen': 'Bedrooms vs kitchen', 'kitchen ventilation': 'Kitchen ventilation', 'natural light': 'Natural light',
  'bigger bedrooms': 'Bigger bedrooms', 'bigger lounge': 'Bigger hall', 'bigger kitchen': 'Bigger kitchen',
  'stairs above stairs': 'Stairs above the stairs below', 'every room reachable from the stairs': 'Every room reachable from the stairs',
  'stairs on the ground floor': 'Stairs to the first floor', 'ground-floor rooms': 'Rooms that belong downstairs',
};
const OK_TEXT = {
  setbacks: 'Front, rear and side setbacks are kept for this plot size (indicative; verify with your development authority).',
  coverage: 'Built area is within the usual coverage limit.',
  'min room sizes': 'All rooms meet the minimum size guidelines.',
  'attached baths': 'Every bedroom has an attached bath.',
  'entrance on road side': 'The entrance faces the road.',
  'every room reachable': 'Every room can be reached from the main entrance.',
  'guest privacy': 'Guests reach the drawing room without passing through a bedroom.',
  'bedroom not opening into kitchen': 'No bedroom opens directly into the kitchen.',
  'kitchen ventilation': 'The kitchen has an outside wall or light well for a window.',
  'natural light': 'Bedrooms and the drawing room have an outside window.',
  'bigger bedrooms': 'Bedrooms take a larger share of the house, as you asked.',
  'bigger lounge': 'The hall (lounge) takes a larger share of the house, as you asked.',
  'bigger kitchen': 'The kitchen takes a larger share of the house, as you asked.',
  'stairs above stairs': 'The stairs come up exactly where the stairs below end.',
  'every room reachable from the stairs': 'Every room upstairs can be reached from the stairs.',
  'stairs on the ground floor': 'The ground floor has stairs for the first floor.',
};

function sharedEdge(a, b) {
  if (Math.abs(a.x + a.w - b.x) < 0.02 || Math.abs(b.x + b.w - a.x) < 0.02)
    return Math.min(a.y + a.d, b.y + b.d) - Math.max(a.y, b.y);
  if (Math.abs(a.y + a.d - b.y) < 0.02 || Math.abs(b.y + b.d - a.y) < 0.02)
    return Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  return 0;
}

function connectedRooms({ rects }, kitchen, living) {
  const adjacent = (type, targets, min) => rects.some(a => a.t === type &&
    rects.some(b => targets.includes(b.t) && sharedEdge(a, b) >= min));
  const combined = !rects.some(r => r.t === 'dining') && rects.some(r => r.t === 'lounge' && r.w * r.d >= 200);
  return (!kitchen || adjacent('kitchen', ['lounge', 'dining'], 4))
    && (!living || combined || adjacent('dining', ['lounge'], 5));
}

// [FLOW 11] Final plan -> the object used by the 2D drawing, rule check list, editor and 3D walkthrough.
export function planToLayout(item, index, preview = false) {
  const { plan } = item;
  const { w: W, d: D } = plan.plot;
  const rects0 = item.rects || (plan.tree ? treeRects(plan) : toRects(plan));
  const T = plan.tidy ? tidyRects(rects0, plan) : null;            // small plots: no entrance room; the model's own plan stays as it is
  const rects = T ? T.rects : rects0;
  const mains = rects.filter((r) => !OPEN.has(r.t) && r.t !== 'bath');
  const x0 = Math.min(...mains.map((r) => r.x)), x1 = Math.max(...mains.map((r) => r.x + r.w));
  const y0 = Math.min(...mains.map((r) => r.y)), y1 = Math.max(...mains.map((r) => r.y + r.d));
  const B = { x: x0, z: y0, w: x1 - x0, d: y1 - y0 };
  const hasDining = mains.some((r) => r.t === 'dining');

  const rooms = [];
  const byRect = new Map();
  const nBeds = mains.filter((r) => r.t === 'bed' || r.t === 'master').length;
  let bedNo = mains.some((r) => r.t === 'master') ? 1 : 0;
  const seenType = {};
  for (const r of mains) {
    if (r.join) continue;                                          // part of a neighbouring room: added after its host below
    if (!KNOWN.has(r.t)) continue;
    let type = r.t, name, id;
    seenType[r.t] = (seenType[r.t] || 0) + 1;
    if (r.t === 'master') { type = 'bed'; name = 'Master Bedroom'; id = 'bed1'; }
    else if (r.t === 'bed') { bedNo += 1; name = nBeds === 1 ? 'Bedroom' : `Bedroom ${bedNo}`; id = `bed${bedNo}`; }
    else {
      name = r.t === 'lounge' ? (plan.floor ? 'Family Lounge' : hasDining ? 'TV Lounge' : 'Lounge & Dining') : NAMES[r.t];
      id = seenType[r.t] === 1 ? r.t : `${r.t}${seenType[r.t]}`;                // unique ids: doors and links refer to them
    }
    const room = { id, type, name, rectIndex: r.i, x: r.x, z: r.y, w: r.w, d: r.d };
    if (type === 'bed') room.band = Math.abs(r.y - y0) < 0.01 ? 'front' : 'back';
    rooms.push(room);
    byRect.set(r.i, room);
  }
  // an L-shaped room (joined in the editor): the extra part is the same room as its neighbour, with no wall between
  for (const r of mains.filter((m) => m.join)) {
    const host = mains.filter((m) => !m.join && m.t === r.join && byRect.get(m.i)).map((m) => [m, sharedEdge(r, m)]).filter(([, v]) => v >= 3).sort((a, b) => b[1] - a[1])[0];
    if (!host) continue;
    const H = byRect.get(host[0].i);
    const room = { id: `${H.id}_x${r.i}`, type: H.type, name: H.name, rectIndex: r.i, annex: H.id, x: r.x, z: r.y, w: r.w, d: r.d };
    rooms.push(room);
    byRect.set(r.i, room);
  }
  if (T) for (const [from, to] of T.alias) byRect.set(from, byRect.get(to));      // a merged room answers to the room that took its place
  for (const b of rects.filter((r) => r.t === 'bath')) {
    const parent = byRect.get(b.parent);
    if (!parent) continue;
    const guest = parent.type === 'drawing';
    const common = parent.type === 'lounge';
    const bath = { id: `bath_${parent.id}`, type: guest ? 'gbath' : 'bath', name: guest ? 'Guest Bath' : common ? 'Common Bath' : 'Bath', parent: parent.id, x: b.x, z: b.y, w: b.w, d: b.d };
    rooms.push(bath);
    parent.att = bath;
  }

  // open spaces inside the house outline: the car porch beside the drawing room (small plots) and light wells
  const inside = (r) => r.x >= B.x - 0.01 && r.x + r.w <= B.x + B.w + 0.01 && r.y >= B.z - 0.01 && r.y + r.d <= B.z + B.d + 0.01;
  const open = rects.filter((r) => r.t === 'porch' || r.t === 'terrace' || (r.t === 'courtyard' && inside(r)))
    .map((r) => ({ type: r.t, name: r.t === 'porch' ? 'Car Porch' : r.t === 'terrace' ? 'Terrace' : 'Light Well', x: r.x, z: r.y, w: r.w, d: r.d }));

  if (plan.balcony && plan.floor) {                                // a balcony in front of the first floor: only this part of the plan changes
    const br = balconyRoom(rects);
    if (br) open.push({ type: 'balcony', name: 'Balcony', x: br.x + 1, z: br.y - 4, w: Math.max(4, br.w - 2), d: 4 });
  }
  // doors to outside: the same rule the checker uses
  const rmains = rects0.filter((r) => !OPEN.has(r.t) && r.t !== 'bath');
  const od = outsideDoors(rects0, rmains, y0, !!plan.sepStairs);
  if (T && od.main) {                                                // the entrance moved with a swapped room: its front door goes where the entrance now is
    const g = T.gone.find((x) => x.i === od.main.i);
    if (g && od.wall && od.wall[0] === 'h') od.wall = ['h', od.wall[1], g.rect.x, g.rect.x + g.rect.w];
  }
  const mergedInto = od.main && byRect.get(od.main.i);
  if (mergedInto) od.guests = od.guests.filter(([r]) => byRect.get(r.i) !== mergedInto);   // one front door per room
  const doorsOut = {
    main: od.main && od.wall && byRect.get(od.main.i) ? { room: byRect.get(od.main.i).id, wall: od.wall } : null,
    guests: od.guests.filter(([r]) => byRect.get(r.i)).map(([r, wall]) => ({ room: byRect.get(r.i).id, wall })),
  };

  const letter = String.fromCharCode(65 + index);
  const upper = !!plan.floor;                                   // a first floor: no road entrance, the stairs are its way in
  const L = {
    id: `${upper ? 'U' : 'M'}${letter}`, label: upper ? `First floor ${letter}` : `Layout ${letter}`, tag: upper ? 'First floor' : 'Naqsha model', source: 'model', text: item.text,
    plot: { w: W, d: D }, rule: plan.rule ? { ...ruleFor(W, D), ...plan.rule } : ruleFor(W, D), hidden: T ? T.walls : [], B, rooms, open, doorsOut, beds: plan.beds, narrow: B.w < 26, plan, rects, upper,
  };
  if(plan.unit) rectangularSuites(L);
  finalize(L);                                                  // doors, windows and links for the 2D plan and the 3D walkthrough
  // the planner's own checker does not know light wells; show the checker the model was trained against instead
  L.checks = item.checks.map((c) => ({ level: c.level === 'ok' ? 'ok' : 'warn', title: TITLE[c.name] || c.name, detail: c.level === 'ok' ? OK_TEXT[c.name] || '' : `Not met${c.detail ? `: ${c.detail}` : ''}.` }));
  if(plan.linked) {
    const stair=rooms.find(r=>r.type==='stairs');
    const op=L.openings.find(o=>o.room==='stairs' && o.kind==='door');
    if(stair && op?.o==='h'){
      op.at=stair.x+(upper?stair.w-1.8:1.7);
      op.w=2.9;
    }
    const glass=L.openings.find(o=>o.terrace && rooms.some(r=>r.id===o.room && r.type==='bed'));
    if(glass && glass.o==='h'){
      const r=rooms.find(r=>r.id===glass.room);
      const at=r.x+2;
      if(glass.at-glass.w/2>at+1.3) L.openings.push({o:'h',c:glass.c,at,w:2.4,kind:'window',room:r.id,sill:3,top:7});
    }
  }
  if(plan.unit){
    // Preserve routing anchors, but omit the door leaf and lintel at open landings.
    const s=rooms.find(r=>r.type==='stairs');
    L.openings=L.openings.filter(o=>!(o.room==='stairs' && o.kind==='window' && plan.linked && o.o==='v'));
    for(const op of L.openings){
      if(op.room==='stairs' && (['lobby','lounge','dining'].includes(op.to) || op.landing)){
        op.join=true;
        if(op.to==='lobby') op.openSpan=[s.z,s.z+s.d];
        else if(op.o==='h' && !plan.linked)op.openSpan=[s.x,s.x+s.w];
      }
    }
  }
  L.review = reviewPlan(L);
  if (preview) return L;
  L.checks.push(...L.review.checks);
  L.score = L.checks.filter((c) => c.level === 'ok').length;
  L.covered = mains.reduce((s, r) => s + r.w * r.d, 0);
  L.furniture = applyOverrides(furnish(L), L, plan.furnPos);    // furniture for the plan and the walkthrough, with the user's own moves
  return L;
}

/** Layouts for a plot and bedroom count, drafted by the trained model. Empty list if the model gives nothing valid. */
/** Layout families worth drafting for this plot (same limits as tools/gen_tree.py). */
export function familiesFor(plot, beds) {
  const marla = (plot.w * plot.d) / MARLA_SQFT;
  if (marla <= 6) return ['compact'];
  const side = marla <= 14 ? 3 : 5, Bw = plot.w - 2 * side;
  const fams = ['rows'];
  // Side corridors remain available by explicit request.
  if (Bw >= 29 && beds >= 2 && beds <= 5) fams.push('wing');
  return fams;
}

// [FLOW 7] Planner: turns the preferences into a model request, picks the layout families that fit this plot,
// and sets the filters and room fixes applied to every draft.
export async function modelLayouts(plot, prefs, onStatus, opts = {}) {
  const { priority='balanced', porch = 'any', cars = 0, family = 'any', setbacks = null, entrance = 'auto', stairs = 'auto', omit = [], lawn = 'yes', upDrawing, guestBath = 'yes', openKitchen = false, openLiving = false, ...request } = prefs;
  request.baths=Math.min(request.baths??request.beds+1,request.beds+(guestBath==='no'||omit.includes('drawing')?0:1));
  const marla = (plot.w * plot.d) / MARLA_SQFT;
  // the visitor's own front / back / side open space (only the ones they filled in), judged by the rule checker instead of the standard
  if (setbacks && Object.keys(setbacks).length) request.rule = Object.fromEntries(Object.entries(setbacks).filter(([, v]) => Number.isFinite(v)));
  // small plots: no entrance room (the front door opens into the drawing room); single-storey houses may drop the roof stairs
  const tidy = {};
  if (entrance === 'never' || (entrance === 'auto' && marla < 10)) tidy.entrance = true;
  if (stairs === 'none' || (stairs === 'auto' && marla <= 7.01 && request.storeys !== 2)) tidy.stairs = false;
  if (Object.keys(tidy).length) request.tidy = tidy;
  const wantPorch = porch === 'any' ? null : porch === 'yes';
  // a model trained on layout families drafts each family that fits, so the three layouts differ in arrangement
  // more open space than the standard on a side: the model draws a smaller plot and the drawing is wrapped in the extra strips
  // A side the visitor did not name keeps the standard of the real plot (not of the smaller or bigger plot the model draws), so a bigger front
  // (15 ft for a two-car porch on 30 x 50) is not paid for with the sides and the back.
  const own = request.rule && !request.floor ? { side: ruleFor(plot.w, plot.d).side, front: ruleFor(plot.w, plot.d).front, rear: ruleFor(plot.w, plot.d).rear, ...request.rule } : null;
  const rsh = own ? reshapeFor(plot.w, plot.d, own) : null;      // the visitor's own open space on any mix of sides
  const inner = rsh ? { w: rsh.w, d: rsh.d } : plot;
  const explicit=prefs.unit==='family'||prefs.unit==='portions';
  const expanded=supportsBay(plot.w,plot.d);
  if(request.storeys===2 && prefs.fullWidth && family==='any' && !omit.includes('drawing') && !omit.includes('lounge') &&
     porch!=='no' && (expanded?[1,2,3]:[2,3]).includes(prefs.upBeds) && !prefs.upOver && prefs.terrace!=='without' &&
     (plot.w>=35 || !setbacks?.side) && (expanded || plot.w*plot.d<=1580 || (plot.w===30 && plot.d<=54))){
    const unit=prefs.unit==='portions'||stairs==='separate'?'portions':'family';
    const full=linkedHomes(plot,{...prefs,unit}).filter(g=>!opts.exclude?.has(g.text) && validLinked(g) && linkedUpper(g,prefs.upBeds).length);
    if(full.length) {
      const capacity=prefs.wideBay?2:1;
      full.note='Porch and terrace concept · check setbacks and coverage locally.'+
        (full[0].plan.noDrawing?' Two covered bays replace the ground drawing room and guest bath.':'')+
        (cars>capacity?' Extra cars need off-plot parking.':'');
      return full;
    }
  }
  if(prefs.fullWidth) return [];
  if(request.storeys===2 && (explicit || prefs.roofBed || plot.w===30 || (plot.w===25 && plot.d===45) || (plot.w===35 && plot.d===65)) && !own && family==='any' && cars<=2 &&
     porch!=='no' && lawn==='yes' && !omit.includes('drawing') && !omit.includes('lounge') &&
     !prefs.upDrawing && !prefs.upOver && prefs.terrace!=='without' && [2,3].includes(prefs.upBeds)){
    const unit=prefs.unit==='portions'||stairs==='separate'?'portions':'family';
    const homes=unitGrounds(plot,{...prefs,unit}).filter(g=>!opts.exclude?.has(g.text) &&
      feasible(g) && unitUppers(g,prefs.upBeds).length);
    if(homes.length) {
      if(homes[0].plan.baths<prefs.baths) homes.note='Attached baths only. No space for a guest washroom.';
      if(plot.w===25 && cars>1) homes.note=[homes.note,'One parking bay. Arrange off-site parking for the second car.'].filter(Boolean).join(' ');
      return homes;
    }
  }
  if(prefs.roofBed || prefs.unit==='portions') return [];
  const styles = (await knowsStyles()) ? (family !== 'any' ? [family] : familiesFor(inner, request.beds)) : [null];
  const hasPorch = (it) => it.rects.some((r) => r.t === 'porch' || r.t === 'garage');
  // stairs the house cannot reach (no entrance, lounge, passage or dining room beside them) are never shown: they would open into a store or bedroom
  const stairsCut = (it) => it.checks.some((c) => c.name === 'every room reachable' && c.level !== 'ok' && /stairs/.test(c.detail || ''));
  const preferOutside = stairs==='separate' || (stairs==='auto' && request.storeys===2 && marla<=5.01);
  let sepStairs = stairs==='separate' && !request.floor;        // separate stairs: a door from the porch or lawn straight onto the flight
  const outDoorStairs = (it) => outsideDoors(it.rects, it.rects.filter((r) => !OPEN.has(r.t) && r.t !== 'bath'), Math.min(...it.rects.filter((r) => !OPEN.has(r.t) && r.t !== 'bath').map((r) => r.y)), true).guests.some(([r]) => r.t === 'stairs');
  const keep = (it) => (wantPorch === null || hasPorch(it) === wantPorch) && (family === 'any' || !it.style || it.style === family) && !stairsCut(it)
    && (!sepStairs || !it.rects.some((r) => r.t === 'stairs') || outDoorStairs(it));
  // a ground floor leaves the model with a proper stair (a 7 x 13.5 ft room for a two-storey house, smaller for a small house) and a car porch as
  // wide as the cars asked for. A draft whose neighbouring rooms cannot give the stair its room is left out; more are drawn when that leaves fewer
  // than three, and only when none has room for a proper stair is the steeper straight stair let in.
  let strictStairs = request.storeys === 2 && !request.floor;
  const run = (extra = {}) => draftPlans({ w: inner.w, d: inner.d, ...request }, {
    n: (opts.n ?? 12) + (wantPorch === null ? 0 : 6), top: 3, temperature: opts.temperature ?? 0.8, exclude: opts.exclude, onStatus, styles, keep,
    prefer: it => {
      const draft = planToLayout({...it,plan:{...it.plan,priority,openKitchen,openLiving}},0,true);
      return draft.review.rank + (connectedRooms(it,openKitchen,openLiving)?12:0);
    },
    embed: request.floor ? null : (p) => {
      let q = rsh ? applyReshape(p, plot.w, plot.d, rsh, own) : p;
      q = standardStairs(q, strictStairs);
      q = proportionBaths(q);                                       // washrooms of different shapes, not all one box
      if (sepStairs) q = { ...q, sepStairs: true };
      for (const t of omit) q = dropRoom(q, t);                      // rooms the visitor chose to leave out (dining, drawing room ...)
      if (guestBath === 'no') q = dropGuestBath(q);                  // no washroom in the drawing room
      if (lawn === 'no') q = lawnToPorch(q);                          // no lawn: the front strip is all car porch
      return cars > 0 ? sizePorch(q, cars) : q;
    },
    ...extra,
  });
  let items = await run();
  let sepNote = '';
  if (sepStairs && !items.length) items = await run({ n: 24 });       // separate stairs need the flight beside the porch or lawn: draw more before giving up
  if (sepStairs && !items.length) { sepStairs = false; sepNote = 'No draft had its stairs beside the porch or lawn, so these have the stairs inside.'; items = await run(); }
  if (strictStairs && items.length < 3) {                          // a proper stair is worth more than a third option: draw more before settling for fewer
    const more = await run({ n: 14, exclude: new Set([...(opts.exclude || []), ...items.map((it) => it.text)]) });
    items = [...items, ...more].slice(0, 3);
  }
  if (strictStairs && !items.length) {                             // no draft has room for one: the straight stair is the last resort
    strictStairs = false;
    items = await run({ n: 10 });
  }
  if (request.storeys===2 && !own && cars<=1 && lawn==='yes' && porch!=='no' && !omit.includes('drawing') && !omit.includes('lounge')) {
    const offer=(plan,variant)=>{
      const text=serialize(plan),checks=treeCheck(plan,plan.beds);
      const item={plan,text,checks,score:score(checks),rects:treeRects(plan),style:'compact',variant};
      if(!opts.exclude?.has(text) && checks.every(c=>c.level==='ok') && keep(item)) items.push(item);
    };
    offerGroundOptions(plot,request,preferOutside,family,omit,
      items.some(it=>it.rects.filter(r=>r.t==='bath').length===2),offer);
  }
  // Check again after wall refinement. Compare the finished door graph before furnishing.
  for (const it of items) {
    if(preferOutside && outDoorStairs(it)) it.plan.sepStairs=true;
    it.plan=proportionBaths({...it.plan,openLiving,openKitchen,priority});
    it.rects=(it.plan.tree?treeRects:toRects)(it.plan);
    it.checks=(it.plan.tree?treeCheck:rowCheck)(it.plan,it.plan.beds);
    it.score=score(it.checks);
    const draft=planToLayout(it,0,true);
    it.review=draft.review;
    it.fit=it.review.rank+(openLiving && draft.openLiving?12:0)+(openKitchen && draft.openKitchen?12:0);
  }
  items=items.filter(it=>!it.rects.some(r=>r.t==='drawing' && (Math.min(r.w,r.d)<8 || r.w*r.d<95)));
  items=items.filter(it=>!it.review.missed.length && !it.review.invalidBath && !it.review.cramped && !it.review.through.length);

  if(preferOutside && items.some(it=>it.plan.sepStairs)) {
    items=items.filter(it=>it.plan.sepStairs);
    sepNote='';
  } else if(preferOutside && items.length) {
    sepNote='No independent stair entrance fit this draft. These plans use internal stairs.';
  }
  // Prefer circulation via the lounge when both drafts meet the same brief.
  const circulation=it=>it.rects.reduce((sum,r)=>sum+(['passage','lobby'].includes(r.t)?r.w*r.d:0),0);
  for(const it of items) it.fit-=circulation(it)/4;
  items.sort((a,b)=>b.score-a.score || b.fit-a.fit);
  // Keep distinct circulation schemes before minor dimensional variations.
  items.sort((a,b)=>Number(!!b.variant)-Number(!!a.variant));
  const seen=new Set();
  items=items.filter(it=>{
    const rooms=it.rects.filter(r=>!['bath','void','lawn','other'].includes(r.t));
    const order=sign=>rooms.slice().sort((a,b)=>a.y-b.y || sign*(a.x-b.x))
      .map(r=>r.t+Math.floor(3*(r.y+r.d/2)/plot.d)).join('/');
    const key=[order(1),order(-1)].sort()[0];
    if(seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0,3);
  const res = items.map((it, i) => Object.assign(planToLayout(it, i), it.style ? { tag: it.variant || FAMILY[it.style] || 'Naqsha model', family: it.style } : {}));
  if (sepNote) res.note = sepNote;
  return res;
}

/** The ground floor's built box and its stairs (inside the box), the two things a first floor is drafted around.
 *  Same as box_and_stairs in tools/gen_upper.py; null when the ground floor has no stairs. */
export function boxAndStairs(rects) {
  const mains = rects.filter((r) => !OPEN.has(r.t) && r.parent === undefined && r.t !== 'bath');
  const st = mains.find((r) => r.t === 'stairs');
  if (!st) return null;
  const x0 = Math.min(...mains.map((r) => r.x)), y0 = Math.min(...mains.map((r) => r.y));
  const x1 = Math.max(...mains.map((r) => r.x + r.w)), y1 = Math.max(...mains.map((r) => r.y + r.d));
  const r2 = (v) => Math.round(v * 100) / 100;
  return { box: { x: r2(x0), y: r2(y0), w: r2(x1 - x0), d: r2(y1 - y0) }, up: { x: r2(st.x - x0), y: r2(st.y - y0), w: st.w, d: st.d } };
}

/** True when the loaded model can draw both floors of a two-storey house. */
export { knowsStoreys };

/** Area (sq ft) of a first floor's rooms, and how much of it stands over rooms of the ground floor (the rest would hang in the air). */
export function supportArea(upperRects, groundRects) {
  const built = (rs) => rs.filter((r) => !OPEN.has(r.t) && r.parent === undefined && r.t !== 'bath');
  const G = built(groundRects);
  let tot = 0, sup = 0;
  for (const r of built(upperRects)) {
    tot += r.w * r.d;
    for (const g of G) {
      const w = Math.min(r.x + r.w, g.x + g.w) - Math.max(r.x, g.x), d = Math.min(r.y + r.d, g.y + g.d) - Math.max(r.y, g.y);
      if (w > 0 && d > 0) sup += w * d;
    }
  }
  return { tot, sup };
}
export function supportShare(upperRects, groundRects) {
  const { tot, sup } = supportArea(upperRects, groundRects);
  return tot ? sup / tot : 1;
}

/** How far the first floor's outline is from the ground floor's, in sq ft: rooms standing outside the ground floor's built outline plus
 *  built ground-floor area the first floor (rooms or terrace) does not cover. 0 means the outer walls are the same. */
export function outlineGap(upperRects, groundRects) {
  // Room partitions do not overlap. Rectangle intersections give the same
  // half-foot grid result without allocating a set of strings per cell.
  const built = supportArea(upperRects,groundRects);
  const all = upperRects.map(r=>r.t==='terrace'?{...r,t:'deck'}:r);
  const below = supportArea(groundRects,all);
  return Math.max(0,built.tot-built.sup)+Math.max(0,below.tot-below.sup);
}

/** Share (0-1) of the first floor's washroom area that stands over a washroom of the ground floor: stacked wet areas share one plumbing stack. */
export function stackShare(upperRects, groundRects) {
  const baths = (rs) => rs.filter((r) => r.t === 'bath');
  const G = baths(groundRects);
  let tot = 0, over = 0;
  for (const u of baths(upperRects)) {
    tot += u.w * u.d;
    for (const g of G) {
      const w = Math.min(u.x + u.w, g.x + g.w) - Math.max(u.x, g.x), d = Math.min(u.y + u.d, g.y + g.d) - Math.max(u.y, g.y);
      if (w > 0 && d > 0) over += w * d;
    }
  }
  return tot ? Math.min(1, over / tot) : 1;
}

/** Area (sq ft) of the terrace of a first floor: the open roof of the floor below that it does not cover. */
export const terraceArea = (rects) => rects.filter((r) => r.t === 'terrace').reduce((s, r) => s + r.w * r.d, 0);

/** 1 when the door of a first floor's stairs (at the end of the stair room the ground floor's door is at) opens onto the lounge or the terrace, else 0. */
function stairsOpenOnLounge(it, R) {
  try {
    const L = planToLayout(it, 0), st = L.rooms.find((r) => r.type === 'stairs');
    const d = st && L.openings.find((o) => o.kind === 'door' && o.room === st.id);
    return d && (d.to === 'terrace' || (L.rooms.find((r) => r.id === d.to) || {}).type === 'lounge') ? 1 : 0;
  } catch (e) { return 0; }
}

/** First floors over a chosen ground floor: three layouts drafted by the model, each rule-checked (the stairs sit exactly
 *  above the stairs below). Empty list when the ground floor has no stairs or the model gives nothing valid.
 *  prefs.terrace: 'with' (keep the open roof), 'without' (rooms cover it), 'both' (the default: some of each) or 'any'.
 *  The returned array has a `note` when the terrace choice could not be met. */
/** A first floor that stands over the car porch too: the porch in front of the built box (or inside it) counts as ground that carries rooms.
 *  -> { fb: the box and stairs with the box grown forward over the porch, rects: the ground rects with the porch as built floor } or null when this ground floor
 *  has no porch that fits (it must run along most of the box's front). */
export function overPorch(rects) {
  const fb0 = boxAndStairs(rects);
  const porch = fb0 && rects.find((r) => r.t === 'porch');
  if (!porch) return null;
  const bx0 = fb0.box.x, bx1 = fb0.box.x + fb0.box.w, by0 = fb0.box.y;
  const px0 = Math.max(porch.x, bx0), px1 = Math.min(porch.x + porch.w, bx1);
  const asBuilt = rects.map((r) => (r === porch ? { ...r, t: 'store' } : r));       // a non-open type: the checks then see a floor that carries
  if (porch.y >= by0 - 0.01) return { fb: fb0, rects: asBuilt };               // the porch is inside the box already
  if (Math.abs(porch.y + porch.d - by0) > 0.6 || porch.d < 6 || porch.d > 16) return null;
  if (px1 - px0 < 0.7 * fb0.box.w) {                                              // a porch narrower than the house: a room beside it grows forward over it (addPorchRoom), the box stays
    return px1 - px0 >= 6 ? { fb: fb0, rects: asBuilt, annex: { x: px0, y: porch.y, w: px1 - px0, d: by0 - porch.y } } : null;
  }
  const grow = Math.round((by0 - porch.y) * 100) / 100;
  const box = { x: fb0.box.x, y: porch.y, w: fb0.box.w, d: Math.round((fb0.box.d + grow) * 100) / 100 };
  return { fb: { box, up: { ...fb0.up, y: Math.round((fb0.up.y + grow) * 100) / 100 } }, rects: asBuilt };
}

// Reflect every partition and attached bath, then regenerate doors, windows
// and furniture. This gives an opposite driveway when choices are scarce.
export function oppositeDriveway(source,index) {
  if(!source.plan.tree || source.upper || source.plan.furnPos || source.plan.balcony) return null;
  const plan=structuredClone(source.plan);
  function reflect(node,width) {
    if(node.k==='room') {
      if(node.bath) node.bath[2]=node.bath[2]==='L'?'R':'L';
      return;
    }
    if(node.k==='H') return node.kids.forEach(child=>reflect(child,width));
    const widths=[...node.sizes,Number((width-node.sizes.reduce((a,b)=>a+b,0)).toFixed(2))];
    node.kids.forEach((child,i)=>reflect(child,widths[i]));
    node.kids.reverse();
    node.sizes=widths.reverse().slice(0,-1);
  }
  reflect(plan.tree,plan.plot.w);
  const checks=treeCheck(plan,plan.beds);
  if(checks.some(c=>c.level==='err')) return null;
  const L=planToLayout({plan,checks,text:serialize(plan)},index);
  if(L.review.missed.length || L.review.through.length || L.review.invalidBath || L.review.cramped) return null;
  L.tag='Reversed frontage · '+source.tag;
  L.family=source.family;
  return L;
}

export function stackedUpper(ground,variation=0) {
  const fb=boxAndStairs(ground.rects);
  if(fb && ground.plan.familyCourt) {
    const {box,up}=fb;
    const rear=ground.rects.filter(r=>['master','bed'].includes(r.t)).sort((a,b)=>a.x-b.x);
    if(rear.length!==2 || up.y!==0 || rear[0].y!==rear[1].y) return null;
    const r=t=>({k:'room',t});
    const flex=box.w-up.w;
    let front=variation===1
      ? {k:'V',sizes:[9,flex-9],kids:[r('study'),r('terrace'),r('stairs')]}
      : variation===2
      ? {k:'V',sizes:[flex-13,8,5],kids:[r('terrace'),r('study'),r('store'),r('stairs')]}
      : {k:'V',sizes:[flex-7,7],kids:[r('terrace'),r('study'),r('stairs')]};
    if(up.x===0) {
      front.kids.reverse();
      front.sizes=[up.w,...front.sizes.slice(1).reverse()];
    } else if(up.x+up.w!==box.w) {
      front={k:'V',sizes:[up.x,up.w],kids:[r('terrace'),r('stairs'),r('study')]};
    }
    const local={k:'H',sizes:[up.d,rear[0].y-box.y-up.d],kids:[front,r('lounge'),
      {k:'V',sizes:[rear[0].w],kids:rear.map(b=>({...r(b.t),bath:b.bath?.slice()}))}]};
    const plan={plot:ground.plot,floor:1,box,up,beds:2,baths:2,tree:wrap(ground.plot.w,ground.plot.d,box,local)};
    const checks=treeCheck(plan,2),rects=treeRects(plan);
    if(checks.some(c=>c.level==='err') || outlineGap(rects,ground.rects)>0 || stackShare(rects,ground.rects)<1) return null;
    return {plan,checks,rects,text:serialize(plan),score:score(checks)};
  }
  if(!fb || !ground.plan.frontStair) return null;
  const {box,up}=fb, {w,d}=ground.plot;
  const porch=ground.rects.find(r=>r.t==='porch');
  const three=ground.beds===1;
  const rear=ground.rects.filter(r=>['bed','master'].includes(r.t) && (!ground.plan.splitSuite || r.y>box.y+up.d) || (ground.plan.splitSuite && r.t==='drawing') || (three && r.t==='kitchen')).sort((a,b)=>a.x-b.x);
  if(rear.length!==2 || !porch || up.y!==0 || rear[0].y!==rear[1].y) return null;
  const reversed=porch.x===box.x;
  const stairX=reversed?box.w-up.x-up.w:up.x;
  const frontage=box.w-porch.w;
  if(stairX!==0 && (three || stairX+up.w!==frontage)) return null;
  const local={k:'H',sizes:[up.d,rear[0].y-box.y-up.d],kids:[
    {k:'V',sizes:[up.w,frontage-up.w],kids:['stairs','terrace','void'].map(t=>({k:'room',t}))},
    {k:'room',t:'lounge'},
    {k:'V',sizes:[rear[0].w],kids:rear.map(r=>r.t==='drawing'?{k:'room',t:'bed',bath:[4,7,'L']}:{k:'room',t:r.t,bath:r.bath?.slice()})}
  ]};
  if(stairX>0) {
    local.kids[0].sizes=[stairX,up.w];
    local.kids[0].kids=['terrace','stairs','void'].map(t=>({k:'room',t}));
  }
  if(three) {
    local.kids[0].kids[1]={k:'room',t:'bed',bath:[3.5,5,'L']};
    local.kids[2]={k:'V',sizes:[w/2],kids:[{k:'room',t:'master',bath:[4,7,'R']},{k:'room',t:'bed',bath:[4,7,'L']}]};
  }
  if(reversed) {
    const front=local.kids[0];
    front.kids.reverse();
    front.sizes=[porch.w,front.sizes[1]];
    if(three) front.kids[1].bath[2]='R';
  }
  const plan={plot:ground.plot,floor:1,frontLanding:!!ground.plan.sepStairs && !three,box,up,beds:three?3:2,baths:three?3:2,tree:wrap(w,d,box,local)};
  const checks=treeCheck(plan,plan.beds),rects=treeRects(plan);
  if(checks.some(c=>c.level==='err'||(!three && c.level!=='ok')) || outlineGap(rects,ground.rects)>0 || (!three && stackShare(rects,ground.rects)<(ground.plan.splitSuite?0.5:1))) return null;
  return {plan,checks,rects,text:serialize(plan),score:score(checks)};
}

export async function upperLayouts(ground, prefs, onStatus, opts = {}) {
  if(ground.plan.linked) return linkedUpper(ground,prefs.beds).filter(u=>!opts.exclude?.has(u.text));
  if(ground.plan.unit){
    if(prefs.upDrawing||prefs.upOver||prefs.terrace==='without') return [];
    return unitUppers(ground,prefs.beds).filter(u=>!opts.exclude?.has(u.text));
  }
  const ov = prefs.upOver ? overPorch(ground.rects) : null;
  const over = ov && !ov.annex ? ov : null;                              // a porch along the house: the box itself grows forward over it
  const annexOv = ov && ov.annex ? ov : null;                            // a narrower porch: one room beside it grows over it (addPorchRoom)
  const fb = ov ? ov.fb : boxAndStairs(ground.rects);
  const groundRects = ov ? ov.rects : ground.rects;                     // what the first floor must stand on
  const porchRect = over ? ground.rects.find((r) => r.t === 'porch') : null;
  /** Share (0-1) of the car porch that a first floor's rooms cover. */
  const porchCover = (rects) => {
    if (!porchRect) return 1;
    let c = 0;
    for (const r of rects) {
      if (OPEN.has(r.t) || r.parent !== undefined || r.t === 'bath') continue;
      const w = Math.min(r.x + r.w, porchRect.x + porchRect.w) - Math.max(r.x, porchRect.x), d = Math.min(r.y + r.d, porchRect.y + porchRect.d) - Math.max(r.y, porchRect.y);
      if (w > 0 && d > 0) c += w * d;
    }
    return c / (porchRect.w * porchRect.d);
  };
  if (!fb) return [];
  const { w, d } = ground.plot;
  const mode = prefs.terrace || 'both';
  const itemKey = (it) => JSON.stringify(it.plan.tree);
  const request = { w, d, beds: prefs.beds, baths: prefs.beds, floor: fb, ...(ground.plan.rule ? { rule: ground.plan.rule } : {}) };
  // A ground floor with a proper turning stair (7 ft wide) is drafted over as a 4 ft wide stair inside that room, the width the model has seen often
  // (it hardly ever draws a first floor round a 7 ft stair); the draft's stair then grows to the stair room (growUpperStairs), into the room beside it.
  const R = fb.up, proper = R.w < R.d && R.w >= 5.5 && turningStair(R);
  const natives = proper ? [...new Set([0, Math.floor(R.w - 4) / 2, R.w - 4])].map((dx) => ({ ...fb, up: { ...R, x: R.x + dx, w: 4 } })) : [fb];     // the narrow stair at the left, in the middle and at the right of the stair room: the rooms beside it give up the width from one side or from both
  const dbg = (typeof window !== 'undefined' && window.__S) ? (...a) => console.info('[upper]', ...a) : () => {};
  // The model is sampled once for this ground floor and every variant (with / without a terrace) and support level is cut
  // from the same drafts: sampling is what takes the time. More is drawn only when the drafts so far are not enough.
  let pool = [], draws = 0, shown = 0, scale = 1;                  // scale: how deep the terrace is made, to show terraces of different sizes
  // the percentage only ever goes up: the first sampling fills 0-80%, and any extra sampling (drawn only when the drafts are not
  // enough) creeps from 80 towards 99% instead of starting again from 0
  const progress = (msg) => {
    const m = /\((\d+)%\)/.exec(String(msg));
    if (!m) { onStatus?.(msg); return; }
    const pct = draws <= 1 ? +m[1] * 0.8 : 80 + +m[1] * 0.19;
    shown = Math.max(shown, Math.min(99, Math.round(pct)));
    onStatus?.(`Drafting layouts (${shown}%)`);
  };
  const draw = async (count) => {
    const t0 = Date.now();
    draws += 1;
    let more = [];
    for (const [k, f] of natives.entries()) {
      const part = await sampleDrafts({ ...request, floor: f }, { n: Math.ceil(count / natives.length), temperature: opts.temperature ?? 0.8, onStatus: (msg) => progress(String(msg).replace(/\((\d+)%\)/, (_, v) => `(${Math.round((k * 100 + +v) / natives.length)}%)`)) });
      more = [...more, ...part];
    }
    pool = [...pool, ...more];
    dbg('sampled', count, 'in', Date.now() - t0, 'ms');
  };
  // variant: 'with' keeps drafts that have a terrace; 'without' takes it away from every draft (dropTerrace); null: as drafted
  const cut = (minSupport, variant) => draftPlans(request, {
    top: 3, exclude: opts.exclude, onStatus: progress, styles: [null], drafts: pool,
    keep: (it) => supportShare(it.rects, groundRects) >= minSupport
      && (!over || porchCover(it.rects) >= 0.6)                       // the visitor asked for rooms over the porch: most of the porch is covered
      && (!needLounge || stairsOpenOnLounge(it, R))
      && (variant !== 'with' || terraceArea(it.rects) >= 40)
      && (variant !== 'without' || (terraceArea(it.rects) < 40 && it.score >= 1)),     // no terrace left, and every rule still passes
    embed: variant === 'without' || scale !== 1 || prefs.upDrawing || proper
      ? (p) => { let q = proper ? growUpperStairs(p, R) : p; q = variant === 'without' ? dropTerrace(q) : scaleTerrace(q, scale); if (prefs.upDrawing) { const a = upperDrawing(q, 'terrace'); q = a !== q && !treeCheck(a, prefs.beds).some((c) => c.level === 'err') ? a : upperDrawing(q); } return q; } : null,
    hang: (rects) => { const a = supportArea(rects, groundRects); return a.tot - a.sup; },        // rooms are then pulled back over the ground floor
    prefer: it => planToLayout(it,0,true).review.rank + (stairsOpenOnLounge(it,R)?15:0) + 5*stackShare(it.rects,ground.rects),                                                    // the stairs open onto the lounge or the terrace, not into a bedroom
  });
  // a first floor must stand on the ground floor: rooms hanging over a yard or a car porch are not drawn if an alternative exists
  let needLounge = false;                                          // first floors whose stairs open onto the lounge or the terrace come first (a turning stair has both its doors at one end of the room)
  const ladder = async (variant, want, more = variant === 'without' || opts.quick ? 0 : 3) => {
    let items = [];
    for (let round = 0; round < 1 + more; round++) {
      if (round > 0) await draw(30);                // big upper floors are drafted validly only now and then: sample more
      for (const lounge of proper && round === 0 ? [true, false] : [false]) {      // those with the lounge first, then (from the same drafts) any
        needLounge = lounge;
        for (const lvl of variant === 'without' ? [0.999, 0.9, 0.8] : [0.999, 0.97, 0.88, 0.8]) {       // the walls stand on the ground floor's walls: no room over the yard first; a room over the car porch (up to a fifth of the floor) only when nothing else fits
          const t0 = Date.now();
          const more = await cut(lvl, variant);
          dbg(variant || 'any', 'support', lvl, lounge ? 'lounge' : '', '->', more.length, 'in', Date.now() - t0, 'ms');
          const seen = new Set(items.map(itemKey));
          items = [...items, ...more.filter((m) => !seen.has(itemKey(m)))].slice(0, want);
          if (items.length >= want || (opts.exclude && items.length)) { needLounge = false; return items; }
        }
      }
    }
    needLounge = false;
    return items;
  };
  const ready=opts.quick && ground.plan.familyCourt && prefs.beds===2 && prefs.baths===2 &&
    !prefs.upDrawing && !prefs.upOver && mode!=='without' && !prefs.upOmit?.length &&
    [0,1,2].every(v=>stackedUpper(ground,v));
  if(!ready) await draw(opts.quick ? 9 : Math.max(opts.n ?? 12, mode === 'both' ? 16 : 0));
  let items, note = '';
  if(ready) items=[];
  else if (mode === 'both') {
    const b = await ladder('without', 2);
    const a = await ladder('with', b.length ? 2 : 3);
    const gap = (x) => Math.min(8, Math.floor(outlineGap(x.rects, groundRects) / 4));
    const sup = (x) => Math.floor(supportShare(x.rects, groundRects) * 50);
    for (const arr of [a, b]) arr.sort((x, y) => (gap(x) - gap(y)) || (sup(y) - sup(x)) || (stackShare(y.rects, ground.rects) - stackShare(x.rects, ground.rects)));      // standing on the ground floor first, then washrooms over washrooms
    // a third kind: the terrace made smaller (or bigger when it cannot be smaller), so the cards do not all show the same terrace
    const near = (x) => a.some((y) => Math.abs(terraceArea(x.rects) - terraceArea(y.rects)) < 0.1 * terraceArea(y.rects));
    let c = [];
    for (const k of [0.6, 1.5]) { scale = k; c = (await ladder('with', 1, 0)).filter((x) => !near(x)); if (c.length) break; }
    scale = 1;
    const seen = new Set();
    items = [a[0], b[0], c[0], a[1], b[1], a[2]].filter((x) => { if (!x || seen.has(itemKey(x))) return false; seen.add(itemKey(x)); return true; }).slice(0, 3);          // with a terrace, without, a different terrace
    if (!b.length && a.length) note = 'No first floor without a terrace fitted over this ground floor, so these all have one.';
  } else if (mode === 'without') {
    items = await ladder('without', 3);
    if (!items.length) { items = await ladder('with', 3); if (items.length) note = 'No first floor without a terrace fitted over this ground floor, so these have one.'; }
  } else items = await ladder(mode === 'any' ? null : mode, 3);
  const oks = (cs) => cs.filter((c) => c.level === 'ok').length;
  items = items.map((it) => {                                    // the walls of the first floor are the walls of the ground floor
    let cur = it;
    const attempt = (p) => {                                       // a changed plan is kept only if it breaks no rule, passes no fewer, and does not move the walls away from the ground floor's
      if (!p || p === cur.plan) return;
      const rects = treeRects(p), checks = treeCheck(p, prefs.beds);
      if (outlineGap(rects, groundRects) > outlineGap(cur.rects, groundRects)) return;
      if (checks.some((c) => c.level === 'err') || oks(checks) < oks(cur.checks)) return;
      cur = { ...cur, plan: p, rects, checks, grid: undefined };
    };
    attempt(refitBox(it.plan, fb.box));
    attempt(proportionBaths(cur.plan));                                   // washrooms of different shapes, when that breaks no rule
    for (const t of prefs.upOmit || []) attempt(dropRoom(cur.plan, t));
    if (annexOv) { const p = addPorchRoom(cur.plan, ground.rects.find((r) => r.t === 'porch')); if (p) attempt(p); }       // a room over the car porch
    { const p = dropLoungeBath(cur.plan);                               // no common washroom in the family lounge upstairs
      if (p !== cur.plan) { const rects = treeRects(p), checks = treeCheck(p, prefs.beds); if (!checks.some((c) => c.level === 'err')) cur = { ...cur, plan: p, rects, checks, grid: undefined }; } }       // rooms that are not offered (store, study) are left out upstairs too, when the plan still passes without them
    return cur;
  });
  if(!prefs.upDrawing && !prefs.upOver && (ground.beds===1?mode!=='with':mode!=='without')) {
    const variants=ground.plan.familyCourt ? (prefs.upOmit?.includes('study')?[]:prefs.upOmit?.includes('store')?[1,0]:[2,1,0]) : [0];
    for(const variant of variants){
      const aligned=stackedUpper(ground,variant);
      if(aligned && aligned.plan.beds===prefs.beds && !opts.exclude?.has(aligned.text) &&
         !items.some(i=>i.text===aligned.text)) items.unshift(aligned);
    }
  }
  for (const it of items) it.review=planToLayout(it,0,true).review;
  items=items.filter(it=>!it.review.missed.length && !it.review.invalidBath && !it.review.cramped && !it.review.through.length);

  items.sort((a,b)=>Number(!!b.plan.frontLanding)-Number(!!a.plan.frontLanding) || Number(b.review.hasWindows)-Number(a.review.hasWindows) ||
    stackShare(b.rects,ground.rects)-stackShare(a.rects,ground.rects) || b.review.rank-a.review.rank);
  // Treat study/store renames and minor size changes as the same upstairs plan.
  const zones=new Set();
  items=items.filter(it=>{
    const key=it.rects.filter(r=>['master','bed','lounge','drawing','kitchen','terrace','dining'].includes(r.t))
      .map(r=>(r.t==='master'?'bed':r.t)+Math.floor(3*(r.y+r.d/2)/ground.plot.d)).sort().join('/');
    if(zones.has(key)) return false;
    zones.add(key);
    return true;
  }).slice(0,3);
  const out = items.map((it, i) => {
    const L = Object.assign(planToLayout(it, i), { terrace: Math.round(terraceArea(it.rects)) });
    const share = stackShare(it.rects, ground.rects);              // shown as a rule line, so the visitor sees how well the plumbing lines up
    L.checks.push({ level: share >= 0.5 ? 'ok' : 'warn', title: 'Washrooms above washrooms', detail: share >= 0.5 ? `${Math.round(share * 100)}% of the first-floor washroom area sits over a ground-floor washroom, so the pipes can share a stack.` : `Only ${Math.round(share * 100)}% of the first-floor washrooms sit over a washroom below; moving them over the ones below saves plumbing.` });
    const A = it.plan.overAnnex, stand = A ? groundRects.map((r) => (r.t === 'store' && r.x === ground.rects.find((q) => q.t === 'porch')?.x && r.y === ground.rects.find((q) => q.t === 'porch')?.y ? { ...r, x: A.x, y: A.y, w: A.w, d: A.d } : r)) : groundRects;   // the room over the porch stands on the porch's slab
    const gp = outlineGap(it.rects, stand);
    L.checks.push({ level: gp < 1 ? 'ok' : 'warn', title: 'Same outer walls as the ground floor', detail: gp < 1 ? (A ? `The first floor stands on the ground floor's outline, with a room over the car porch.` : `The first floor stands on exactly the ground floor's outline.`) : `The outline differs from the ground floor's by about ${Math.round(gp)} sq ft.` });
    L.score = L.checks.filter((c) => c.level === 'ok').length;
    return L;
  });
  if (annexOv) {
    const got = items.filter((it) => it.plan.overAnnex);
    note = got.length ? `${note} A room over the car porch makes the first floor ${Math.round(Math.max(...got.map((it) => it.plan.overAnnex.w * it.plan.overAnnex.d)))} sq ft bigger.`.trim()
      : `${note} No room beside the car porch could be extended over it in these layouts (it needs a lounge or bedroom of 6 ft or more along the porch), so the first floor stands on the ground floor as before.`.trim();
  } else if (prefs.upOver && !over) note = `${note} A room over the car porch needs a car porch in front of the house, at least 6 ft wide along it; there is none here, so the first floor stands on the ground floor as before.`.trim();
  else if (over && out.length) note = `${note} The first floor reaches forward over the car porch.`.trim();
  out.note = note;
  return out;
}

// Build the variants from independent trees so editing one cannot move its neighbours.
export function offerGroundOptions(plot,request,preferOutside,family,omit,allowTwo,offer) {
  const court=!preferOutside && family==='any' && !request.floor &&
    familyCourt({plot,beds:request.beds,baths:request.baths,storeys:2});
  if(court){
    offer(court,'Central entrance · side stair · rear suites');
    const guest=structuredClone(court);
    const [front,mid]=guest.tree.kids[1].kids[1].kids;
    [front.kids[0],mid.kids[0]]=[mid.kids[0],front.kids[0]];
    offer(guest,'Garden kitchen · side drawing room');
    const core=structuredClone(court);
    const house=core.tree.kids[1].kids[1];
    const [row,living]=house.kids;
    const pantry=!omit.includes('store') && house.sizes[1]>=13;
    if(pantry) living.kids[0]={k:'H',sizes:[house.sizes[1]-4],kids:[living.kids[0],{k:'room',t:'store'}]};
    row.sizes[1]=7;
    [row.kids[1],row.kids[2]]=[row.kids[2],row.kids[1]];
    offer(core,pantry?'Central stairs · kitchen with pantry':'Central stairs · private entry hall');
  }
  const plan=frontStairPlan({plot,sepStairs:preferOutside,beds:request.beds,baths:request.beds,storeys:2,focus:request.focus,tidy:request.tidy});
  if(plan && (request.beds===1 || request.baths===2 || allowTwo)) {
    offer(plan,plan.beds===1?'Full-width lounge · rear kitchen · one attached bath':'Front stair · wide lounge · two attached baths');
    if(preferOutside && plan.beds===2) {
      const street=structuredClone(plan);
      const [,front,mid]=street.tree.kids;
      street.tree.sizes=[5,12,plot.d-21-Math.floor(street.tree.sizes[3]),Math.floor(street.tree.sizes[3])];
      if(street.tree.sizes[2]<12){street.tree.sizes[2]=12;street.tree.sizes[3]=plot.d-33;}
      front.sizes=[6.5,5.5];
      front.kids=[mid.kids[1],front.kids[0],front.kids[2]];
      mid.sizes=[plot.w-9.5];
      mid.kids[1]={k:'room',t:'drawing'};
      offer(street,'Street kitchen · porch-side drawing room');
      const split=structuredClone(plan);
      split.splitSuite=true;
      const [,entry,,rear]=split.tree.kids;
      entry.sizes=[5.5,10];
      [entry.kids[1],rear.kids[1]]=[rear.kids[1],entry.kids[1]];
      offer(split,'Separate front suite · rear drawing room');
    }
  }
}

// Resolve suite envelopes before door routing. Adjacent rooms share plumbing,
// but each bathroom has exactly one private entrance. Tree cuts stay editable.
function rectangularSuites(L){
  const beds=L.rooms.filter(r=>r.type==='bed' && r.att && !r.annex).sort((a,b)=>a.x-b.x);
  for(const left of beds){
    if(left.att.separate)continue;
    const right=beds.find(r=>r!==left && !r.att.separate && r.x===left.x+left.w &&
      r.z===left.z && r.d===left.d);
    if(!right || left.w+right.w<24 || left.d<11)continue;
    const width=left.w+right.w, wet=width>=28?4.5:4;
    const split=width===30?14:width===29?13.75:(width-wet)/2+(width===24 && L.upper && L.plan.up?.x===0?-0.5:0.5);
    left.w=split;
    right.x=left.x+split+wet;
    right.w=width-wet-split;
    for(const [i,r] of [left,right].entries()){
      Object.assign(r.att,{x:left.x+split,z:left.z+i*left.d/2,w:wet,d:left.d/2,separate:true});
    }
  }
  for(const r of beds){
    const b=r.att;
    if(b.separate || r.w<12 || r.d<11)continue;
    const wet=r.w>=16?4.5:r.w<13?3.5:4;
    const onLeft=b.x===r.x;
    b.x=onLeft?r.x:r.x+r.w-wet;
    b.w=wet;b.d=Math.min(7,r.d-5);b.z=r.z+r.d-b.d;b.separate=true;
    r.w-=wet;
    if(onLeft)r.x+=wet;
    L.rooms.push({id:'dress_'+r.id,type:'dress',name:'Dressing',suite:r.id,
      x:b.x,z:r.z,w:wet,d:r.d-b.d});
  }
}

// A shared structural grid for a family duplex or two self-contained portions.
const rm=(t,bath)=>({k:'room',t,...(bath?{bath}:{})});
const row=(sizes,...kids)=>({k:'V',sizes,kids});
const bands=(sizes,...kids)=>({k:'H',sizes,kids});
function floorDraft(plan,index,tag) {
  const checks=treeCheck(plan,plan.beds);
  const l=planToLayout({plan,checks,text:serialize(plan),score:score(checks)},index);
  l.tag=tag;
  return l;
}
function plumbingRects(layout){
  return layout.rooms.filter(r=>r.parent).map(r=>({t:'bath',x:r.x,y:r.z,w:r.w,d:r.d}));
}
function feasible(l){
  return !l.review.missed.length && !l.review.invalidBath && !l.review.through.length && !l.review.cramped &&
    l.checks.every(c=>c.level==='ok'||l.review.checks.includes(c));
}
export function unitGrounds(plot,prefs){
  const {w,d}=plot, side=3, width=w-2*side;
  if(w===25 && d===45){
    if(![1,2].includes(prefs.beds)) return [];
    const plans=[];
    offerGroundOptions(plot,{beds:prefs.beds,baths:prefs.beds,tidy:{entrance:true}},true,'any',[],true,
      (plan,tag)=>plans.push([plan,tag]));
    if(prefs.beds===1){
      const dining=structuredClone(plans[0][0]);
      dining.tree.kids[2]=row([16],rm('lounge'),rm('dining'));
      plans.push([dining,'Dining beside kitchen · rear suite']);
      const study=structuredClone(plans[0][0]);
      study.tree.kids[2]=row([18],rm('lounge'),rm('kitchen'));
      study.tree.kids[3].sizes=[14];
      study.tree.kids[3].kids[1]=rm('study');
      plans.push([study,'Porch kitchen · quiet rear study']);
    }
    return plans.map(([plan,tag],i)=>{
      // Keep the porch and stair fixed. Rebalance the living and sleeping bands
      // together so the second bedroom retains space for a double bed.
      const grid=plan.tree, rear=grid.kids[3];
      const gain=(prefs.beds===2 && i===1?12:13.5)-grid.sizes[3];
      grid.sizes[2]-=gain;
      grid.sizes[3]+=gain;
      rear.sizes[0]=prefs.beds===2?(i===1?12.5:13):i===2?14:16;
      if(plan.splitSuite){
        // Keep the two bedrooms together. Put the kitchen beside the porch
        // and the drawing room on the opposite side of the family lounge.
        grid.sizes=[5,12.5,11.5,12];
        grid.kids[1].sizes=[5.5,6.5];
        grid.kids[1].kids[1]=rm('kitchen');
        grid.kids[2]=row([15.4],rm('lounge'),rm('drawing'));
        rear.kids[1]=rm('bed',[4,6,'L']);
        tag='Porch kitchen · corner stair';
        delete plan.splitSuite;
      }
      for(const band of grid.kids) for(const node of band.kids||[]){
        if(node.bath) node.bath=[4,6,node.bath[2]];
      }
      return floorDraft({...plan,roofBed:!!prefs.roofBed,unit:prefs.unit,scheme:i,sepStairs:prefs.unit==='portions',
        openKitchen:true,openLiving:true},i,tag);
    });
  }
  if(![30,35].includes(w) || d<(w===30?50:60) || d>70 || ![1,2].includes(prefs.beds)) return [];
  const front=w===30?12.5:17.5, back=w===30?4:5;
  const flight=w===30?13:13.5, rear=w===30 && prefs.beds===1?11.5:w===30?12:d>=65?15.5:15;
  const middle=d-front-back-flight-rear;
  const sep=prefs.unit==='portions';
  return [0,1,2].map(i=>{
    const drawing=rm('drawing',prefs.baths>prefs.beds?[3.5,5,'L']:null);
    const master=rm('master',[5,7,'R']);
    const kitchen=rm('kitchen'), stair=rm('stairs'), entry=rm('lobby');
    const hall=w===35?4.5:5;
    const top=i===1?row([width-7-hall,7],drawing,stair,entry)
      :i===2?row([7,hall],stair,entry,drawing):row([width-7-hall,hall],drawing,entry,stair);
    const centre=prefs.beds===2||i===1?row([8],kitchen,rm('lounge')):i===2?row([width-8],rm('lounge'),rm('dining')):rm('lounge');
    if(w===35 && prefs.beds===2){
      if(i===1) centre.kids[0]=bands([middle-4],kitchen,rm('store'));
      if(i===2){
        centre.sizes=[8,9];
        centre.kids.splice(1,0,rm('dining'));
      }
    }
    const bottom=prefs.beds===2?row([width/2+(w===35?1:0)],rm('master',[4,7,'R']),rm('bed',[4,7,'L'])):i===1?row([width-9],master,rm('study')):row([width-10],master,kitchen);
    const house=bands([flight,middle],top,centre,bottom);
    const bay=prefs.cars===2?18:10.5;
    const tree=bands([front,d-front-back],row([w-bay],rm('lawn'),rm('porch')),row([side,width],rm('void'),house,rm('void')),rm('void'));
    return floorDraft({plot,tree,beds:prefs.beds,baths:prefs.baths,storeys:2,roofBed:!!prefs.roofBed,unit:prefs.unit,scheme:i,sepStairs:sep,openLiving:i===2||prefs.openLiving,openKitchen:prefs.openKitchen},i,
      prefs.beds===2?['Central entry · rear suites',w===35?'Central stair · pantry':'Central stair · side entry',w===35?'Open dining · corner stair':'Side stair · kitchen behind stair'][i]:['Front drawing room · full-width lounge','Central stair · rear study','Dining beside lounge · corner stair'][i]);
  });
}
export function unitUppers(g,beds){
  const fb=boxAndStairs(g.rects);
  if(!fb || fb.up.y!==0) return [];
  const compact=g.plan.frontStair && fb.up.w===5.5;
  const hall=fb.box.w===29?4.5:5;
  if(!compact && (fb.up.w!==7 || ![0,fb.box.w-7-hall,fb.box.w-7].includes(fb.up.x))) return [];
  const {box,up}=fb, w=box.w, sep=g.plan.unit==='portions';
  const rear=compact?(sep?12:12.5):w===24?12:box.d>=42?15.5:15, mid=box.d-up.d-rear;
  const suite=t=>rm(t,[4,compact?6:7,t==='master'?'R':'L']);
  const end=()=>row([w/2+(compact?0:w===29?1:0)],suite('master'),suite('bed'));
  const flank=(a,b)=>up.x===0?row([7,hall],rm('stairs'),b,a):up.x===w-7?
    row([w-7-hall,hall],a,b,rm('stairs')):row([w-7-hall,7],a,rm('stairs'),b);
  const service=()=>sep?rm('kitchen'):rm('study');
  const deck=()=>rm('terrace');
  const over=sep?row([10],rm('kitchen'),deck()):beds===3?deck():rm('void');
  const span=compact?g.rects.find(r=>r.t==='porch').x-5.5:9;
  const smallFront=up.x>0?row([up.x,5.5],deck(),rm('stairs'),over):
    row([5.5,sep?6.5:beds===3?13.5:span],rm('stairs'),beds===3?rm('bed',[4,6,'R']):deck(),over);
  const choices=sep && !compact && beds===2?[[flank(rm('drawing'),deck()),up.x===0?row([w-(w===24?7:8)],rm('lounge'),service()):row([8],service(),rm('lounge')),end()]]:compact?(beds===3&&sep?[]:[[smallFront,sep?row([w-9.6],rm('lounge'),rm('drawing')):rm('lounge'),end()]]):
    beds===3&&!sep?[
      [flank(suite('bed'),deck()),rm('lounge'),end()],
      [flank(suite('bed'),deck()),up.x===0?row([w-8],rm('lounge'),rm('study')):row([8],rm('study'),rm('lounge')),end()]
    ]:
    beds===2?[
      [flank(service(),deck()),rm('lounge'),end()],
      [flank(suite('bed'),deck()),rm('lounge'),row([w-10],suite('master'),service())],
      [up.x===0?row([7],rm('stairs'),deck()):up.x===w-7?row([w-7],deck(),rm('stairs')):flank(deck(),deck()),up.x===0?row([w-8],rm('lounge'),service()):row([8],service(),rm('lounge')),end()]
    ]:[];
  return choices.map((kids,i)=>{
    const tree=wrap(g.plot.w,g.plot.d,box,bands([up.d,mid],...kids));
    const u=floorDraft({plot:g.plot,tree,box,up,beds,baths:beds,floor:1,roofBed:g.plan.roofBed,unit:g.plan.unit,upDrawing:sep,frontLanding:sep},i,beds===3?['Family lounge','Lounge with study'][i]:['Rear bedrooms','Front and rear bedrooms','Large terrace'][i]);
    u.terrace=terraceArea(u.rects);
    return u;
  }).filter(u=>{
    const base=compact&&(sep||beds===3)?g.rects.map(r=>r.t==='porch'?{...r,t:'covered'}:r):g.rects;
    return feasible(u) && outlineGap(u.rects,base)<1 && (!sep||hasOpenStair(g,u));
  }).map(u=>{
    if(compact&&(sep||beds===3)) u.checks.push({level:'warn',title:'Room above parking',detail:'Confirm beams and supports for the covered porch with an engineer.'});
    const share=stackShare(plumbingRects(u),plumbingRects(g));
    u.checks.push({level:share>=0.5?'ok':'warn',title:'Plumbing alignment',detail:Math.round(share*100)+'% of upper bath area aligns with bathrooms below.'});
    u.score=u.checks.filter(c=>c.level==='ok').length;
    return u;
  });
}

export function linkedHomes(plot,prefs) {
  const {d}=plot, sep=prefs.unit==='portions';
  const large=plot.w>=35, defaults=ruleFor(plot.w,d);
  const side=large?(prefs.setbacks?.side??Math.max(defaults.side,(plot.w-48)/2)):0;
  const w=plot.w-2*side;
  const front=prefs.setbacks?.front??(large?Math.min(defaults.front,d-51):3);
  const rear=prefs.setbacks?.rear??(large?Math.max(defaults.rear,d-front-66):3);
  const expanded=supportsBay(plot.w,d);
  const depth=18, bedrooms=expanded?Math.min(18,Math.max(15,d-front-rear-33)):15, centre=d-front-rear-depth-bedrooms;
  if(w<27||w>(expanded?48:32)||centre<10||centre>(expanded?30:17)||![1,2].includes(prefs.beds)) return [];
  const rule={front,rear,side}, kitchen=()=>rm('kitchen');
  const suites=()=>row([w/2+1],rm('master',[4.5,7,'R']),rm('bed',[4.5,7,'L']));
  const single=prefs.beds===1;
  return (single || (!prefs.wideBay && centre>=11 && w>=29)?[0,1,2]:[0,2]).map(i=>{
    const guest=rm('drawing',prefs.baths>prefs.beds?[4,5,'L']:null);
    const keepGuest=prefs.wideBay && w>=39;
    const bay=keepGuest?19:10;
    const start=prefs.wideBay && !keepGuest?row([w-7],rm('porch'),rm('stairs')):
      row([w-7-bay,bay],guest,rm('porch'),rm('stairs'));
    const living=()=>row([9],bands([3],rm('courtyard'),kitchen()),rm('lounge'));
    const mid=expanded && single && i===0?row([10],bands([4],rm('courtyard'),kitchen()),rm('lounge')):!single && i===2 ? row([9,w-18],bands([3],rm('courtyard'),kitchen()),rm('lounge'),rm('dining')):single&&i!==1?(i===0?rm('lounge'):row([w-10],rm('lounge'),rm('dining'))):living();
    if(!single && i===1){
      start.kids[0]=bands([14],guest,rm('store'));
    }
    const tail=expanded && single && i===0?row([w-14,8],rm('master',[4.5,7,'L']),rm('study'),rm('store')):single?row([w-11],rm('master',[4.5,7,'R']),i===1?rm('study'):kitchen()):suites();
    const core=bands([depth,centre],start,mid,tail);
    const tree=large?wrap(plot.w,d,{x:side,y:front,w,d:d-front-rear},core):
      bands([front,depth,centre,bedrooms],rm('lawn'),start,mid,tail,rm('void'));
    const g=floorDraft({tree,plot,rule,unit:prefs.unit,roofBed:!!prefs.roofBed,linked:true,noDrawing:!!prefs.wideBay && !keepGuest,scheme:i,beds:prefs.beds,baths:prefs.wideBay && !keepGuest?prefs.beds:prefs.baths,
      storeys:2,openKitchen:true,openLiving:true,sepStairs:sep},i,i===2?'Dedicated dining zone':i===1?(single?'Rear study · compact kitchen':'Pantry between drawing room and kitchen'):'Full-width family living');
    return g;
  });
}

function validLinked(l){
  return !l.review.missed.length && !l.review.invalidBath && !l.review.through.length && !l.review.cramped &&
    l.furniture.filter(f=>['bedKing','bedQueen'].includes(f.k)).length===l.beds &&
    l.checks.every(c=>c.level==='ok'||l.review.checks.includes(c)||/coverage/i.test(c.title));
}
export function linkedUpper(g,beds){
  const {box,up}=boxAndStairs(g.rects), w=box.w, sep=g.plan.unit==='portions';
  const suite=t=>rm(t,[4.5,7,t==='master'?'R':'L']);
  const front=sep?rm('drawing'):beds===3?rm('bed',[4,7,'L']):rm('study');
  const top=sep?row([w-16,9],front,rm('terrace'),rm('stairs')):
    row([w-16,9],front,rm('terrace'),rm('stairs'));
  const shaft=g.open.some(r=>r.type==='courtyard');
  const vent=g.open.find(r=>r.type==='courtyard');
  const centre=shaft||sep?row([vent?.w||9],bands([vent?.d||3],rm('void'),rm(sep?'kitchen':'study')),rm('lounge')):rm('lounge');
  const expanded=g.plot.d>=55;
  const tail=beds===1?row([w-11],suite('master'),rm('study')):row([w/2+1],suite('master'),suite('bed'));
  if(!(expanded?[1,2,3]:[2,3]).includes(beds) || sep && beds!==2 && !(expanded && beds===1)) return [];
  const list=[[beds===1 && !sep?row([w-7],rm('terrace'),rm('stairs')):top,centre,tail]];
  if(!sep && beds===2){
    list.push([row([w-17,10],suite('bed'),rm('terrace'),rm('stairs')),centre,row([w-11],suite('master'),rm('study'))]);
    list.push([row([w-7],rm('terrace'),rm('stairs')),centre,tail]);
  }
  return list.map((kids,i)=>{
    const tree=wrap(g.plot.w,g.plot.d,box,bands([18,box.d-(expanded?Math.min(36,Math.max(33,box.d-15)):33)],...kids));
    const u=floorDraft({tree,plot:g.plot,box,up,beds,baths:beds,floor:1,rule:g.plan.rule,
      linked:true,roofBed:g.plan.roofBed,upDrawing:sep,unit:g.plan.unit,frontLanding:!sep,openKitchen:true},i,['Rear suites','Split suites','Full terrace'][i]);
    u.terrace=terraceArea(u.rects);
    return u;
  }).filter(validLinked).map(u=>{
    const share=stackShare(plumbingRects(u),plumbingRects(g));
    u.checks.push({level:share>=0.5?'ok':'warn',title:'Bath alignment',detail:Math.round(share*100)+'% overlap with bathrooms below.'});
    u.score=u.checks.filter(c=>c.level==='ok').length;
    return u;
  });
}
