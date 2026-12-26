import {roofRoom} from './roofroom.js';
import { applyExtra } from './gallery.js';
import { PRESETS, MARLA, ruleFor, supportsBay, hasOpenStair } from './layout.js';
import { planSVG } from './svg.js';
import { STYLES, SITE_DEFAULT } from './styles.js';
import { parseRequest } from './nlp.js';
import { understand, loadReader } from './nlu.js';
import { parseShort, QUESTIONS } from './guide.js';
import { setPorch, setBalcony, hasPorch, balconyRoom } from './plantweak.js';
import { readInspiration } from './inspire.js';
import { LOOKS, LOOK_IDS, lookFor } from './interior.js';

import { createMusic } from './music.js';
import { modelLayouts, upperLayouts, planToLayout, knowsStoreys, boxAndStairs, terraceArea, FAMILY } from './modelplans.js';
import { check, score, serialize } from './bands.js';
import { check as treeCheck, serialize as treeSerialize } from './tree.js';
import { mountEditor, swapLeaves, leafAt } from './editor.js';
import { onModelState, preloadModel } from './model.js';
import { pickColor, closeWheel } from './colorwheel.js';
import { UNITS, getUnit, setUnit, fromFt, toFt, num, fmtLen, fmtArea, localize } from './units.js';
import { mountFloorForm, refreshForms, readFloor, onFormChange } from './floorform.js';
import { hasPlanReader, loadPlanReader, readPlan, CLASSES, COLORS } from './planreader.js';
import { canListen, hasLiveSpeech, startLive, loadSpeechModel, startListening, transcribe, readAnswer } from './voice.js';

// The form and layout editor work without downloading the WebGL engine.
let engine;
function load3D() {
  return engine ??= Promise.all([import('./scene.js'), import('./viewer.js'), import('./ambience.js')])
    .then(async ([scene, viewer, ambience]) => {
      await Promise.race([scene.prepareSurfaces(), new Promise(resolve => setTimeout(resolve, 2500))]);
      return { renderFront: scene.renderFront, createViewer: viewer.createViewer, timeName: ambience.timeName };
    })
    .catch(error => { engine = null; throw error; });
}

const STYLE_IDS=['timber','garden','courtyard','modern'];
const $ = (id) => document.getElementById(id);
const S = { seen: new Set(), seenUp: new Set(), plot: null, beds: 3, layouts: [], sel: null, upperLayouts: [], up: null, style: null, viewer: null };
if (/[?&]debug3d/.test(location.search)) window.__S = S;                  // for tests

const SECTIONS = { 1: 's1', 2: 's2', 2.5: 'su', 3: 's3' };                  // 2.5: the first floor of a two-storey house
function show(n) {
  if($('planPanel').open) $('planPanel').close();
  for (const [k, id] of Object.entries(SECTIONS)) $(id).hidden = +k !== n;
  document.querySelectorAll('#steps li').forEach((li) => {
    const k = +li.dataset.s, at = Math.floor(n);
    li.classList.toggle('on', k === at);
    li.classList.toggle('done', k < at);
  });
  if(n===2 && S.sel) syncPreview();
  window.scrollTo(0, 0);
}
document.querySelectorAll('[data-go]').forEach((b) => (b.onclick = () => show(+b.dataset.go)));

// ---------- step 1 ----------
function readPlot() {
  const w = +$('pw').value, d = +$('pd').value;
  const marla = (w * d) / MARLA;
  $('plotScale').value=marla;
  $('plotSize').textContent=Number(marla.toFixed(2))+' marla';
  $('plotScale').setAttribute('aria-valuetext',$('plotSize').textContent);
  const r = ruleFor(w, d);
  const U = getUnit();
  if (document.activeElement !== $('pwu')) $('pwu').value = num(w);                          // the visible fields are in the visitor's unit; the plan is always in feet
  if (document.activeElement !== $('pdu')) $('pdu').value = num(d);
  $('psbf').placeholder = `standard ${num(r.front)}`; $('psbb').placeholder = `standard ${num(r.rear)}`; $('psbs').placeholder = `standard ${num(r.side)}`;
  $('plotinfo').textContent = `${fmtLen(w)} x ${fmtLen(d)} = ${fmtArea(w * d)} = ${marla.toFixed(1)} marla. Buildable area about ${num(w - 2 * r.side)} x ${fmtLen(d - r.front - r.rear)} after setbacks.`
    + (U === 'ft' ? '' : ` (${w} x ${d} ft)`);
  document.querySelectorAll('#presets .chip').forEach(c => {
    const on = +c.dataset.w === w && +c.dataset.d === d;
    c.classList.toggle('on', on);
    c.setAttribute('aria-pressed', String(on));
  });
  // every choice stays open; each is labelled by how well it suits this plot
  const cap = maxBedsFor(w, d), lo = minBedsFor(w, d), rec = recBedsFor(w, d);
  if (!userBeds && cap > 0) $('pb').value = String(floors() === 2 ? Math.min(rec, 2) : rec);
  [...$('pb').options].forEach((o) => {
    const n = +o.value;
    o.textContent = `${n}${n === rec ? ' (recommended)' : n > cap || n < lo ? ' (may not fit)' : ''}`;
  });
  const beds = +$('pb').value;
  $('plotinfo').textContent += cap === 0 ? '' : floors() === 2 ? ` Two floors: up to ${cap} bedroom${cap > 1 ? 's' : ''} fit downstairs; more go upstairs.` : beds > cap
    ? ` One floor here fits ${cap} bedroom${cap > 1 ? 's' : ''} comfortably; with ${beds} the model shows the closest layouts that fit.`
    : ` Recommended for this plot: ${rec} bedroom${rec > 1 ? 's' : ''}.`;
  if (typeof syncBaths === 'function') syncBaths();
  refreshForms();
  return { w, d };
}
for (const st of STYLE_IDS.map(id=>STYLES[id])) $('startStyle').add(new Option(st.name, st.id));
function chooseStyle(id) {
  S.wantStyle = STYLES[id] ? id : null;
  $('startStyle').value = S.wantStyle || '';
  $('styleHint').textContent = STYLES[id]?.blurb || 'Compare all designs after picking a layout.';
}
$('startStyle').onchange = () => chooseStyle($('startStyle').value);
let plotRatio;
$('plotScale').oninput = () => {
  plotRatio ||= +$('pw').value/+$('pd').value || 0.56;
  const area=+$('plotScale').value*MARLA;
  const w=Math.min(120,area/30,Math.max(18,area/200,Math.round(Math.sqrt(area*plotRatio)*2)/2));
  $('pw').value=w;
  $('pd').value=Math.round(area/w*2)/2;
  readPlot();
};
$('plotScale').onchange=()=>{plotRatio=null;};
$('swapFront').onclick=()=>{
  const width=$('pw').value;
  $('pw').value=$('pd').value;
  $('pd').value=width;
  readPlot();
  const reason=validateRequest();
  $('formerr').hidden=!reason;
  $('formerr').textContent=reason;
};
for(const button of document.querySelectorAll('[data-concept]')) {
  const id=button.dataset.concept;
  button.onclick=()=>{
    $('conceptPhoto').src='./assets/concepts/'+id+'.webp';
    $('conceptName').textContent=STYLES[id].name;
    $('concept').showModal();
    $('useConcept').onclick=()=>{
      $('concept').close();
      chooseStyle(id);
      if(!$('s3').hidden) {
        const card=$('styles').children[STYLE_IDS.indexOf(id)];
        card.click();
        card.scrollIntoView({block:'center'});
      }
    };
  };
}
$('closeConcept').onclick=()=>$('concept').close();
PRESETS.forEach((p) => {
  const b = document.createElement('button');
  b.className = 'chip'; b.innerHTML = `<strong>${p.label}</strong><span>${p.w} × ${p.d} ft</span>`; b.dataset.w = p.w; b.dataset.d = p.d;
  b.onclick = () => { $('pw').value = p.w; $('pd').value = p.d; readPlot(); };
  $('presets').appendChild(b);
});
// the visitor types in their own unit; the plan keeps feet
function applyUnit() {
  const U = UNITS[getUnit()];
  $('punit').value = getUnit();
  $('lpw').textContent = `Front width (${U.len})`; $('lpd').textContent = `Plot depth (${U.len})`;
  document.querySelectorAll('.u').forEach((el) => { el.textContent = U.len; });
  for (const id of ['psbf', 'psbb', 'psbs']) { const el = $(id); el.step = getUnit() === 'ft' ? '0.5' : '0.1'; el.max = String(Math.round(fromFt(+el.dataset.maxft || 40) * 10) / 10); }
}
['psbf', 'psbb', 'psbs'].forEach((id) => { $(id).dataset.maxft = $(id).max; });
$('punit').addEventListener('change', () => {
  const old = getUnit(), next = $('punit').value;
  for (const id of ['psbf', 'psbb', 'psbs']) { const el = $(id); if (el.value !== '') el.value = String(Math.round(fromFt(toFt(+el.value, old), next) * 10) / 10); }
  setUnit(next); applyUnit(); readPlot(); renderAdvice();
});
$('pwu').addEventListener('input', () => { const v = +$('pwu').value; if (v > 0) $('pw').value = String(toFt(v)); readPlot(); });
$('pdu').addEventListener('input', () => { const v = +$('pdu').value; if (v > 0) $('pd').value = String(toFt(v)); readPlot(); });
for (const seg of ['fseg', 'fseg2']) $(seg).addEventListener('click', (e) => { const b = e.target.closest('[data-f]'); if (b) { $('pfloors').value = b.dataset.f; $('pfloors').dispatchEvent(new Event('change', { bubbles: true })); } });
mountFloorForm($('ffhost'), 'ground');
mountFloorForm($('firstHost'), 'first');

// ---- the plot drawn to scale, and a one-line summary beside the Generate button: both read the form's own fields ----
const sbFt = (id, std) => ($(id).value !== '' && !Number.isNaN(+$(id).value) ? toFt(+$(id).value) : std);
function renderPlotPreview() {
  const w = +$('pw').value, d = +$('pd').value, host = $('plotpreview');
  if (!host || !(w > 0 && d > 0)) return;
  const full=!$('widthRow').hidden && $('footprint').value==='wide';
  const r = ruleFor(w, d), side = full?0:Math.min(w / 2 - 1, sbFt('psbs', r.side)), front = sbFt('psbf', full?3:r.front), rear = sbFt('psbb', full?3:r.rear);
  const k = Math.min(230 / w, 250 / d), pw = w * k, ph = d * k, ox = (300 - pw) / 2 + 8, oy = 34;
  const bx = ox + side * k, by = oy + rear * k, bw = Math.max(0, (w - 2 * side) * k), bh = Math.max(0, (d - front - rear) * k);
  const gate = Math.min(8, w * 0.4) * k, gx = ox + pw / 2 - gate / 2, H = oy + ph + 46;
  host.innerHTML = `<svg viewBox="0 0 316 ${H}" width="100%" role="img" aria-label="Plot ${fmtLen(w)} by ${fmtLen(d)}">`
    + `<rect class="pv-road" x="0" y="${oy + ph + 6}" width="316" height="26"/><text class="pv-t" x="158" y="${oy + ph + 23}" text-anchor="middle">ROAD</text>`
    + `<rect class="pv-plot" x="${ox}" y="${oy}" width="${pw}" height="${ph}"/>`
    + (bw > 0 && bh > 0 ? `<rect class="pv-build" x="${bx}" y="${by}" width="${bw}" height="${bh}"/><text class="pv-t pv-big" x="${bx + bw / 2}" y="${by + bh / 2 - 2}" text-anchor="middle">${num(w - 2 * side)} &times; ${fmtLen(d - front - rear)}</text><text class="pv-t" x="${bx + bw / 2}" y="${by + bh / 2 + 14}" text-anchor="middle">house area</text>` : '')
    + `<rect class="pv-gate" x="${gx}" y="${oy + ph - 2}" width="${gate}" height="4" rx="2"/>`
    + `<text class="pv-t pv-dim" x="${ox + pw / 2}" y="${oy - 10}" text-anchor="middle">${fmtLen(w)}</text>`
    + `<text class="pv-t pv-dim" transform="translate(${ox - 10} ${oy + ph / 2}) rotate(-90)" text-anchor="middle">${fmtLen(d)}</text>`
    + `<line class="pv-tick" x1="${ox}" y1="${oy - 5}" x2="${ox + pw}" y2="${oy - 5}"/>`
    + `</svg>`;
}
function renderSummary() {
  const w = +$('pw').value, d = +$('pd').value, el = $('sumline');
  if (!el || !(w > 0 && d > 0)) return;
  const two = floors() === 2, cars = Math.max(1, +$('pcars').value || 1), g = readFloor('ground');
  const beds = two ? `${+$('pb').value + +$('pup').value} beds (${+$('pb').value} down, ${+$('pup').value} up)` : `${+$('pb').value} bed`;
  const bits = [PRESETS.find(p=>p.w===w && p.d===d)?.label || `${((w * d) / MARLA).toFixed(1)} marla`, `${fmtLen(w)} &times; ${fmtLen(d)}`, two ? 'two floors' : 'one floor', beds, `${cars} car${cars > 1 ? 's' : ''}`];
  syncBrief();
  if(!$('roofChoice').hidden && $('roofBed').checked) bits.push('+1 roof bedroom');
  el.innerHTML = bits.map((b) => `<span>${b}</span>`).join('');
  renderPlotPreview();
}
onFormChange(renderSummary);
$('pcars').addEventListener('change', () => refreshForms());
['psbf', 'psbb', 'psbs'].forEach((id) => $(id).addEventListener('input', renderSummary));
const EXAMPLES = ['5 marla, 2 floors, 3 bed', '7 marla double storey, 4 bed, car porch', '10 marla, 2 floors, drawing room upstairs', '1 kanal, 5 bed, 3 cars', '30x60, 2 floors'];
for (const t of EXAMPLES) {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'ex'; b.textContent = t;
  b.onclick = () => { $('nl').value = t; $('nl').dispatchEvent(new Event('input', { bubbles: true })); $('nl').focus(); };
  $('examples').appendChild(b);
}
$('nl').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); $('gen').click(); } });

// the sentence reader (nlp.js): "10 marla double storey 4 bed car porch, front 12 ft" fills the form; what it understood is shown below
const NL_CHIPS = $('nlsaid');
function applyParsed(r) {
  if (r.plot) { $('pw').value = r.plot.w; $('pd').value = r.plot.d; }
  if (r.floors && $('floorsrow').style.display !== 'none') { $('pfloors').value = String(r.floors); syncFloors(); }
  if (r.upBeds && $('floorsrow').style.display !== 'none') { $('pup').value = String(Math.min(4, r.upBeds)); syncFloors(); }
  if (r.beds) { $('pb').value = String(Math.min(6, Math.max(1, r.beds))); userBeds = true; }
  if (r.baths) { syncBaths(r.baths); $('prefs').open = true; }
  if (r.bathsAttachedOnly) { syncBaths(+$('pb').value); $('prefs').open = true; }
  if (r.openLiving) {
    $('pflow').checked = true;
    document.querySelectorAll('input[name=omit]').forEach(c => {
      if (['dining', 'lounge'].includes(c.value)) c.checked = false;
    });
  }
  if (r.openKitchen) $('popenk').value = 'yes';
  if (r.focus) { $('pfocus').value = r.focus; $('prefs').open = true; }
  if (r.porch) { $('pporch').value = r.porch; $('prefs').open = true; }
  if (r.cars) { $('pcars').value = String(r.cars); $('prefs').open = true; }
  if (r.family) { $('pfamily').value = r.family; $('prefs').open = true; }
  if (r.setbacks) {
    for (const [k, id] of [['front', 'psbf'], ['rear', 'psbb'], ['side', 'psbs']]) if (r.setbacks[k] != null) $(id).value = num(r.setbacks[k]);
    $('prefs').open = true;
  }
  if (r.stairs) { $('pstairs').value = r.stairs; $('prefs').open = true; }
  if (r.lawn) { $('plawn').value = r.lawn; $('prefs').open = true; }
  if (r.omit) { document.querySelectorAll('input[name=omit]').forEach((c) => { if (r.omit.includes(c.value)) c.checked = true; }); $('prefs').open = true; }
  if (r.upDrawing) { $('pupdraw').value = 'yes'; $('prefs').open = true; }
  if (r.upOver) $('pupover').value = 'yes';
  if (r.terrace && $('floorsrow').style.display !== 'none' && floors() === 2) $('pterr').value = r.terrace;
  if (r.style) chooseStyle(r.style);
  if (r.openLiving || r.openKitchen) refreshForms();
  if (r.colors && r.colors.wall) S.colors.wall = r.colors.wall;
}
let lastRead = { text: '', r: null };                              // the latest reading of the sentence (patterns, then the model's additions)
const readOf = (text) => (lastRead.text === text && lastRead.r ? lastRead.r : parseRequest(text));
const showRead = (r) => {
  const chips = r.understood.map((u) => `<span class="chip-said${u.model ? ' by-model' : ''}"${u.model ? ' title="Read by the language model"' : ''}><b>${u.label}</b> ${u.value}</span>`).join('');
  const notes = r.notes.length ? `<span class="chip-note">Noted, but the planner cannot place these yet: ${r.notes.join(', ')}.</span>` : '';
  NL_CHIPS.innerHTML = chips + notes;
};
let readTimer = 0;
// [FLOW 1] Typed (or spoken) text lands here. Fast regex patterns read it first and fill the form;
// 250 ms later the neural request reader adds whatever the patterns missed.
$('nl').addEventListener('input', () => {
  const text = $('nl').value, r = parseRequest(text);
  lastRead = { text, r };
  applyParsed(r);
  readPlot();
  showRead(r);
  // the language model reads the same sentence a moment later and fills in what the patterns missed
  clearTimeout(readTimer);
  readTimer = setTimeout(async () => {
    const m = await understand(text).catch(() => null);
    if (!m || $('nl').value !== text || !m.byModel.length) return;
    lastRead = { text, r: m };
    applyParsed(Object.fromEntries(m.byModel.map((k) => [k, m[k]])));
    readPlot(); showRead(m); renderAdvice();
  }, 250);
});
$('nl').addEventListener('focus', () => { loadReader(); }, { once: true });

// ---------- the assistant under the text box: asks about what is missing, and what to give up when two wishes clash ----------
const ADV = $('advice');
const answered = {}, asked = {};                                  // question id -> the answer chosen / the question as last asked
let plotTouched = false, floorsTouched = false;
['pwu', 'pdu'].forEach((id) => $(id).addEventListener('input', () => { plotTouched = true; }));
$('presets').addEventListener('click', () => { plotTouched = true; });
$('pfloors').addEventListener('change', () => { floorsTouched = true; });
const PORCH_NEED = [10, 18, 26, 26, 26, 26];                                  // ft across for 1, 2, 3 cars side by side
const setField = (id, v) => { $(id).value = String(v); };
const omitOn = (kind) => document.querySelectorAll('input[name=omit]').forEach((c) => { if (c.value === kind) c.checked = true; });
/** What the planner does with the request, said once and plainly: nothing here blocks Generate or asks the visitor to settle an argument.
 *  Each note may carry one optional button that changes the default (the note disappears when it no longer applies). */
function questions() {
  const w = +$('pw').value, d = +$('pd').value, two = floors() === 2;
  const cars = +$('pcars').value || 0, porchOn = $('pporch').value !== 'no';
  const rule = ruleFor(w, d), marla = Math.round((w * d) / MARLA * 10) / 10;
  const qs = [];
  if (cars >= 1 && ($('widthRow').hidden || $('footprint').value!=='wide')) {
    const front = toFt(+$('psbf').value) || rule.front, front0 = front;
    const bays = porchOn ? (w - 3 >= 26 ? 3 : w - 3 >= 18 ? 2 : w - 3 >= 10 ? 1 : 0) : 0, lawn = front0 >= 9.5 && $('plawn').value !== 'no' ? Math.max(0, Math.floor((w - 1) / 15)) : 0, inside = Math.max(1, bays + lawn);
    if (cars > inside) qs.push({ id: 'cars-room', kind: 'note', text: `${inside} of the ${cars} cars park inside the plot; the rest park outside the gate.`, opts: [{ label: `Only ${inside} car${inside > 1 ? 's' : ''}`, apply: () => setField('pcars', inside) }] });
    if (cars >= 2 && porchOn && rule.front >= 10 && front < 15 && w >= 22) {
      qs.push({ id: 'cars-depth', kind: 'note', text: `${cars} cars nose-in need about 15 ft of front space; the usual front for ${marla} marla is ${rule.front} ft, which is what I use, so your rooms stay big.${two ? ' (More front space comes out of the rooms on both floors.)' : ''}`, opts: [
        { label: `Make the front 15 ft`, apply: () => setField('psbf', 15) },
      ] });
    }
  }
  return qs;
}
function renderAdvice() {
  const qs = questions();
  ADV.innerHTML = '';
  for (const q of qs) {
    const el = document.createElement('div');
    el.className = 'ask note';
    const p = document.createElement('p'); p.textContent = localize(q.text); el.appendChild(p);
    if (q.opts.length) {
      const row = document.createElement('div'); row.className = 'asks';
      q.opts.forEach((o) => {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'ask-opt'; b.textContent = localize(o.label);
        b.onclick = () => { o.apply(); readPlot(); renderAdvice(); };
        row.appendChild(b);
      });
      el.appendChild(row);
    }
    ADV.appendChild(el);
  }
  return qs;
}
const openConflict = () => null;                                    // nothing blocks Generate any more
['nl', 'pwu', 'pdu'].forEach((id) => $(id).addEventListener('input', renderAdvice));
['pfloors', 'pcars', 'pporch', 'pb'].forEach((id) => $(id).addEventListener('change', renderAdvice));

// ---------- a plan photo: a CNN (js/planreader.js) reads the rooms and fills the form ----------
if (document.documentElement.dataset.planReader !== 'off') hasPlanReader().then((yes) => { if (yes) $('planbtn').hidden = false; });
$('planfile').addEventListener('change', async (e) => {
  const f = e.target.files && e.target.files[0]; e.target.value = '';
  if (!f) return;
  const box = $('planread'), say = $('plansay');
  box.hidden = false; say.textContent = 'Reading the plan on this device...';
  try {
    if (!(await loadPlanReader())) throw new Error('model');
    const r = await readPlan(f);
    const c = $('plancanvas').getContext('2d'); c.clearRect(0, 0, 256, 256); c.drawImage(r.canvas, 0, 0);
    const s = r.summary;
    $('planlegend').innerHTML = [1, 4, 5, 6, 7, 8].map((k) => `<span class="lg-dot" style="background:rgb(${COLORS[k].join(',')})"></span>${CLASSES[k]}`).join(' &nbsp; ');
    if (!s.beds) { say.textContent = 'I could not find bedrooms in this picture. A flat, straight-on photo or scan of one floor works best.'; return; }
    say.textContent = `Found ${s.beds} bedroom${s.beds > 1 ? 's' : ''}, ${s.baths} washroom${s.baths === 1 ? '' : 's'}, ${s.kitchens ? 'a kitchen' : 'no kitchen'} and about ${Math.round(s.marla * 10) / 10} marla of plot (the size is a guess: a photo has no ruler). I filled in the line above: change it if it is off, then generate.`;
    $('nl').value = r.request; $('nl').dispatchEvent(new Event('input'));
  } catch (err) { console.warn('plan reader', err); say.textContent = 'The plan reader could not run here. You can type the request instead.'; }
});

// ---------- voice: speak the request; the words appear (and the form fills in) while you speak, then you confirm before anything is drafted ----------
const mic = $('mic'), micstat = $('micstat'), meter = $('meter').firstElementChild;
const LIVE = hasLiveSpeech();                                       // Chrome, Edge, Safari: the browser writes the words as they are spoken
const MIC_IDLE = LIVE
  ? 'Pick English or اردو, press Speak and talk: your words appear as you say them and the form fills in. Chrome and Edge send the audio to their speech service to write it down.'
  : 'Pick English or اردو, press Speak and talk. A speech model runs on your device (40 MB for English, more for Urdu, the first time); the words appear every few seconds.';
let rec = null, voiceBusy = false, voiceMode = 'request';          // 'request': the first sentence; 'answer': a yes or no
let whisperOnly = !LIVE;                                           // set when the browser's own speech service cannot be reached
const say = (t) => { micstat.textContent = t; };
const quick = $('blk-describe');
// the language spoken: English or Urdu (live recognition in that language; Urdu script is read by urdu.js). Remembered on this device.
const micLang = () => $('miclang').value;
// Urdu text runs right to left: the box turns round when it holds Urdu letters
$('nl').addEventListener('input', () => { $('nl').dir = /[؀-ۿ]/.test($('nl').value) ? 'rtl' : 'ltr'; });
try { const l = localStorage.getItem('naqsha.miclang'); if (l) $('miclang').value = l; } catch { /* no storage here */ }
$('miclang').addEventListener('change', () => { try { localStorage.setItem('naqsha.miclang', micLang()); } catch { /* no storage here */ } });
function micState(on) {
  mic.setAttribute('aria-pressed', String(on));
  mic.classList.toggle('on', on);
  quick.classList.toggle('listening', on);
  $('miclabel').textContent = on ? 'Stop' : 'Speak';
  if (!on) meter.style.width = '0%';
}
const MIC_ERR = {
  'not-allowed': 'The microphone is blocked. Allow it in the browser (the lock icon by the address), or type the request instead.',
  'service-not-allowed': 'The microphone is blocked. Allow it in the browser (the lock icon by the address), or type the request instead.',
  'audio-capture': 'No microphone was found. Plug one in, or type the request instead.',
  'NotAllowedError': 'The microphone is blocked. Allow it in the browser (the lock icon by the address), or type the request instead.',
  'NotFoundError': 'No microphone was found. Plug one in, or type the request instead.',
};

/** Live path: the browser's own speech recognition. Resolves { text, error } when it ends. onText gets every partial result. */
function listenLive(onText) {
  return new Promise((resolve) => {
    let h = null, done = false;
    const end = (r) => { if (done) return; done = true; rec = null; mic.onclick = onMic; resolve(r); };
    h = startLive({ onText, onEnd: end, lang: micLang() === 'ur' ? 'ur-PK' : 'en-PK' });
    rec = h;
    mic.onclick = () => { say('Finishing...'); h.stop(); };
  });
}

/** Fallback path (no browser speech service): record, and every 2.5 seconds turn what has been said so far into text on this device. */
async function listenWhisper(onText) {
  let dl = 0, finished = false, working = false, lastN = 0, text = '';
  const lang = micLang();
  const model = loadSpeechModel((p) => { dl = p; }, lang);
  model.catch(() => {});
  let r;
  try { r = await startListening({ onLevel: (v) => { meter.style.width = `${Math.round(v * 100)}%`; }, onSilence: () => { if (!finished) stopNow(); } }); }
  catch (e) { return { text: '', error: (e && e.name) || 'audio-capture' }; }
  rec = r;
  let resolveDone;
  const done = new Promise((res) => { resolveDone = res; });
  const stopNow = () => { finished = true; clearInterval(timer); resolveDone(); };
  mic.onclick = stopNow;
  const timer = setInterval(async () => {                          // partial text while speaking
    if (working || finished) return;
    const a = r.peek();
    if (a.length < 16000 * 1.2 || a.length > 16000 * 20 || a.length === lastN) return;      // partial text only for the first 20 seconds; the full text comes when you stop
    working = true; lastN = a.length;
    try { const t = await transcribe(a, (p) => { dl = p; }, lang); if (!finished && t) { text = t; onText(t); } } catch { /* the next tick tries again */ }
    working = false;
  }, 2500);
  say(dl < 0.995 ? 'Listening. The speech model is still downloading, so words appear a little later.' : 'Listening. Words appear every few seconds.');
  await done;
  const out = r.stop(); rec = null; mic.onclick = onMic;
  if (out.speechMs < 300) return { text: '', error: 'no-speech' };
  const tick = setInterval(() => say(dl < 0.995 ? `Downloading the speech model: ${Math.round(dl * 100)}%` : 'Writing it down...'), 300);
  try { return { text: await transcribe(out.audio, (p) => { dl = p; }, lang) || text }; }
  catch (err) { console.warn('speech to text failed', err); return { text, error: 'model' }; }
  finally { clearInterval(tick); }
}

/** Listen once. For the first sentence the words go into the text box as they come, so the form fills in while the visitor speaks. -> text or ''
 *  With the browser's own recognition, the microphone is also recorded: it drives the level meter and, if the browser's service heard
 *  nothing although there was speech (it cannot be reached, or is switched off), the recording is written down on this device instead. */
async function listenOnce() {
  voiceBusy = true;
  const toBox = voiceMode === 'request';
  const show = (t) => { if (toBox) { $('nl').value = t; $('nl').dispatchEvent(new Event('input')); } else say(`Hearing: "${t}"`); };
  let shadow = null;
  try {
    micState(true);
    say('Allow the microphone if asked, then speak.');
    let res = { text: '' };
    if (!whisperOnly) {
      try { shadow = await startListening({ onLevel: (v) => { meter.style.width = `${Math.round(v * 100)}%`; }, onSilence: () => {} }); }
      catch (e) { say(MIC_ERR[e && e.name] || MIC_ERR['audio-capture']); return ''; }
      say('Listening... speak now.');
      res = await listenLive(show);
      const out = shadow.stop(); shadow = null;
      if (res.text) return res.text;
      if (res.error === 'not-allowed' || res.error === 'audio-capture') { say(MIC_ERR[res.error]); return ''; }
      if (out.speechMs < 600) { say('I did not hear anything. Press Speak and try again.'); return ''; }
      whisperOnly = true;                                            // there was speech but the browser wrote nothing: use the model on this device
      let dl = 0;
      loadSpeechModel((p) => { dl = p; }, micLang()).catch(() => {});
      const tick = setInterval(() => say(dl < 0.995 && dl > 0 ? `Downloading the speech model: ${Math.round(dl * 100)}%` : 'Writing it down on this device...'), 300);
      try { const t = await transcribe(out.audio, (p) => { dl = p; }, micLang()); if (t) { show(t); return t; } }
      catch (err) { console.warn('speech to text failed', err); say('The speech model could not load on this connection. You can type the request instead.'); return ''; }
      finally { clearInterval(tick); }
      say('I could not make out the words. Press Speak and try again, or type the request.');
      return '';
    }
    res = await listenWhisper(show);
    if (res.text) return res.text;
    say(MIC_ERR[res.error] || (res.error === 'model' ? 'The speech model could not load on this connection. You can type the request instead.' : 'I did not hear anything. Press Speak and try again.'));
    return '';
  } catch (err) {
    console.warn('voice failed', err);
    say('Speech input did not work here. You can type the request instead.');
    return '';
  } finally { if (shadow) { try { shadow.stop(); } catch { /* already stopped */ } } voiceBusy = false; micState(false); mic.onclick = onMic; }
}
// [FLOW 2] Mic button: speech -> text, then the text is treated exactly like typed text.
async function onMic() {
  if (voiceBusy) return;
  voiceMode = 'request';
  $('voiceok').hidden = true;
  const text = await listenOnce();
  if (!text) return;
  $('nl').value = text;
  $('nl').dispatchEvent(new Event('input'));                    // read like typed text: the fields fill in and the chips show what was understood
  $('heard').textContent = text;
  $('voiceok').hidden = false;
  say(MIC_IDLE);
  $('voiceyes').focus();
}
say(MIC_IDLE);
if (LIVE || canListen()) mic.onclick = onMic; else { mic.disabled = true; say('Voice input needs a browser with microphone access (use https). You can type the request instead.'); }
$('voiceyes').onclick = () => { $('voiceok').hidden = true; $('gen').click(); };
$('voiceedit').onclick = () => { $('voiceok').hidden = true; $('nl').focus(); };
$('voiceagain').onclick = () => { $('voiceok').hidden = true; mic.click(); };
$('voicesay').onclick = async () => {                          // answer by voice: "yes" goes ahead, "no" starts again
  if (voiceBusy) return;
  voiceMode = 'answer';
  const text = await listenOnce();
  voiceMode = 'request';
  const a = readAnswer(text);
  if (a === 'yes') { $('voiceok').hidden = true; $('gen').click(); }
  else if (a === 'no') { $('voiceok').hidden = true; say('Okay. Say it again, or type the changes.'); mic.click(); }
  else if (text) say(`I heard "${text}". Say "yes" to go ahead or "no" to change it, or use the buttons.`);
};

// ---------- guided questions: a few short questions, each answered by a tap or by voice ----------
const GUIDE = { on: false, i: 0, qs: [], aloud: false, busy: false, note: '' };
const guideKnown = (k) => {                                          // what the sentence already said
  const r = readOf($('nl').value);
  return k === 'plot' ? !!r.plot : k === 'floors' ? !!r.floors : k === 'beds' ? !!(r.beds || r.upBeds) : r.cars != null || r.porch === 'no';
};
function guideApply(k, v) {
  if (k === 'plot') { setField('pw', v.w); setField('pd', v.d); plotTouched = true; }
  else if (k === 'floors') { setField('pfloors', v); floorsTouched = true; syncFloors(); }
  else if (k === 'beds') {
    if (floors() === 2 && v >= 2) { const up = Math.min(4, Math.floor(v / 2)); setField('pup', up); setField('pb', v - up); } else setField('pb', v);
    userBeds = true; syncFloors();
  } else if (k === 'cars') { setField('pcars', v); setField('pporch', v > 0 ? 'yes' : 'no'); }
  readPlot(); renderAdvice(); refreshForms();
}
const guideSummary = () => {
  const w = +$('pw').value, d = +$('pd').value, two = floors() === 2, cars = +$('pcars').value;
  return `${(w * d / MARLA).toFixed(1)} marla (${fmtLen(w)} x ${fmtLen(d)}) · ${two ? 'two floors' : 'one floor'} · ${two ? `${+$('pb').value} down, ${+$('pup').value} up` : `${+$('pb').value}`} bedrooms · ${cars ? `${cars} car${cars > 1 ? 's' : ''}` : 'no car'}`;
};
function guideRender() {
  const host = $('guide');
  host.hidden = !GUIDE.on; $('guidebtn').textContent = GUIDE.on ? 'Close the questions' : 'Or answer a few quick questions';
  if (!GUIDE.on) { if (window.speechSynthesis) speechSynthesis.cancel(); return; }
  const q = GUIDE.qs[GUIDE.i];
  if (!q) {                                                          // all answered: one summary and one button
    host.innerHTML = `<div class="gdone"><span class="gcheck" aria-hidden="true">&#10003;</span><div><b>Here is your house</b><p>${guideSummary()}</p></div></div><div class="gacts"><button class="btn primary" id="ggo" type="button">Draft layouts</button><button class="btn" id="gredo" type="button">Change an answer</button></div>`;
    $('ggo').onclick = () => { GUIDE.on = false; guideRender(); $('gen').click(); };
    $('gredo').onclick = () => { GUIDE.qs = QUESTIONS.slice(); GUIDE.i = 0; guideRender(); };
    return;
  }
  const cur = q.k === 'plot' ? `${+$('pw').value}x${+$('pd').value}` : q.k === 'floors' ? floors() : q.k === 'beds' ? (floors() === 2 ? +$('pb').value + +$('pup').value : +$('pb').value) : +$('pcars').value;
  host.innerHTML = `<div class="gtop"><span class="gstep">Question ${GUIDE.i + 1} of ${GUIDE.qs.length}</span><div class="gdots" aria-hidden="true">${GUIDE.qs.map((_, i) => `<i class="${i < GUIDE.i ? 'done' : i === GUIDE.i ? 'now' : ''}"></i>`).join('')}</div></div>`
    + `<h4 class="gq">${localize(q.q)}</h4>`
    + `<div class="gchips" role="group" aria-label="Answers">${q.chips.map(([label, val], i) => `<button type="button" class="gchip${String(typeof val === 'object' ? `${val.w}x${val.d}` : val) === String(cur) ? ' cur' : ''}" data-i="${i}">${localize(label)}</button>`).join('')}</div>`
    + `<div class="gvoice"><button type="button" class="btn sm" id="gsay" ${canListen() || LIVE ? '' : 'disabled'}>Say it instead</button><span class="fine" id="gnote">${GUIDE.note || localize(q.say)}</span></div>`
    + `<div class="gnav">${GUIDE.i ? '<button type="button" class="btn sm ghost" id="gback">Back</button>' : ''}<button type="button" class="btn sm ghost" id="gskip">Keep what is there</button>${window.speechSynthesis ? `<label class="galoud"><input type="checkbox" id="galoud" ${GUIDE.aloud ? 'checked' : ''}> Read the questions aloud</label>` : ''}</div>`;
  host.querySelectorAll('.gchip').forEach((b) => { b.onclick = () => guideAnswer(q, q.chips[+b.dataset.i][1]); });
  $('gskip').onclick = () => { GUIDE.note = ''; GUIDE.i++; guideRender(); };
  if ($('gback')) $('gback').onclick = () => { GUIDE.note = ''; GUIDE.i--; guideRender(); };
  if ($('galoud')) $('galoud').onchange = () => { GUIDE.aloud = $('galoud').checked; if (GUIDE.aloud) guideSpeak(q.q); else speechSynthesis.cancel(); };
  $('gsay').onclick = async () => {
    if (GUIDE.busy || voiceBusy) return;
    GUIDE.busy = true; $('gsay').disabled = true; voiceMode = 'answer';
    const text = await listenOnce();
    voiceMode = 'request'; GUIDE.busy = false;
    const v = text ? parseShort(q.k, text) : null;
    if (v != null) guideAnswer(q, v);
    else { GUIDE.note = text ? `I heard "${text}", which I could not use. Tap an answer or try again.` : 'I did not hear anything. Tap an answer or try again.'; guideRender(); }
  };
  if (GUIDE.aloud) guideSpeak(q.q);
}
function guideSpeak(text) {
  try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.lang = 'en-GB'; u.rate = 1; speechSynthesis.speak(u); } catch { /* no voice on this device */ }
}
function guideAnswer(q, v) { guideApply(q.k, v); GUIDE.note = ''; GUIDE.i++; guideRender(); }
$('guidebtn').onclick = () => {
  GUIDE.on = !GUIDE.on;
  if (GUIDE.on) { GUIDE.qs = QUESTIONS.filter((q) => !guideKnown(q.k)); if (!GUIDE.qs.length) GUIDE.qs = QUESTIONS.slice(); GUIDE.i = 0; GUIDE.note = ''; }
  guideRender();
};

// ---------- preferences: washrooms and bigger rooms ----------
// most bedrooms that fit on one floor, found by probing the layout generator (same rule as max_beds in tools/bands.py).
// 0 = too small or narrow for a single-floor house after setbacks. Up to 6 marla the compact layout also offers 1 bedroom.
const maxBedsFor = (w, d) => {
  const marla = (w * d) / MARLA, r = ruleFor(w, d);
  if (marla <= 6) {
    if (d - r.front - r.rear < 21.5) return 0;
    return (w >= 24 && d >= 42) || (w >= 22 && d >= 48) ? 2 : 1;
  }
  const usable = w - 2 * r.side;
  if (usable < 19) return 0;
  return usable < 26 ? 2 : usable < 32 ? 3 : usable < 44 ? 4 : 6;
};
const minBedsFor = (w, d) => ((w * d) / MARLA <= 6 ? 1 : 2);
// what usually suits a plot this size (typical Pakistani homes), never more than one floor fits comfortably
const recBedsFor = (w, d) => {
  const marla = (w * d) / MARLA;
  const typical = marla <= 7 ? 2 : marla <= 12 ? 3 : marla <= 22 ? 4 : 5;
  return Math.max(minBedsFor(w, d), Math.min(maxBedsFor(w, d), typical));
};
let userBeds = false;                                              // once the visitor picks a bedroom count, keep it
const floors = () => +$('pfloors').value;
const setShown = (el, on) => { el.style.display = on ? '' : 'none'; };
// The floors choice is there from the start: "two floors" said or typed while the model is still downloading must not be lost.
// It is only taken away if the model that arrives turns out not to know two-storey houses.
function syncFloors() {
  const two = floors() === 2;
  $('unitRow').hidden=!two;
  $('bedSplit').hidden=!two; $('upperBrief').hidden=!two;
  $('roomhelp').textContent = two ? 'Set both floors below. The four-bedroom presets are optional.' : 'Use + and − for room counts. Select the extras you want to include.';
  setShown($('pupl'), two); setShown($('pupbl'), two); setShown($('pterrl'), two);
  document.querySelectorAll('#fseg [data-f], #fseg2 [data-f]').forEach((b) => { const on = +b.dataset.f === (two ? 2 : 1); b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); });
  $('pbl').childNodes[0].nodeValue = two ? 'Bedrooms downstairs\n            ' : 'Bedrooms\n            ';
  const ub = +$('pup').value, sel = $('pupbaths'), keep = +sel.value;
  sel.innerHTML = '';
  [[ub, 'attached only']].forEach(([n, label]) => {
    const o = document.createElement('option');
    o.value = n; o.textContent = `${n}: ${label}${n === ub + 1 ? ' (recommended)' : ''}`;
    sel.appendChild(o);
  });
  sel.value = ub;
  readPlot();
  syncBrief();
}
function syncBrief(){
  const two=floors()===2, down=+$('pb').value, total=down+(two?+$('pup').value:0);
  const w=+$('pw').value,d=+$('pd').value;
  const expanded=two && supportsBay(w,d);
  const wide=expanded || two && w>=27 && w<=32 && d>=49 && d<=54 && (w*d<=1580 || w===30);
  $('roofChoice').hidden=!(expanded || two && ((w===25 && d===45)||(w===35 && d===65)));
  $('widthRow').hidden=!wide;
  $('sideField').hidden=w*d<=1580;
  $('totalBeds').replaceChildren(...Array.from({length:10},(_,i)=>new Option(String(i+1),String(i+1))));
  $('totalBeds').value=total;
  $('splitChoice').replaceChildren();
  for(let n=Math.max(1,total-4);n<=Math.min(6,total-1);n++){
    $('splitChoice').add(new Option(n+' ground · '+(total-n)+' first',String(n)));
  }
  $('splitChoice').value=down;
  if(!wide || $('pporch').value==='no' || ![1,2].includes(down) || !(expanded?[1,2,3]:[2,3]).includes(total-down)) $('footprint').value='standard';
  else if(!$('footprint').dataset.chosen) $('footprint').value='wide';
  if(expanded && !(w===35 && d===65) && $('roofBed').checked && $('footprint').value!=='wide') $('roofBed').checked=false;
  if(wide) $('roofChoice').hidden=$('footprint').value!=='wide' && !(w===35 && d===65);
  $('footprint').options[0].textContent=w>=35?'Porch and garden':'Full width · concept';

  $('bayRow').hidden=!wide || $('footprint').value!=='wide' || +$('pcars').value<2;
  $('carCount').value=String(Math.max(1,+$('pcars').value));
  const msg=[];
  if(two && $('unitMode').value==='portions' && down!==total-down) msg.push('For equal portions, choose an even split.');
  if(wide && $('footprint').value==='wide'){
    msg.push(w>=35?'Side gardens · check local coverage limits.':'No side gaps · verify local coverage limits.');
    const capacity=$('bayMode').value==='double'?2:1;
    if(+$('pcars').value>capacity) msg.push(capacity+' covered. Extra cars need off-site parking.');
  }
  $('splitNote').textContent=msg.join(' ');
}
$('totalBeds').onchange=()=>{
  const total=+$('totalBeds').value;
  userBeds=true;
  const two=total>1 && (total>=3||floors()===2);
  $('pfloors').value=two?'2':'1';
  const down=two?Math.max(total-4,$('unitMode').value==='family'?Math.max(1,total-3):Math.floor(total/2)):total;
  $('pb').value=down;
  if(two) $('pup').value=total-down;
  syncFloors();
};
$('splitChoice').onchange=()=>{
  userBeds=true;
  $('pb').value=$('splitChoice').value;
  $('pup').value=+$('totalBeds').value-+$('pb').value;
  syncFloors();
};
$('carCount').onchange=()=>{ $('pcars').value=$('carCount').value; $('pcars').dispatchEvent(new Event('change',{bubbles:true}));syncBrief(); };
$('bayMode').onchange=syncBrief;
$('footprint').onchange=()=>{$('footprint').dataset.chosen='yes';renderSummary();renderAdvice();};
$('roofBed').onchange=renderSummary;
$('unitMode').onchange=()=>{
  const mode=$('unitMode').value;
  $('pstairs').value=mode==='family'?'inside':mode==='portions'?'separate':'auto';
  if(mode==='portions' && $('extraSpace').value==='atrium') $('extraSpace').value='auto';
  syncFloors();
};
$('pstairs').addEventListener('change',()=>{$('unitMode').value='auto';syncBrief();});
$('pfloors').addEventListener('change', syncFloors);
$('pup').addEventListener('change', syncFloors);
// washrooms: one per bedroom + a guest washroom, + a common one off the lounge above 6 marla (same as max_baths)
const extraBathsFor = (w, d) => ((w * d) / MARLA <= 6 ? 1 : 2);
let bathsTouched = false;                                          // once the visitor sets the washrooms, keep them; until then it is one more than the bedrooms
function syncBaths(want) {
  const beds = +$('pb').value;
  const sel = $('pbaths');
  if (want != null) bathsTouched = true;
  const guest=want==null ? $('pgbath').value==='yes' : want>beds;
  $('pgbath').value=guest?'yes':'no';
  const keep=beds+Number(guest);
  const plot = { w: +$('pw').value, d: +$('pd').value };
  const opts = [[beds, 'attached only'], [beds + 1, 'attached + guest']];
  const fits = beds + extraBathsFor(plot.w, plot.d);
  sel.innerHTML = '';
  opts.forEach(([n, label]) => {
    const o = document.createElement('option');
    o.value = n; o.textContent = `${n}: ${label}${n === beds + 1 ? ' (recommended)' : n > fits ? ' (may not fit)' : ''}`;
    sel.appendChild(o);
  });
  sel.value = opts.some(([n]) => n === keep) ? keep : beds + 1;
}
$('pb').addEventListener('change', () => { userBeds = true; readPlot(); });
$('pbaths').addEventListener('change', () => { bathsTouched = true; $('pgbath').value=+$('pbaths').value>+$('pb').value?'yes':'no'; });
$('pgbath').addEventListener('change',()=>syncBaths());
syncBaths();

/** Returns an error message, or '' when the request is fine. Also nudges the bedroom count to what the plot can hold. */
function validateRequest() {
  const w = +$('pw').value, d = +$('pd').value, beds = +$('pb').value;
  if (!Number.isFinite(w) || !Number.isFinite(d)) return 'Enter the plot width and depth in feet.';
  if (w < 18 || w > 120) return 'Plot width should be between 18 and 120 ft.';
  if (d < 30 || d > 200) return 'Plot depth should be between 30 and 200 ft.';
  const marla = (w * d) / MARLA;
  if (marla < 3 || marla > 60) return 'Naqsha plans plots from 3 marla to 3 kanal.';
  if(floors()===2 && $('unitMode').value==='portions' && $('extraSpace').value==='atrium')
    return 'A double-height lounge connects both floors. Choose Single family or change Extra space.';
  const cap = maxBedsFor(w, d);
  if (cap === 0) return marla <= 6
    ? `${w} x ${d} ft leaves too little depth for a house after the front and back open spaces. A single floor needs a plot at least 31 ft deep.`
    : `${w} x ${d} ft is too narrow for a single floor with side setbacks. Plots above 6 marla need about 25 ft of width.`;
  return '';
}

// ---------- the trained model: every layout is drafted by it. Download starts at once, with progress ----------
let waitingBtn = null;                                           // the button that is waiting for the model, if any
onModelState((st) => {
  $('modelstat').textContent = st.phase === 'loading' ? `Naqsha model: downloading ${st.pct}% (first visit only)`
    : st.phase === 'ready' ? ''
    : st.phase === 'error' ? 'The Naqsha model could not load. Check the connection; Generate tries again.' : '';
  if (waitingBtn && st.phase === 'loading') waitingBtn.textContent = `Downloading the Naqsha model ${st.pct}%`;
});
let knowsStoreysNow = false;
preloadModel().then(() => knowsStoreys()).then((ok) => { knowsStoreysNow = ok; setShown($('floorsrow'), ok); setShown($('quickfloors'), ok); if (!ok) $('pfloors').value = '1'; syncFloors(); renderAdvice(); })
  .catch((err) => console.warn('Naqsha model could not load.', err));

// [FLOW 6] Generate button. Takes the form values (S.plot, S.prefs) and asks the model for layouts.
// If nothing passes, it relaxes one preference at a time and tells the user which one.
/** Draft layouts with the model for S.plot / S.prefs. regen = different layouts from the ones already shown. */
async function generate(regen, btnId) {
  load3D().catch(() => {}); // warm up while drafting, retry when the gallery opens
  const btn = $(btnId || (regen ? 'regen' : 'gen')), label = btn.textContent;
  btn.disabled = true;
  waitingBtn = btn;
  S.note = '';
  let layouts = [], failure = '';
  try {
    if(!S.prefs.fullWidth) await preloadModel();
    waitingBtn = null;
    let shownPct = 0;                                           // the percentage never goes back when the model is asked again with fewer preferences
    const status = (msg) => {
      const m = /\((\d+)%\)/.exec(String(msg));
      if (!m) { btn.textContent = msg; return; }
      shownPct = Math.max(shownPct, Math.min(99, +m[1]));
      btn.textContent = String(msg).replace(m[0], `(${shownPct}%)`);
    };
    // The app drafts with 18 plans at temperature 0.85 (24 and 0.95 on Regenerate).
    const draft = (prefs) => modelLayouts(S.plot, prefs, status,
      { exclude: regen ? S.seen : new Set(), temperature: regen ? 0.95 : 0.85, n: regen ? 24 : 18 });
    layouts = await draft(S.prefs);
    if(!layouts.length && S.prefs.roofBed) failure='For a roof bedroom try 1 down + 3 up in a single unit or 2 + 2 with standard setbacks and a covered porch.';
    else if(!layouts.length && S.prefs.fullWidth) failure='This full-width layout needs 1 or 2 bedrooms downstairs and 2 upstairs, or 3 upstairs for a single family. Try standard setbacks for other arrangements.';
    else if(!layouts.length && S.prefs.unit==='portions') failure='Separate portions need private stairs and an upstairs kitchen. Try 2 bedrooms upstairs, a front terrace and standard setbacks.';
    // nothing valid for the exact request: ask the model again with fewer preferences, and say which one was dropped
    const { beds, baths, focus, porch, family = 'any' } = S.prefs;
    const bigger = { bedrooms: 'bedrooms', lounge: 'hall', kitchen: 'kitchen' }[focus];
    const relax = [
      focus !== 'balanced' && [{ ...S.prefs, focus: 'balanced' }, `Bigger ${bigger} does not fit on this plot with your other choices, so these layouts use the usual proportions.`],
      baths > beds && [{ ...S.prefs, baths: beds }, `${baths} washrooms do not fit on this plot, so these layouts have ${beds}, one attached to each bedroom.`],
      baths > beds && focus !== 'balanced' && [{ ...S.prefs, baths: beds, focus: 'balanced' }, `${baths} washrooms and a bigger ${bigger} do not fit on this plot together, so these layouts have ${beds} washroom${beds > 1 ? 's' : ''} and the usual proportions.`],
    ].filter(Boolean);
    if (family !== 'any') relax.unshift([{ ...S.prefs, family: 'any' }, 'That layout style does not fit this plot, so these are the closest layouts.']);
    if (porch !== 'any') relax.push([{ ...S.prefs, porch: 'any' }, porch === 'yes'
      ? 'No layout with a car porch fits this plot with your other choices, so these may not have one.'
      : 'Every layout the model drafted for this plot has a car porch, so these keep it.']);
    // a bedroom count this plot cannot hold on one floor: the closest count that fits, with the usual washrooms
    const fitBeds = Math.min(Math.max(beds, S.prefs.storeys===2?1:minBedsFor(S.plot.w, S.plot.d)), maxBedsFor(S.plot.w, S.plot.d));
    if (fitBeds !== beds) {
      const fit = [{ ...S.prefs, beds: fitBeds, baths: fitBeds + 1, focus: 'balanced', porch: 'any' },
        beds > fitBeds ? `${beds} bedrooms do not fit on ${S.prefs.storeys === 2 ? 'the ground floor' : 'one floor'} of ${S.plot.w} x ${S.plot.d} ft, so these are the closest layouts, with ${fitBeds}.${S.prefs.storeys === 2 ? '' : ' Choose 2 floors to fit more bedrooms.'}`
          : `Plots this size are planned with at least ${fitBeds} bedrooms, so these layouts have ${fitBeds}.`];
      relax.splice(0, relax.length, fit);                           // other relaxations cannot help here; go straight to it
    }
    if (S.prefs.storeys === 2) {                                  // a ground floor with stairs holds fewer bedrooms: step down until one fits
      for (let b = Math.min(beds, fitBeds) - 1; b >= 2; b--) relax.push([{ ...S.prefs, beds: b, baths: b + 1, focus: 'balanced', porch: 'any' },
        `${beds} bedrooms do not fit on the ground floor of ${S.plot.w} x ${S.plot.d} ft together with the stairs, so these are the closest layouts, with ${b}.`]);
    }
    // the visitor's own open space leaves no room for what they asked: keep the bedrooms, use the standard open space, and say so
    if (S.prefs.setbacks && Object.keys(S.prefs.setbacks).length) relax.unshift([{ ...S.prefs, setbacks: null },
      `The open space you asked for leaves no room for ${beds} bedroom${beds > 1 ? 's' : ''} on this plot, so these layouts use the standard open space instead.`]);
    // the visitor's own open space may push the built area over the usual coverage limit, or put a wall on the boundary (no window there): that is their choice, so it does not count against a layout
    const ownOpen = !!(S.prefs.setbacks && Object.keys(S.prefs.setbacks).length);
    const passes = (L) => L.checks.every((c) => L.review.checks.includes(c) || c.level === 'ok' || (ownOpen && /coverage|natural light|ventilation/i.test(c.title)));
    const perfect = (ls) => ls.some(passes);
    for (const [prefs, note] of relax) {
      if(S.prefs.roofBed||S.prefs.unit==='portions'||S.prefs.fullWidth) break;
      // a two-storey ground floor must pass every rule (the first floor is drafted over it): a near miss is not kept
      // while a step down (a bedroom fewer here, which can go upstairs) still might pass
      if (layouts[0]?.plan.linked) break;
      if (layouts.length && (S.prefs.storeys !== 2 || perfect(layouts))) break;
      const next = await draft(prefs);
      if (next.length && (!layouts.length || perfect(next))) { layouts = next; S.note = note; }
    }
    if (layouts.note && !S.note) S.note = layouts.note;
    // guarantee porch: if user requested "yes" but model couldn't fit one, try to add it after generation
    if (S.prefs.porch === 'yes' && layouts.length && !layouts.some((L) => L.rects.some((r) => r.t === 'porch'))) {
      const withPorches = layouts.map((L, idx) => {
        const withPorch = setPorch(L.plan, 'yes');
        if (!withPorch) return L;
        return Object.assign(relayout(withPorch,idx),{tag:L.tag,family:L.family});
      }).filter((L) => L);
      if (withPorches.length) layouts = withPorches;
    }
    // a two-storey house: a first floor is drafted over each ground floor now, so the options are whole houses, side by side
    if (layouts.length && S.prefs.storeys === 2) {
      const moved=Math.max(0,S.prefs.beds-layouts[0].beds);
      if(moved) {
        const upBeds=Math.min(4,S.prefs.upBeds+moved);
        S.prefs={...S.prefs,beds:layouts[0].beds,upBeds,upBaths:upBeds};
        S.beds=layouts[0].beds;
        S.note='Adjusted to '+S.beds+' downstairs and '+upBeds+' upstairs to fit the stairs.';
        $('pb').value=S.beds; $('pup').value=upBeds; syncFloors();
      }
      layouts = await withUppers(layouts, btn);
      if(!layouts.length) failure='No matching first floor fit this brief. Try fewer upstairs bedrooms or remove the terrace.';
    }
  } catch (err) {
    if(S.prefs.storeys===2) layouts=layouts.filter(l=>l.uppers?.length);
    console.warn('Naqsha model could not load.', err);
    failure = 'The Naqsha model could not load on this connection. Check the connection and try again.';
  }
  waitingBtn = null;
  btn.disabled = false;
  btn.textContent = label;
  hint();
  if (!layouts.length) {
    if($('planPanel').open) $('planPanel').close();
    const msg = failure || (regen ? 'No new layout passed the checks this time. Press Regenerate again.'
      : `The model could not draft a layout that passes the checks for ${S.plot.w} x ${S.plot.d} ft with ${S.beds} bedroom${S.beds > 1 ? 's' : ''}. Try fewer bedrooms or washrooms, or another plot size.`);
    if (regen || btnId==='regen') { S.note = msg; renderLayouts(); } else { $('formerr').textContent = localize(msg); $('formerr').hidden = false; }
    return;
  }
  layouts.forEach((L) => S.seen.add(L.text));
  // none passes every rule: say so plainly, and point to the fix (two floors hold more bedrooms on the same plot)
  if (!layouts[0].plan.linked && layouts.every((L) => !L.checks.every((c) => c.level === 'ok' || (S.prefs.setbacks && Object.keys(S.prefs.setbacks).length && /coverage|natural light|ventilation/i.test(c.title))))) {
    const two = S.prefs.storeys !== 2 && knowsStoreysNow;
    S.note = `${S.note ? `${S.note} ` : ''}None of these passes every rule (see the rule check of each layout).${two ? ` ${S.beds} bedrooms are tight on one floor of ${S.plot.w} x ${S.plot.d} ft: choose 2 floors to fit them.` : ' Try fewer bedrooms or washrooms.'}`;
  }
  S.layouts = layouts;
  S.sel = null;
  renderLayouts();
  show(2);
}

/** Everything the form asks for, as the planner wants it. Store and study are never drafted: they are not offered. */
function readPrefs() {
  const sbv = (id) => { if(id==='psbs' && $('sideField').hidden) return undefined; const v = $(id).value.trim(); return v === '' ? undefined : Math.max(0, toFt(+v)); };
  const setbacks = Object.fromEntries(Object.entries({ front: sbv('psbf'), rear: sbv('psbb'), side: sbv('psbs') }).filter(([, v]) => Number.isFinite(v)));
  const extra=$('extraSpace').value==='auto' && floors()===2 && $('unitMode').value==='family' && (+$('pw').value>=35 || (+$('pw').value===25 && +$('pd').value===45 && +$('pb').value===1))
    ?'atrium':$('extraSpace').value;
  const keepUtility=extra==='store'||(extra==='auto' && +$('pw').value*+$('pd').value>=2200);
  const omit = [...new Set([...document.querySelectorAll('input[name=omit]:checked')].map((c) => c.value).concat(keepUtility?[]:['store', 'study']))];
  return { roofBed:!$('roofChoice').hidden && $('roofBed').checked, wideBay:!$('bayRow').hidden && $('bayMode').value==='double',fullWidth:!$('widthRow').hidden && $('footprint').value==='wide', unit:floors()===2?$('unitMode').value:'auto', extra, priority:$('priority').value, openLiving: $('pflow').checked, openKitchen: $('popenk').value === 'yes', beds: +$('pb').value, baths: +$('pbaths').value, focus: $('pfocus').value, porch: $('pporch').value, cars: +$('pcars').value, family: $('pfamily').value,
    setbacks: Object.keys(setbacks).length ? setbacks : null, entrance: $('pentr').value, stairs: $('pstairs').value,
    lawn: $('plawn').value, omit, guestBath: $('pgbath').value,
    storeys: floors(), upBeds: +$('pup').value, upBaths: +$('pupbaths').value, terrace: $('pterr').value, upDrawing: $('pupdraw').value === 'yes', upOver: $('pupover').value === 'yes' };
}
const GROUND = ['roofBed','wideBay','fullWidth','unit','extra','priority','openLiving', 'openKitchen', 'beds', 'baths', 'focus', 'porch', 'cars', 'family', 'setbacks', 'entrance', 'stairs', 'lawn', 'omit', 'storeys', 'guestBath'];
const FIRST = ['upBeds', 'upBaths', 'terrace', 'upDrawing', 'upOver'];
const same = (a, b, keys) => keys.every((k) => JSON.stringify(a[k]) === JSON.stringify(b[k]));

$('gen').onclick = async () => {
  for (const id of ['pwu','pdu']) {
    const input = $(id);
    if (!(input.valueAsNumber > 0)) {
      $('formerr').textContent = id === 'pwu' ? 'Enter the width along the road.' : 'Enter the depth from the road to the back.';
      $('formerr').hidden = false;
      input.focus();
      return;
    }
  }
  S.plot = readPlot();
  const problem = validateRequest();
  $('formerr').hidden = !problem;
  $('formerr').textContent = localize(problem);
  if (problem) return;
  const clash = openConflict();
  if (clash) { $('formerr').hidden = false; $('formerr').textContent = localize('One thing first: ' + clash.text + ' Pick an answer in "Your house" above.'); $('advice').scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }
  S.porchBase = {};
  S.prefs = readPrefs();
  S.site.extra=S.prefs.extra;
  S.beds = S.prefs.beds;
  S.site.cars = Math.max(1, S.prefs.cars); S.site.carsAsked = S.prefs.cars; S.site.openKitchen = S.prefs.openKitchen;                       // how many cars the 3D scene parks
  S.style=null; S.seen = new Set(); S.upperLayouts = []; S.up = null;
  $('uerr').hidden = true;
  await generate(false);
};
$('regen').onclick = () => {
  const now = readPrefs(), changed = !same(now, S.prefs, GROUND);
  if (changed) {                                                  // a changed request is drafted afresh for the ground floor; the first floor is drafted again when this one is chosen
    Object.assign(S.prefs, Object.fromEntries(GROUND.map((k) => [k, now[k]])));
    S.site.cars = Math.max(1, S.prefs.cars); S.site.carsAsked = S.prefs.cars;
    S.site.openKitchen = S.prefs.openKitchen;
    S.site.extra=S.prefs.extra; S.beds = S.prefs.beds; S.seen = new Set(); S.upperLayouts = []; S.up = null; $('uerr').hidden = true;
  }
  S.porchBase = {};
  generate(!changed, 'regen');
};
/** The redraft buttons say what they will do: the same request again, or the changes just made. */
function hint() {
  if (!S.prefs) return;
  const g = !same(readPrefs(), S.prefs, GROUND), u = !same(readPrefs(), S.prefs, FIRST);
  $('regen').textContent = g ? 'Redraft with my changes' : 'Regenerate layouts';
  $('regen').classList.toggle('primary', g);
  $('regenhint').textContent = g ? 'Your changes are not applied yet.' : 'Not what you had in mind? Draft three new ones.';
  $('uregen').textContent = u ? 'Redraft with my changes' : 'Regenerate first floors';
  $('uregen').classList.toggle('primary', u);
  $('uregenhint').textContent = u ? 'Your changes are not applied yet.' : 'Not what you had in mind? Draft three new ones.';
}
document.addEventListener('change', () => queueMicrotask(hint));
document.addEventListener('click', () => queueMicrotask(hint));
mountFloorForm($('gformhost'), 'ground');
mountFloorForm($('uformhost'), 'first');

// ---------- step 2 ----------
const upKeyOf = (L) => JSON.stringify(boxAndStairs(L.rects)) + (S.prefs && S.prefs.upOver ? 'over' : '');
const terraceTag = (L) => { const t = terraceArea(L.rects); return t >= 40 ? `terrace ${fmtArea(t)}` : 'no terrace'; };
/** The card of a ground-floor layout: with its first floor beside it once that is drafted. */
const narrowPlans=matchMedia('(max-width: 800px)');
let planLevel='both';
narrowPlans.onchange=()=>{
  if(!S.sel) return;
  planLevel=narrowPlans.matches?'ground':'both';
  $('compareFurniture').onchange();
  syncPreview();
};
function layoutCard(L) {
  const U=L.uppers?.[L.upPick??0];
  if(U) applyExtra(L,U,S.prefs.extra);
  const opts={furniture:$('compareFurniture').checked,openStair:!!U && hasOpenStair(L,U),
    maxW:350,maxH:470,landscape:!narrowPlans.matches};
  const sheet=(floor,title)=>{
    const baths=floor.rooms.filter(r=>r.type.endsWith('bath')).length;
    const swap=floor===U && L.uppers.length>1 ? `<button class="upperSwap" type="button" aria-label="Next first floor">Option ${(L.upPick??0)+1}/${L.uppers.length} →</button>`:'';
    return `<figure><figcaption>${title} · ${floor.beds} bed${floor.beds===1?'':'s'} · ${baths} bath${baths===1?'':'s'} ${swap}</figcaption>${planSVG(floor,opts)}</figure>`;
  };
  const roof=roofRoom(U);
  return sheet(L,'Ground')+(U?sheet(U,'First'):'')+(roof?sheet(roof,'Roof'):'');
}
$('layouts').onclick=e=>{
  if(!e.target.closest('.upperSwap')) return;
  const g=S.sel;
  g.upPick=((g.upPick??0)+1)%g.uppers.length;
  S.up=null;
  const card=$('layouts').children[S.layouts.indexOf(g)];
  card.innerHTML=layoutCard(g);
  syncPreview();
  card.querySelector('.upperSwap')?.focus({preventScroll:true});
};
function syncPreview(){
  const L=S.sel;
  if(!L) return;
  const U=L.uppers?.[L.upPick??0];
  $('roofTab').hidden=!roofRoom(U);
  if($('roofTab').hidden && planLevel==='roof') planLevel='ground';
  $('layouts').dataset.level=U?planLevel:'ground';
  $('planFloors').hidden=!U;
  $('editFirst').hidden=S.prefs.storeys!==2;
  $('usePair').textContent=!U && S.prefs.storeys===2?'Draft first floor':'Elevations →';
  for(const b of $('planFloors').children){
    b.classList.toggle('on',b.dataset.level===planLevel);
    b.setAttribute('aria-pressed',b.dataset.level===planLevel);
  }
  for(const [i,b] of [...$('planChoices').children].entries()){
    const active=S.layouts[i]===L;
    b.classList.toggle('on',active);
    b.setAttribute('aria-pressed',active);
  }
  const warnings=[L,U].filter(Boolean).flatMap(f=>f.checks.filter(c=>c.level!=='ok'));
  const changed=S.note || L.upNote || warnings.length;
  const galleryNote=S.prefs.extra==='atrium' && U ? (U.gallery?'Double-height lounge':'Insufficient clearance for double height'):'';

  $('planInfo').textContent=L.plan.linked?'⚠ Coverage':changed?'⚠ Review':'Details';
  $('planInfo').title=changed?[S.note,L.upNote,...warnings.map(c=>c.title)].filter(Boolean).join(' · '):'Areas and checks';
  $('planInfo').classList.toggle('flag',!!changed);
  $('s2sub').textContent=localize([galleryNote,S.note,L.upNote].filter(Boolean).join(' '));
  $('planSummary').textContent=[L.tag,L.review.summary,U&&terraceTag(U),...warnings.map(c=>c.title+' — '+c.detail)].filter(Boolean).join(' · ');
}
$('compareFurniture').onchange=()=>{
  S.layouts.forEach((L,i)=>{ $('layouts').children[i].innerHTML=layoutCard(L); });
};
for(const b of $('planFloors').children) b.onclick=()=>{planLevel=b.dataset.level;syncPreview();};
$('zoomPlan').onclick=()=>{
  const host=$('planZoom').querySelector('div');
  host.replaceChildren(...[...$('layouts').querySelectorAll('.sel figure')].filter(f=>f.offsetWidth).map(f=>f.cloneNode(true)));
  $('planZoom').showModal();
  $('planZoom').scrollTop=0;
};
$('closeZoom').onclick=()=>$('planZoom').close();
function openPanel(editing){
  $('panelTitle').textContent=editing?'Edit ground floor':'Plan details';
  $('planNotes').hidden=editing;
  $('editor').hidden=!editing;
  $('planPanel').querySelector('.stack').hidden=editing;
  $('planPanel').showModal();
  $('planPanel').scrollTop=0;
  if(editing) window.dispatchEvent(new Event('resize'));
}
$('closePanel').onclick=()=>$('planPanel').close();
$('planInfo').onclick=()=>openPanel(false);
function renderLayouts() {
  if($('planPanel').open) $('planPanel').close();
  $('regenform').open=false;
  planLevel=narrowPlans.matches?'ground':'both';
  $('planChoices').replaceChildren();
  $('layouts').replaceChildren();
  editor?.destroy(); editor=null; editIdx=-1; editState.clear();
  S.layouts.forEach((L,i)=>{
    const el=document.createElement('div');
    el.className='sheets';
    el.innerHTML=layoutCard(L);
    $('layouts').appendChild(el);
    const b=document.createElement('button');
    b.textContent='Plan '+String.fromCharCode(65+i);
    b.onclick=()=>select(L.id);
    $('planChoices').appendChild(b);
  });
  $('planChoices').hidden=S.layouts.length<2;
  if(S.layouts.length) select(S.layouts[0].id);
}
let editor = null, editIdx = -1;
const editState = new Map();                                    // per layout: { original, history }, kept while switching layouts
function showChecks() {
  $('chkscore').textContent = `(${S.sel.score}/${S.sel.checks.length})`;
  $('checks').innerHTML = S.sel.checks.map((c) =>
    `<li><span class="ico ${c.level}">${c.level === 'ok' ? '&#10003;' : '&#9888;'}</span><div><b>${localize(c.title)}</b><span>${localize(c.detail)}</span></div></li>`).join('');
  $('areas').innerHTML = areaTable([['Ground floor', S.sel]]);
}
function select(id) {
  const idx = S.layouts.findIndex((l) => l.id === id);
  S.sel = S.layouts[idx];
  S.up = null;
  [...$('layouts').children].forEach((c, i) => c.classList.toggle('sel', i === idx));
  showChecks();
  $('to3').disabled = false;
  if (S.prefs.storeys === 2) $('to3').textContent = S.sel.uppers ? 'Review first floor' : 'Draft first floor';
  if (editor && editIdx === idx) return;                         // clicking the layout being edited: keep the editor as it is
  // editor: dragging a wall edits the plan; the rule check, cost, card and 3D all use the edited layout

  editor?.destroy();
  $('editor').hidden = false;
  editIdx = idx;
  const card = $('layouts').children[idx];
  if (!editState.has(S.sel.id)) editState.set(S.sel.id, {});
  editor = mountEditor($('edhost'), S.sel, {
    undoBtn: $('edundo'), resetBtn: $('edreset'), furnBtn: $('edfurn'), state: editState.get(S.sel.id),
    rebuild: (plan) => {
      const checks = plan.tree ? treeCheck(plan, plan.beds) : check(plan, plan.beds);
      const L = planToLayout({ text: plan.tree ? treeSerialize(plan) : serialize(plan), plan, checks, score: score(checks) }, idx);
      L.id=S.layouts[idx].id; L.label=S.layouts[idx].label;
      const fam = S.layouts[idx].family;
      L.family = fam;
      const was = S.layouts[idx];
      if (was.upKey && upKeyOf(L) === was.upKey) Object.assign(L, { uppers: was.uppers, upNote: was.upNote, upKey: was.upKey, upPick: was.upPick, upTerrace: was.upTerrace });
      L.tag = (FAMILY[fam] || 'Naqsha model') + (JSON.stringify(plan) !== JSON.stringify(editState.get(L.id).original) ? ', edited' : '');
      return L;
    },
    onChange: (L, live) => {
      S.layouts[idx] = S.sel = L;
      showChecks();
      if (S.prefs.storeys===2) $('to3').textContent=L.uppers ? 'Review first floor' : 'Draft first floor';
      if (live) return;                                          // the card thumbnail is redrawn when the drag ends
      card.innerHTML = layoutCard(L, idx); syncPreview();
    },
  });
  $('pairActions').hidden=false;
  $('editFirst').hidden=S.prefs.storeys!==2;
  syncPreview();
}
$('editGround').onclick=()=>openPanel(true);
$('editFirst').onclick=()=>$('to3').click();
$('usePair').onclick=()=>{
  const L=S.sel;
  if(!L) return;
  if(S.prefs.storeys===2){
    if(!L.uppers || L.upKey!==upKeyOf(L) || L.upTerrace!==S.prefs.terrace) return $('to3').click();
    S.upperLayouts=L.uppers.slice();
    S.up=S.upperLayouts[L.upPick??0];
    applyExtra(L,S.up,S.prefs.extra);
  } else S.up=null;
  renderStyles(); show(3);
};
$('to3').onclick = async () => {
  if (S.prefs.storeys !== 2) { renderStyles(); show(3); return; }
  S.seenUp = new Set();
  const L = S.sel;
  if (L.uppers && L.upKey === upKeyOf(L) && L.upTerrace === S.prefs.terrace) {      // the first floors drafted with the houses still fit
    L.uppers.forEach(u=>applyExtra(L,u,S.prefs.extra)); S.upperLayouts = L.uppers.slice(); S.up = null; S.upNote = L.upNote || '';
    S.upperLayouts.forEach((u) => S.seenUp.add(u.text));
    upEditor?.destroy(); upEditor = null; upIdx = -1; upEditState.clear(); $('ueditor').hidden = true;
    renderUpper();
    show(2.5);
    selectUpper(Math.min(L.upPick ?? 0, S.upperLayouts.length - 1));
    return;
  }
  S.upperLayouts = [];
  await draftUpper(false);
};

// ---------- the first floor of a two-storey house: drafted by the model over the chosen ground floor ----------
/** Plot, covered area and coverage (against the indicative limit for the plot size), for one or two floors. */
function areaTable(floors) {
  const L0 = floors[0][1], plot = L0.plot.w * L0.plot.d, rule = L0.rule;
  const f = (v) => Math.round(v).toLocaleString();
  const rows = [['Plot', `${fmtArea(plot)} (${(plot / MARLA).toFixed(1)} marla)`]];
  let total = 0;
  for (const [name, L] of floors) { if (!L) continue; rows.push([`${name} covered`, fmtArea(L.covered)]); total += L.covered; }
  const cov = (L0.covered / plot) * 100;
  rows.push(['Ground coverage', `${cov.toFixed(0)}% <small>(limit about ${rule.cover}%)</small>`]);
  if (floors.length > 1 && floors[1][1]) rows.push(['Built area, both floors', fmtArea(total)]);
  const beds = floors.reduce((a, [, L]) => a + (L ? L.beds : 0), 0), baths = floors.reduce((a, [, L]) => a + (L ? L.rooms.filter((r) => r.parent).length : 0), 0);
  rows.push(['Bedrooms, washrooms', `${beds}, ${baths}`]);
  return '<table>' + rows.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('') + '</table><p class="fine">Setbacks and coverage limits are indicative; confirm with your development authority.</p>';
}
/** First floors over a ground floor, stepping down to fewer upstairs bedrooms or washrooms when the plan does not fit. */
async function upperFor(ground, { regen, quick = false, retry = false }, onStatus) {
  const { upBeds, upBaths, terrace, upDrawing } = S.prefs;
  const tries = [[upBeds, upBaths, '']];
  if (upBaths > upBeds) tries.push([upBeds, upBeds, `${upBaths} washrooms upstairs do not fit with this ground floor, so these have ${upBeds}, one attached to each bedroom.`]);
  for (let b = upBeds - 1; b >= 1; b--) tries.push([b, b, `${upBeds} bedrooms do not fit upstairs over this ground floor, so these have ${b}.`]);
  let shownPct = 0;                                             // the percentage never goes back when a step-down starts drafting again
  const status = (m) => {
    const q = /\((\d+)%\)/.exec(String(m));
    if (!q) { onStatus(m); return; }
    shownPct = Math.max(shownPct, +q[1]);
    onStatus(String(m).replace(q[0], `(${shownPct}%)`));
  };
  for (const [beds, baths, msg] of quick ? tries.slice(0, 1) : tries) {                // quick: the houses are drafted without the step-downs
    const layouts = await upperLayouts(ground, { beds, baths, terrace, upDrawing, upOver: S.prefs.upOver, upOmit: S.prefs.omit.filter(k=>['store','study'].includes(k)) }, status,
      { exclude: regen ? S.seenUp : new Set(), temperature: regen || retry ? 0.95 : 0.8, n: regen || retry ? 18 : 12, quick });
    layouts.forEach(u=>applyExtra(ground,u,S.prefs.extra));
    if (layouts.length) return { layouts, note: [msg, layouts.note].filter(Boolean).join(' ') };
    if (regen) break;                                            // Regenerate keeps the request; only the first try relaxes it
  }
  return { layouts: [], note: '' };
}
// Only complete houses enter the two-floor comparison.
async function withUppers(layouts, btn) {
  const pairs=[];
  for (let i = 0; i < layouts.length; i++) {
    const L = layouts[i];
    btn.textContent = `First floor ${i + 1} of ${layouts.length}...`;
    let r = { layouts: [], note: '' };
    try { r = await upperFor(L, { regen: false, quick: true }, (m) => (btn.textContent = `First floor ${i + 1} of ${layouts.length}: ${m}`)); } catch (err) { console.warn('first floor failed', err); }
    if (!r.layouts.length) {
      try { r=await upperFor(L,{regen:false,retry:true},()=>{}); }
      catch(err){console.warn('Upper retry failed',err);}
    }
    if (!r.layouts.length) continue;
    Object.assign(L, { uppers: r.layouts, upNote: r.note, upKey: upKeyOf(L), upTerrace: S.prefs.terrace });
    L.upPick=L.plan.unit ? L.plan.scheme % r.layouts.length : L.plan.familyCourt ? pairs.length % r.layouts.length : 0;
    pairs.push(L);
  }
  return pairs;
}
async function draftUpper(regen, btnId) {
  const btn = $(btnId || (regen ? 'uregen' : 'to3')), label = btn.textContent;
  btn.disabled = true;
  $('uerr').hidden = true;
  let layouts = [], note = '';
  try {
    ({ layouts, note } = await upperFor(S.sel, { regen }, (m) => (btn.textContent = m)));
    if (!layouts.length && !regen) ({ layouts, note } = await upperFor(S.sel, { regen, retry: true }, (m) => (btn.textContent = m)));     // the model draws at random: one more go, a little looser, before giving up
  } catch (err) {
    console.warn('Naqsha model could not draft the first floor.', err);
  }
  btn.disabled = false;
  btn.textContent = label;
  hint();
  if (!layouts.length) {
    $('uerr').textContent = regen ? 'No new first floor passed the checks this time. Press Regenerate again.'
      : 'The model could not draft a first floor over this ground floor. Pick another ground floor or press Regenerate layouts.';
    $('uerr').hidden = false;
    return;
  }
  layouts.forEach((L) => S.seenUp.add(L.text));
  S.upperLayouts = layouts; S.up = null; S.upNote = note;
  Object.assign(S.sel, { uppers: layouts.slice(), upNote: note, upKey: upKeyOf(S.sel), upTerrace: S.prefs.terrace, upPick: 0 });
  upEditor?.destroy(); upEditor = null; upIdx = -1; upEditState.clear(); $('ueditor').hidden = true;
  renderUpper();
  show(2.5);
}
const upEditState = new Map();
let upEditor = null, upIdx = -1;
const upCard = (L) => `${planSVG(L,{openStair:hasOpenStair(S.sel,L)})}${hasOpenStair(S.sel,L)?'<p>Outside stairs → front terrace → family lounge</p>':''}<h4>${L.label}${L.tag === 'First floor, edited' ? ', edited' : ''}</h4><p>${L.beds} bedroom${L.beds === 1 ? '' : 's'}, ${fmtArea(L.covered)} covered, ${terraceTag(L)}</p><span class="badge ${L.checks.length - L.score ? 'w' : ''}">${L.score}/${L.checks.length} checks passed</span>`;
function showUpperChecks() {
  const L = S.up;
  $('uchkscore').textContent = `(${L.score}/${L.checks.length})`;
  $('uchecks').innerHTML = L.checks.map((c) => `<li><span class="ico ${c.level}">${c.level === 'ok' ? '&#10003;' : '&#9888;'}</span><div><b>${localize(c.title)}</b><span>${localize(c.detail)}</span></div></li>`).join('');
  $('uareas').innerHTML = areaTable([['Ground floor', S.sel], ['First floor', L]]);
  drawPair();
}
/** Pick a first floor and open it in the editor (drag walls; the stairs stay where the stairs below are). */
function selectUpper(idx) {
  S.up = S.upperLayouts[idx];
  const host = $('ulayouts');
  [...host.children].forEach((c, i) => c.classList.toggle('sel', i === idx));
  S.sel.upPick = idx;
  const card=$('layouts').children[S.layouts.indexOf(S.sel)];
  if(card) card.innerHTML=layoutCard(S.sel,S.layouts.indexOf(S.sel));
  showUpperChecks();
  $('uto3').disabled = false;
  if (upEditor && upIdx === idx) return;
  upEditor?.destroy();
  upIdx = idx;
  $('ueditor').hidden = false;
  if (!upEditState.has(S.up.id)) upEditState.set(S.up.id, {});
  upEditor = mountEditor($('uedhost'), S.up, {
    undoBtn: $('uedundo'), resetBtn: $('uedreset'), furnBtn: $('uedfurn'), state: upEditState.get(S.up.id),
    accept: (plan) => !treeCheck(plan, plan.beds).some((c) => c.level === 'err'),
    rebuild: (plan) => {
      const checks = treeCheck(plan, plan.beds);
      const L = planToLayout({ text: treeSerialize(plan), plan, checks, score: score(checks) }, idx);
      if (JSON.stringify(plan) !== JSON.stringify(upEditState.get(L.id).original)) L.tag = 'First floor, edited';
      return L;
    },
    onChange: (L, live) => {
      applyExtra(S.sel,L,S.prefs.extra);
      S.upperLayouts[idx] = S.up = L;
      if (S.sel.uppers) S.sel.uppers[idx] = L;
      showUpperChecks();
      if (!live) {
        host.children[idx].innerHTML=upCard(L);
        const i=S.layouts.indexOf(S.sel);
        if(i>=0) $('layouts').children[i].innerHTML=layoutCard(S.sel,i);
      }
    },
  });
}
/** Both floors side by side: the chosen ground floor and the first floor being picked. */
function drawPair(host = $('pair')) {
  const half = (title, L) => `<figure><figcaption>${title}</figcaption>${L ? planSVG(L, { maxW: 420, maxH: 520, furniture: true }) : '<p class="fine">Pick a first floor below.</p>'}</figure>`;
  host.innerHTML = half('Ground floor', S.sel) + half('First floor', S.up);
}
function renderUpper() {
  $('usub').textContent = localize(`Stairs align with the ground floor.${S.upNote ? ` ${S.upNote}` : ''}`);
  refreshForms(); hint();
  const host = $('ulayouts');
  host.innerHTML = '';
  S.upperLayouts.forEach((L, i) => {
    const warn = L.checks.length - L.score;
    const el = document.createElement('button');
    el.className = 'opt';
    el.innerHTML = upCard(L);
    el.onclick = () => selectUpper(i);
    host.appendChild(el);
  });
  $('uto3').disabled = true;
  drawPair();
  $('uchecks').innerHTML = '<li><span></span><span>Select a first floor to see its rule check and the areas of both floors.</span></li>';
  $('uareas').innerHTML = ''; $('uchkscore').textContent = '';
}
$('uregen').onclick = () => {
  const now = readPrefs(), changed = !same(now, S.prefs, FIRST);
  Object.assign(S.prefs, Object.fromEntries(FIRST.map((k) => [k, now[k]])));
  if (changed) S.seenUp = new Set();                               // a new request: the first floors are not "different from the ones shown"
  draftUpper(!changed, 'uregen');
};
$('uto3').onclick = () => { renderStyles(); show(3); };

// ---------- step 3 ----------
// colours a Pakistani house is commonly finished in; null keeps the style's own colour
const WALLS = [[null, 'Style colour'], ['#f3f1ec', 'White'], ['#eadfca', 'Cream'], ['#e2cfa9', 'Sand'], ['#cfcfca', 'Light grey'], ['#c9d1bf', 'Sage'], ['#d9a98a', 'Terracotta'], ['#f4e7b8', 'Soft yellow'], ['#f3cfb3', 'Peach'], ['#d8b3ae', 'Dusty rose'], ['#cfe0ea', 'Sky blue'], ['#a7a56a', 'Olive'], ['#b5553a', 'Brick red'], ['#4a4f54', 'Charcoal']];
const TRIMS = [[null, 'Style colour'], ['#2b2f33', 'Charcoal'], ['#fbf8f0', 'White'], ['#6b4a32', 'Walnut'], ['#8a8f93', 'Steel'], ['#a8744c', 'Teak'], ['#c49a4a', 'Brass'], ['#2f5d50', 'Deep green'], ['#8c2f2f', 'Brick red']];
const INTERIORS = [[null, 'Style colour'], ['#f8f6f1', 'Off-white'], ['#efe6d6', 'Warm beige'], ['#e3e8e4', 'Mint grey'], ['#ece2dc', 'Blush'], ['#e8eef3', 'Pale blue'], ['#f1ecc9', 'Pale yellow'], ['#dfe6d3', 'Pale green'], ['#d9d4cf', 'Stone grey']];
const WALLC = [[null, 'Same as the house'], ['#f3f1ec', 'White'], ['#eadfca', 'Cream'], ['#d9a98a', 'Terracotta'], ['#9aa59a', 'Sage grey'], ['#6b6f73', 'Slate'], ['#b8956a', 'Sand stone'], ['#c5c9cc', 'Light grey'], ['#8a4a3a', 'Brick red'], ['#3f4448', 'Charcoal']];
const FLOORS_L = [[null, 'Style floor'], ['marble', 'White marble'], ['marble-warm', 'Warm marble'], ['terracotta', 'Terracotta'], ['wood', 'Light wood'], ['wood-dark', 'Dark wood']];
const FLOORS_B = [[null, 'Style floor'], ['wood', 'Light wood'], ['wood-dark', 'Dark wood'], ['marble', 'White marble'], ['marble-warm', 'Warm marble'], ['terracotta', 'Terracotta']];
const ACCENTS = [[null, 'Style colour'], ['#a8744c', 'Teak'], ['#6b4a32', 'Walnut'], ['#2f5d50', 'Deep green'], ['#8c2f2f', 'Brick red'], ['#c49a4a', 'Brass'], ['#2b2f33', 'Charcoal'], ['#4a6a8a', 'Slate blue'], ['#e8e2d4', 'Ivory'], ['#7a3b3b', 'Maroon']];
S.colors = { wall: null, trim: null, accent: null };
S.site = { ...SITE_DEFAULT };
// what a floor material looks like in its swatch (the swatch colour is a CSS colour; a floor is named by its material)
const FLOOR_LOOK = { marble: '#ece9e2', 'marble-warm': '#e8dcc4', terracotta: '#c9774c', wood: '#c99b62', 'wood-dark': '#6b4529' };
function swatches(host, list, cur, onPick, look = null) {
  const custom = !look;                                              // colours get a wheel for any other colour; floors are materials
  const inList = list.some(([c]) => c === cur);
  host.innerHTML = list.map(([c, name]) => `<button type="button" role="radio" aria-checked="${c === cur}" title="${name}" aria-label="${name}" data-c="${c || ''}" class="swatch${c ? '' : ' auto'}"${c ? ` style="--c:${(look && look[c]) || c}"` : ''}></button>`).join('')
    + (custom ? `<button type="button" role="radio" aria-checked="${!!cur && !inList}" title="Pick any colour" aria-label="Pick any colour" class="swatch custom${cur && !inList ? ' picked' : ''}"${cur && !inList ? ` style="--c:${cur}"` : ''}></button>` : '');
  host.querySelectorAll('button:not(.custom)').forEach((b) => (b.onclick = () => {
    closeWheel();
    host.querySelectorAll('button').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
    onPick(b.dataset.c || null);
  }));
  const cb = host.querySelector('.custom');
  if (cb) cb.onclick = () => pickColor(cb, cb.style.getPropertyValue('--c') || cur || list.find(([c]) => c)?.[0], (hex) => {
    host.querySelectorAll('button').forEach((x) => x.setAttribute('aria-checked', String(x === cb)));
    cb.classList.add('picked'); cb.style.setProperty('--c', hex);
    onPick(hex);
  });
}
// Render only nearby cards, one per paint. Discard queued work when settings change.
let previews, previewTimer;
function featureFront(img) {
  if(!img || img.dataset.style!==S.style || !img.width || img.parentElement.classList.contains('loading')) return;
  const canvas=$('frontLarge');
  canvas.width=img.width; canvas.height=img.height;
  canvas.getContext('2d').drawImage(img,0,0);
  const name=STYLES[S.style].name;
  canvas.setAttribute('aria-label',name+' elevation');
  $('frontName').textContent=name+' · '+STYLES[S.style].blurb;
  $('frontFocus').hidden=false;
  $('finishOptions').hidden=false;
}
function drawStyleCards() {
  previews?.disconnect();
  clearTimeout(previewTimer);
  const pending = new Set();
  $('frontFocus').hidden=true;
  const observer = previews = new IntersectionObserver(entries => {
    if (observer !== previews) return;
    for (const entry of entries) {
      if (entry.isIntersecting) pending.add(entry.target);
      else if(entry.target.dataset.style!==S.style) pending.delete(entry.target);
    }
    schedule();
  }, { rootMargin: '100px' });
  function schedule() {
    clearTimeout(previewTimer);
    if (!pending.size || !$('viewer').hidden) return;
    previewTimer = setTimeout(() => requestAnimationFrame(async () => {
      if (observer !== previews || !$('viewer').hidden || !pending.size || $('s3').hidden) return;
      const img = [...pending].find(i => i.dataset.style === S.style) || pending.values().next().value;
      pending.delete(img);
      observer.unobserve(img);
      const width = Math.min(900, Math.max(img.dataset.style===S.style?840:576, Math.ceil(img.clientWidth * devicePixelRatio / 3) * 3));
      try {
        const { renderFront } = await load3D();
        if (observer !== previews) return;
        delete img.parentElement.dataset.error;
        renderFront(S.sel, img.dataset.style, S.up, { canvas: img, colors: S.colors, width, height: width * 2 / 3, site: S.site, view: $('fview').value });
      } catch (err) {
        img.width = 0;
        img.parentElement.dataset.error = 'Preview unavailable. Check WebGL support.';
        console.warn('Could not render the front of the house.', err);
      }
      img.parentElement?.classList.remove('loading');
      featureFront(img);
      schedule();
    }), 65);
  }
  for (const img of $('styles').querySelectorAll('.shot')) {
    img.parentElement.classList.add('loading');
    observer.observe(img);
    if(img.dataset.style===S.style) pending.add(img);
  }
  previews.resume = schedule;
}
// the colour rows of step 3; a colour taken from the visitor's photo is added to the row it belongs to
function drawSwatches() {
  const withPhoto = (list, key) => (S.inspo && S.inspo[key] ? [...list, [S.inspo[key], 'From your photo']] : list);
  swatches($('swwall'), withPhoto(WALLS, 'wall'), S.colors.wall, (c) => { S.colors.wall = c; drawStyleCards(); });
  swatches($('swtrim'), withPhoto(TRIMS, 'trim'), S.colors.trim, (c) => { S.colors.trim = c; drawStyleCards(); });
  swatches($('swacc'), withPhoto(ACCENTS, 'accent'), S.colors.accent, (c) => { S.colors.accent = c; drawStyleCards(); });
}

/** A changed copy of the chosen layout: the plan is checked again and the layout drawn from it. */
function relayout(plan, idx) {
  const checks = plan.tree ? treeCheck(plan, plan.beds) : check(plan, plan.beds);
  return planToLayout({ text: plan.tree ? treeSerialize(plan) : serialize(plan), plan, checks, score: score(checks) }, idx);
}

for (const id of LOOK_IDS) $('flook').add(new Option(LOOKS[id].name, id));
$('flook').onchange = () => { S.look = $('flook').value; };
$('fview').onchange = drawStyleCards;
$('jumpDesign').onchange = () => {
  const key=$('jumpDesign').value;
  const target=key==='selected' ? $('styles').querySelector('.sel') || $('styles') : $(key);
  $('jumpDesign').value='';
  target?.scrollIntoView({block:'center'});
  target?.focus({preventScroll:true});
};
function bindFacade() {
  const set = (key, v) => { S.site[key] = v; drawStyleCards(); };
  $('fscreen').value = S.site.screen; $('fscreen').onchange = () => set('screen', $('fscreen').value);
  $('ffront').value = S.site.facade || 'auto'; $('ffront').onchange = () => set('facade', $('ffront').value);
  $('fnew').onclick = () => { S.site.facadeSeed = (S.site.facadeSeed || 0) + 1; $('ffront').value = 'gen'; set('facade', 'gen'); };      // every press draws another front from the generator
  $('fmumty').value = S.site.mumty; $('fmumty').onchange = () => set('mumty', $('fmumty').value);
  $('froof').disabled=!!roofRoom(S.up);
  $('froof').value = $('froof').disabled?'flat':S.site.roof; $('froof').onchange = () => set('roof', $('froof').value);
  $('fwin').value = S.site.windows; $('fwin').onchange = () => set('windows', $('fwin').value);
  $('fshut').value = S.site.shutters ? '1' : '0'; $('fshut').onchange = () => set('shutters', $('fshut').value === '1');
  $('fclad').value = S.site.cladding; $('fclad').onchange = () => set('cladding', $('fclad').value);
  const note = (t) => { $('fnote').textContent = t; };
  note('');
  // the car porch: the ground floor changes in that one part, the rest of the plan stays as it is
  const idx = S.layouts.findIndex((l) => l.id === S.sel.id);
  S.porchBase ||= {};
  const base = (S.porchBase[S.sel.id] ||= JSON.parse(JSON.stringify(S.sel.plan)));
  $('fporch').value = 'keep';
  $('fporch').onchange = () => {
    const mode = $('fporch').value;
    const next = mode === 'keep' ? JSON.parse(JSON.stringify(base)) : setPorch(base, mode);
    if (!next) { note(mode === 'yes' ? 'There is no lawn strip wide enough in front for a car porch on this layout.' : 'This layout has no car porch to remove.'); $('fporch').value = 'keep'; return; }
    const changed = relayout(next, idx);
    if (S.up && upKeyOf(changed)!==upKeyOf(S.sel)) {
      note('This porch would change the first-floor support. Return to the plan to revise both floors.');
      $('fporch').value='keep';
      return;
    }
    if (S.up) Object.assign(changed,{uppers:S.upperLayouts.slice(),upPick:S.sel.upPick,upKey:upKeyOf(changed),upTerrace:S.prefs.terrace});
    S.layouts[idx] = S.sel = changed;
    editor?.destroy();editor=null;editIdx=-1;editState.delete(changed.id);
    $('layouts').children[idx].innerHTML=layoutCard(changed,idx);
    note(mode === 'keep' ? '' : 'Only the car porch changed; the rooms are as they were.');
    drawStyleCards();
    if ($('pair3') && !$('pair3').hidden) drawPair($('pair3'));
  };
  // a balcony in front of the first floor (two floors only)
  const canBalcony = !!S.up && !!balconyRoom(S.up.rects);
  $('fbalcl').hidden = !canBalcony;
  $('fbalc').value = S.up && S.up.plan.balcony ? '1' : '0';
  $('fbalc').onchange = () => {
    const next = setBalcony(S.up.plan, $('fbalc').value === '1');
    const i2 = S.upperLayouts.findIndex((l) => l.id === S.up.id);
    const L2 = relayout(next, i2 < 0 ? 0 : i2);
    L2.tag = S.up.tag;
    applyExtra(S.sel,L2,S.prefs.extra);
    S.upperLayouts[i2 < 0 ? 0 : i2] = S.up = L2;
    S.sel.uppers=S.upperLayouts.slice();
    const cardIndex=S.layouts.indexOf(S.sel);
    if(cardIndex>=0) $('layouts').children[cardIndex].innerHTML=layoutCard(S.sel,cardIndex);
    note($('fbalc').value === '1' ? 'A balcony and its door were added in front of the first floor; the rooms are as they were.' : '');
    drawStyleCards();
    drawPair($('pair3'));
  };
  // a photo of a house the visitor likes: its colours and the closest style
  $('finsp').onchange = async () => {
    const f = $('finsp').files[0];
    $('finspout').textContent = 'Reading the picture...';
    const pal = await readInspiration(f);
    if (!pal) { $('finspout').textContent = 'That file is not a picture I can read. Try a JPG or PNG.'; return; }
    S.inspo = pal;
    S.colors.wall = pal.wall; S.colors.trim = pal.trim; if (pal.accent) S.colors.accent = pal.accent;
    drawSwatches();
    $('finspout').innerHTML = `<img class="inspo" src="${pal.url}" alt="Your picture" width="56" height="42"> Colours taken: walls <i class="dot" style="background:${pal.wall}"></i> trim <i class="dot" style="background:${pal.trim}"></i>${pal.accent ? ` accent <i class="dot" style="background:${pal.accent}"></i>` : ''}. Closest style: ${STYLES[pal.style].name}.`;
    drawStyleCards();
    const i = STYLE_IDS.indexOf(pal.style);
    if (i >= 0) $('styles').children[i].click();
  };
}
for(const [id,dir] of [['prevFront',-1],['nextFront',1]]) {
  $(id).onclick=()=>$('styles').scrollBy({left:dir*$('styles').clientWidth*0.9,behavior:'smooth'});
}
$('allFronts').onclick=()=>{
  const all=$('styles').classList.toggle('expandedGallery');
  $('allFronts').textContent=all?'Carousel':'View all';
  $('allFronts').setAttribute('aria-pressed',String(all));
  $('prevFront').disabled=$('nextFront').disabled=all;
};
function renderStyles() {
  $('finishOptions').hidden=true; $('finishOptions').open=false;
  $('s3back').dataset.go = '2';
  $('pair3').hidden = !S.up;
  if (S.up) drawPair($('pair3'));
  const host = $('styles');
  host.innerHTML = '';
  const preferred=S.style || S.wantStyle || STYLE_IDS[0];
  S.style = null; $('to4').disabled = true;
  $('designChoice').textContent = 'Select a design';
  STYLE_IDS.forEach((id) => {
    const st = STYLES[id];
    const el = document.createElement('button');
    el.className = 'opt style';
    el.innerHTML = `<span class="shotbox"><canvas class="shot" data-style="${id}" role="img" aria-label="Front of the house in the ${st.name} style"></canvas></span><h4>${st.name}</h4><p>${st.blurb}</p>`;
    el.onclick = () => {
      S.style = id;
      $('designChoice').textContent = st.name;
      $('frontFocus').hidden=true;
      featureFront(el.querySelector('canvas'));
      S.look = $('flook').value;
      [...host.children].forEach((c) => c.classList.toggle('sel', c === el));
      $('to4').disabled = false;
    };
    host.appendChild(el);
  });
  drawSwatches();
  bindFacade();
  swatches($('swwallc'), WALLC, S.site.wallColor, (c) => { S.site.wallColor = c; drawStyleCards(); });
  const siteSel = [['swallstyle', 'wall'], ['swallh', 'wallH', Number], ['sgate', 'gate'], ['sgatefinish', 'gateFinish'], ['sparking', 'parking'], ['scar', 'car'], ['scarc', 'carColor']];
  for (const [id, key, cast] of siteSel) { $(id).value = String(S.site[key]); $(id).onchange = () => { S.site[key] = cast ? cast($(id).value) : $(id).value; if (key === 'car' && S.site.car !== 'none') S.site.carsAsked ||= 1; if (key !== 'car' && key !== 'carColor') drawStyleCards(); }; }
  const target=host.children[Math.max(0,STYLE_IDS.indexOf(preferred))];
  target.click();
  drawStyleCards();
  requestAnimationFrame(()=>{host.scrollLeft=target.offsetLeft-host.firstElementChild.offsetLeft;});   // the style the visitor asked for in words
}

/** One sheet with the plan of every floor and the front of the house, saved as a PNG (nothing leaves the browser). */
function planSheet(styleId, renderFront) {
  const parts = [{ svg: planSVG(S.sel, { furniture: true }), cap: S.up ? 'Ground floor' : 'Floor plan' }];
  if (S.up) parts.push({ svg: planSVG(S.up, { furniture: true }), cap: 'First floor' });
  const roof=roofRoom(S.up);
  if(roof) parts.push({svg:planSVG(roof,{furniture:true}),cap:'Roof bedroom and mumty'});
  const front = renderFront(S.sel, styleId, S.up, { colors: S.colors, width: 1200, height: 800, site: S.site, view: $('fview').value });
  const size = (svg) => svg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/).slice(1).map(Number);
  const H = 520, gap = 30, top = 70;
  let x = gap, body = '';
  for (const p of parts) {
    const [vw, vh] = size(p.svg), w = (vw / vh) * H;
    body += p.svg.replace('<svg ', `<svg x="${x}" y="${top}" width="${w}" height="${H}" `)
      + `<text x="${x + w / 2}" y="${top + H + 24}" text-anchor="middle" font-size="15" fill="#3a2f2c">${p.cap}</text>`;
    x += w + gap;
  }
  const fw = H * 1.5;
  body += `<image x="${x}" y="${top}" width="${fw}" height="${H}" href="${front}" preserveAspectRatio="xMidYMid slice"/>`
    + `<text x="${x + fw / 2}" y="${top + H + 24}" text-anchor="middle" font-size="15" fill="#3a2f2c">Front of the house, ${STYLES[styleId].name}</text>`;
  x += fw + gap;
  const W = x;
  const t = localize(`${S.plot.w} x ${S.plot.d} ft plot, ${S.up ? 'two storeys' : 'single storey'}, ${S.sel.beds}${S.up ? ' + ' + S.up.beds : ''}${roof?' + 1 roof':''} bedrooms`);
  return { W, Ht: top + H + 50, svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${top + H + 50}" font-family="Geist, Arial, sans-serif">`
    + `<rect width="100%" height="100%" fill="#fbf8f1"/><text x="${gap}" y="34" font-size="22" font-weight="600" fill="#3a2f2c">Naqsha AI house plan</text>`
    + `<text x="${gap}" y="56" font-size="14" fill="#6b5f5a">${t}. Concept only, not a stamped drawing.</text>${body}</svg>` };
}
async function downloadSheet() {
  let sheet;
  try {
    const { renderFront } = await load3D();
    sheet = planSheet(S.style || STYLE_IDS[0], renderFront);
  } catch (error) {
    console.warn(error);
    $('designError').textContent = 'Could not export the elevation. Check your connection and WebGL support.';
    return;
  }
  const { W, Ht, svg } = sheet;
  const img = new Image();
  img.onload = () => {
    const c = document.createElement('canvas'), k = 2;
    c.width = W * k; c.height = Ht * k;
    const g = c.getContext('2d'); g.scale(k, k); g.drawImage(img, 0, 0);
    c.toBlob((b) => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(b); a.download = `naqsha-${S.plot.w}x${S.plot.d}-plan.png`; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    });
  };
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}
$('dl').onclick = downloadSheet;

// ---------- step 4 ----------
let music = null;
const VIEW_HINT = {
  walk: 'Drag to look. Scroll or W/A/S/D to move, Shift to run, Ctrl + scroll to widen the view. Doors open as you walk into them; press F (or click one) to close it.',
  follow: 'You are the visitor: W/A/S/D to walk, drag to turn the camera. Doors and the gate start shut: press F near one (or click it) to open or close it.',
  tour: 'A guided tour through every room. Press Stop tour (or pick another view) to take over.',
  doll: 'The whole home with the roof off. Drag to turn it, scroll to zoom in on what the pointer is on, right-drag to pan.',
  rise: 'The whole home, from above.',
  top: 'Drag one room label onto another to swap. Tap to visit.',
  street: 'The street view. Drag to look around the house.',
  showcase: 'The house turns slowly. Drag to take over.',
};
function openViewer({ createViewer, timeName }, preview = false, upper = S.up) {
  const style = preview ? S.wantStyle || 'lahore' : S.style;
  const look = (preview ? $('flook').value : S.look) || STYLES[style].look || lookFor(STYLES[style].family);
  $('viewer').hidden = false;
  document.body.style.overflow = 'hidden';
  $('vroofBed').hidden=true;
  $('vroofBed').textContent=roofRoom(upper)?'Roof bedroom':'Go to roof';
  $('vfloor').hidden = !upper; $('vfirst').hidden=!upper;
  $('vfloor').textContent = 'Go upstairs';
  $('vview').value = 'walk';
  $('vdoors').textContent = 'Open all doors';
  let doorsOpen = false, carNote = '';
  S.look = look;
  music ||= createMusic();
  const card = (info) => {
    $('tourcard').hidden = !info;
    if (!info) return;
    $('tcstep').textContent = `Room ${info.i} of ${info.n}`;
    $('tcname').textContent = info.name;
    $('tcsize').textContent = localize(`${info.w} x ${info.d} ft`) + `  ·  ${fmtArea(info.sqft)}`;
    $('tcpoint').textContent = info.point;
    $('tourcard').style.animation = 'none'; void $('tourcard').offsetWidth; $('tourcard').style.animation = '';
  };
  const moves=[];
  function swapRooms(floor,a,b){
    const current=floor?upper:S.sel;
    const undo=!a;
    const last=moves.at(-1);
    if(undo && last?.current!==current) return 'No move on this floor to undo';
    const idx=S.layouts.indexOf(S.sel);
    let next;
    if(undo) next=moves.pop().before;
    else {
      const i=a.rectIndex,j=b.rectIndex;
      if(leafAt(current.plan,i)?.t!==a.type || leafAt(current.plan,j)?.t!==b.type)
        return 'Use Edit plan for this room';
      const plan=swapLeaves(current.plan,i,j);
      if(!plan) return 'These rooms cannot swap';
      next=relayout(plan,idx);
      const errors=l=>l.checks.filter(c=>c.level==='err');
      const doubles=l=>l.furniture.filter(f=>/^bed(Queen|King)$/.test(f.k)).length;
      if(next.review.missed.length || next.review.through.length || next.review.invalidBath || next.review.cramped ||
         errors(next).some(c=>!errors(current).some(old=>old.title===c.title)) ||
         doubles(next)<doubles(current) || upKeyOf(current)!==upKeyOf(next) ||
         next.rooms.some(r=>!r.parent && !r.annex && !next.openings.some(o=>o.kind==='door' && (o.room===r.id||o.to===r.id)) && !['lounge','dining','kitchen','stairs'].includes(r.type)))
        return 'Try another room. Check access and bed space.';
      moves.push({current,before:{...current}});
    }
    const {id,label,family}=current;
    Object.assign(current,next,{id,label,family});
    if(upper) applyExtra(S.sel,upper,S.prefs.extra);
    if(floor){upEditor?.destroy();upEditor=null;upIdx=-1;upEditState.delete(id);}
    else {editor?.destroy();editor=null;editIdx=-1;editState.delete(id);}
    if($('layouts').children[idx]) $('layouts').children[idx].innerHTML=layoutCard(S.sel);
    return null;
  }
  S.viewer = createViewer($('vhost'), S.sel, style, {
    swapRooms:preview?null:swapRooms,
    onRoom: (n) => ($('hudroom').textContent = n),
    onCars: (c) => { carNote = c && c.want > c.inside + c.outside ? `Only ${c.inside + c.outside} of ${c.want} cars could be parked.` : c && c.outside ? `${c.inside} car${c.inside === 1 ? '' : 's'} inside the plot, ${c.outside} on the street outside the gate.` : ''; $('hudhint').textContent = (carNote ? carNote + ' ' : '') + (VIEW_HINT[S.viewer ? S.viewer.mode : 'walk'] || ''); },
    onFloor: (f) => ($('vfloor').textContent = f ? 'Go downstairs' : 'Go upstairs'),
    onTour: (on, finished) => {
      $('vtour').textContent = on ? 'Stop tour' : 'Start tour';
      $('vmusic').hidden = !on;
      if (on) { if (!music.muted) music.start(); } else { if (finished) setTimeout(() => { music.stop(); card(null); }, 6000); else { music.stop(); card(null); } }
    },
    onRoomStop: (info) => { $('hudroom').textContent = info.name; card(info); },
    onNearDoor: (d) => {
      const base = (carNote ? carNote + ' ' : '') + VIEW_HINT[S.viewer ? S.viewer.mode : 'walk'];
      $('hudhint').textContent = base;
      const show = !!(d && S.viewer && ['walk', 'follow'].includes(S.viewer.mode));
      $('doorprompt').hidden = !show;
      if (show) $('doorprompttxt').textContent = `${d.open ? 'Close' : 'Open'} ${d.label}`;
    },
    onMode: (mode, roof) => {
      $('walkpad').hidden = !['walk','follow'].includes(mode);
      $('vview').value = mode;
      $('vroof').textContent = roof ? 'Hide roof' : 'Show roof';
      $('vreset').hidden = !['walk', 'follow', 'tour'].includes(mode);
      $('vcutl').hidden = !(upper && ['doll', 'top', 'street', 'showcase'].includes(mode));
      $('vdoll').textContent = mode === 'doll' ? 'Walk inside' : 'Dollhouse';
      if (!['walk', 'follow'].includes(mode)) $('doorprompt').hidden = true;
      $('vdoors').hidden = !['walk', 'follow', 'tour'].includes(mode);
      $('hudhint').textContent = (carNote ? carNote + ' ' : '') + (VIEW_HINT[mode] || '');
    },
  }, upper, S.colors, S.site, { look: S.look, time: S.time ?? 0.36 });
  $('vpalette').hidden = true;
  card(null);
  $('vcolors').setAttribute('aria-expanded', 'false');
  const v = S.viewer;
  $('vroofBed').hidden=!v.hasRoofAccess;
  swatches($('vswwall'), WALLS.slice(1), S.colors.wall, (c) => v.setColors({ wall: c }));
  swatches($('vswint'), INTERIORS.slice(1), null, (c) => v.setColors({ interior: c }));
  swatches($('vswtrim'), TRIMS.slice(1), S.colors.trim, (c) => v.setColors({ trim: c }));
  swatches($('vswfl'), FLOORS_L.slice(1), S.site.floorLiving, (c) => c && v.setFloors({ living: c }), FLOOR_LOOK);
  swatches($('vswfb'), FLOORS_B.slice(1), S.site.floorBed, (c) => c && v.setFloors({ bed: c }), FLOOR_LOOK);
  swatches($('vswwc'), WALLC, S.site.wallColor, (c) => v.setSite({ wallColor: c }));
  for (const [id, key, cast] of [['vwall', 'wall'], ['vwallh', 'wallH', Number], ['vgate', 'gate'], ['vparking', 'parking'], ['vcar', 'car'], ['vcarc', 'carColor']]) {
    $(id).value = String(S.site[key]);
    $(id).onchange = () => { const val = cast ? cast($(id).value) : $(id).value; S.site[key] = val;
      if (key === 'car' && val !== 'none') S.site.carsAsked ||= 1;
      v.setSite({ [key]: val, carsAsked:S.site.carsAsked }); };
  }
  $('visit').replaceChildren(new Option('Choose a room',''));
  [S.sel,upper].forEach((lay,f) => {
    if (!lay) return;
    for (const room of lay.rooms.filter(r => !r.annex && r.type !== 'stairs')) {
      const parent = lay.rooms.find(q => q.id === room.parent);
      const label = (upper ? (f ? 'Up · ' : 'Ground · ') : '') + room.name + (parent ? ' · '+parent.name : '');
      $('visit').add(new Option(label, f+'|'+room.id));
    }
  });
  $('visit').onchange = () => {
    if (!$('visit').value) return;
    const [f,id] = $('visit').value.split('|');
    if (!v.visit(+f,id)) $('hudroom').textContent = 'No clear standing space here';
    $('visit').value = '';
    if ($('viewtools').getAttribute('aria-expanded') === 'true') $('viewtools').click();
  };
  $('veye').oninput = () => {
    $('eyeValue').textContent = $('veye').value + ' cm';
    v.setEye(+$('veye').value);
  };
  $('veye').oninput();
  $('vfov').value = v.fov;
  $('vfov').oninput = () => v.setFov(+$('vfov').value);
  $('vview').onchange = () => { const m = $('vview').value; if (m === 'tour') v.startTour(); else { if (v.touring) v.stopTour(); v.setMode(m); } };
  $('vtour').textContent = 'Start tour'; $('vmusic').hidden = true;
  $('vtour').onclick = () => (v.mode === 'tour' ? v.stopTour() : v.startTour());
  $('vdoll').onclick = () => { if (v.mode === 'tour') v.stopTour(); v.setMode(v.mode === 'doll' ? 'walk' : 'doll'); };
  $('vmusic').onclick = () => { const m = !music.muted; music.setMuted(m); if (!m) music.start(); $('vmusic').textContent = m ? 'Music off' : 'Music on'; $('vmusic').setAttribute('aria-pressed', String(!m)); };
  $('vmusic').textContent = music.muted ? 'Music off' : 'Music on';
  $('vlooks').innerHTML = LOOK_IDS.map((id) => `<button type="button" role="radio" data-look="${id}" aria-checked="${id === S.look}">${LOOKS[id].name}</button>`).join('');
  $('vlooks').onclick = (e) => { const b = e.target.closest('button[data-look]'); if (!b) return; S.look = b.dataset.look; $('flook').value = S.look; v.setLook(S.look); [...$('vlooks').children].forEach((c) => c.setAttribute('aria-checked', String(c === b))); };
  $('vtime').value = Math.round((S.time ?? 0.36) * 100); $('vtimename').textContent = timeName(S.time ?? 0.36);
  let lightFrame = 0;
  $('vtime').oninput = () => {
    S.time = +$('vtime').value / 100;
    $('vtimename').textContent = timeName(S.time);
    if (!lightFrame) lightFrame = requestAnimationFrame(() => {
      lightFrame = 0;
      if (S.viewer === v) v.setTime(S.time);
    });
  };
  $('vcut').value = 'all';
  $('vcut').onchange = () => v.setCutaway($('vcut').value);
  $('vdoors').onclick = () => { doorsOpen = !doorsOpen; v.setAllDoors(doorsOpen); $('vdoors').textContent = doorsOpen ? 'Close all doors' : 'Open all doors'; };
  $('doorprompt').onclick = () => v.toggleNearestDoor();
  if (preview) {
    if (upper) {
      $('vcut').value = $('su').hidden ? 'ground' : 'first';
      v.setCutaway($('vcut').value);
    }
    v.setMode('doll');
  }
}
for (const prefix of ['', 'u']) {
  const button = $(prefix+'preview');
  button.onclick = async () => {
    button.disabled = true;
    try {
      const api = await load3D();
      if ($(prefix ? 'su' : 's2').hidden || S.viewer) return;
      const upper = prefix ? S.up : S.sel.uppers?.[S.sel.upPick ?? 0];
      openViewer(api,true,upper || null);
    } catch (err) {
      console.warn(err);
      S.viewer?.dispose(); S.viewer = null;
      $('viewer').hidden = true;
      document.body.style.overflow = '';
      $(prefix+'roomInfo').textContent = '3D unavailable. Check WebGL support or continue with the plan.';
    } finally { button.disabled = false; }
  };
}
$('fullscreen').onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await $('viewer').requestFullscreen();
  } catch { $('hudroom').textContent = 'Full screen unavailable in this browser'; }
};
$('fullscreen').hidden = !document.fullscreenEnabled;
document.addEventListener('fullscreenchange', () => {
  $('fullscreen').textContent = document.fullscreenElement ? 'Windowed' : 'Full screen';
});
$('to4').onclick = async () => {
  $('to4').disabled = true;
  $('designError').textContent = '';
  try {
    const api = await load3D();
    if (!$('s3').hidden && !S.viewer) openViewer(api);
  } catch (error) {
    console.warn(error);
    S.viewer?.dispose();
    S.viewer = null;
    $('viewer').hidden = true;
    document.body.style.overflow = '';
    $('designError').textContent = 'Could not open the walkthrough. Check your connection and WebGL support.';
    previews?.resume();
  } finally {
    $('to4').disabled = !S.style;
  }
};
$('viewtools').onclick = () => {
  const open = $('viewtools').parentElement.classList.toggle('expanded');
  $('viewtools').setAttribute('aria-expanded',String(open));
  if (!open) {
    $('vpalette').hidden = true;
    $('vcolors').setAttribute('aria-expanded','false');
  }
};
$('morelooks').onclick = () => {
  const open = $('showbar').classList.toggle('expanded');
  $('morelooks').setAttribute('aria-expanded', String(open));
};
$('vcolors').onclick = () => { const p = $('vpalette'); p.hidden = !p.hidden; $('vcolors').setAttribute('aria-expanded', String(!p.hidden)); };
$('vroof').onclick = () => { const v = S.viewer; v.setRoof(!v.roofVisible); $('vroof').textContent = v.roofVisible ? 'Hide roof' : 'Show roof'; };
$('vreset').onclick = () => S.viewer.resetWalk();
$('vroofBed').onclick=()=>S.viewer.visitRoof();
$('vfloor').onclick = () => S.viewer.setFloor(S.viewer.floor ? 0 : 1);
function immersive(on) {
  $('viewer').classList.toggle('immersive',on);
  $('restoreTools').hidden = !on;
}
$('hideTools').onclick = () => immersive(true);
$('restoreTools').onclick = () => immersive(false);
$('vplans').onclick=()=>{
  S.wantStyle=S.style;
  $('vback').click(); show(2);
  if (!editor && S.sel) select(S.sel.id);
  openPanel(true);
};
$('vfirst').onclick=()=>{
  S.wantStyle=S.style;
  $('vback').click(); show(2); $('to3').click();
};
$('vback').onclick = () => {
  immersive(false);
  if (document.fullscreenElement === $('viewer')) document.exitFullscreen().catch(() => {});
  music?.stop();
  $('viewtools').parentElement.classList.remove('expanded');
  $('viewtools').setAttribute('aria-expanded','false');
  $('showbar').classList.remove('expanded');
  $('morelooks').setAttribute('aria-expanded','false');
  S.viewer.dispose(); S.viewer = null;
  $('viewer').hidden = true;
  document.body.style.overflow = '';
  if ($('s3').hidden) return;
  for (const [key, id] of [['wall','swallstyle'], ['wallH','swallh'], ['gate','sgate'], ['car','scar'], ['carColor','scarc']]) $(id).value = S.site[key];
  drawStyleCards();
};

applyUnit();
syncFloors();
show(1);

// hand-over from the landing page: ?q=10+marla+3+bed&w=35&d=65&baths=4&focus=lounge fills the form and generates straight away
const qs = new URLSearchParams(location.search);
if (qs.get('q')) {
  $('nl').value = qs.get('q');
  $('nl').dispatchEvent(new Event('input'));
  if (qs.get('w') && qs.get('d')) { $('pw').value = qs.get('w'); $('pd').value = qs.get('d'); readPlot(); }
  syncBaths(qs.get('baths') ? +qs.get('baths') : undefined);
  if (['balanced', 'bedrooms', 'lounge', 'kitchen'].includes(qs.get('focus'))) $('pfocus').value = qs.get('focus');
  if (qs.get('baths') || (qs.get('focus') && qs.get('focus') !== 'balanced')) $('prefs').open = true;
  $('gen').click();
}
renderAdvice();                                                   // the questions that apply before anything is typed

$('themebtn').addEventListener('click', () => {                    // light is the default; dark only when asked for
  const dark = document.documentElement.dataset.theme !== 'dark';
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  try { localStorage.setItem('naqsha-theme', dark ? 'dark' : 'light'); } catch { /* private window */ }
});
