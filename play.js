import { Jacket, $, $$, el, calm } from './jacket.js';

const start = { title: 'Weekend in Hampi', leave: '6 am', people: 2, items: [{ id: 'water', name: 'Water bottles', done: false }, { id: 'hats', name: 'Sun hats', done: false }], notes: 'Meet at teh bus stand.' };
const opts = { start, text: ['notes'], count: ['people'] }, TIMES = ['5 am', '6 am', '7 am'];
const BIN = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 3l14 14M17 3 3 17" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>';
let A, B, joined = false, ledger, sides = [];

/* ---- the word counter: knows nothing about how merging works ---- */
const wordsOf = doc => { const v = doc.value, out = [v.title, v.leave, v.notes, ...(v.items || []).map(x => x.name), ...doc.clashes().flatMap(c => c.others.map(o => typeof o.value === 'string' ? o.value : JSON.stringify(o.value)))]; return new Set(out.join(' ').toLowerCase().match(/[\p{L}\p{M}\p{N}'’]+/gu) || []); };
const note = (was, now) => { for (const w of now) if (!was.has(w)) { ledger.typed.add(w); ledger.wiped.delete(w); } for (const w of was) if (!now.has(w)) ledger.wiped.add(w); };
const inside = (a, b) => { let i = 0; for (const c of b) if (c === a[i]) i++; return i === a.length; };
function check() {
  const here = wordsOf(A), want = [...ledger.typed].filter(w => !ledger.wiped.has(w)), gone = want.filter(w => !here.has(w)), tangled = gone.filter(w => [...here].some(h => inside(w, h)));
  return { n: want.length, lost: gone.filter(w => !tangled.includes(w)), tangled };
}
function tally() {
  const s = $('#tally span'); s.className = '';
  if (!joined) { const n = [...ledger.typed].filter(w => !ledger.wiped.has(w)).length; s.textContent = n ? `${n} new ${n === 1 ? 'word' : 'words'}. Now zip` : 'Change both sides, then zip'; return; }
  const r = check();
  if (r.lost.length) { s.textContent = `Lost: ${r.lost.join(', ')}`; s.className = 'bad'; }
  else if (r.tangled.length) s.textContent = `You tangled “${r.tangled[0]}”. Every letter is still there`;
  else s.textContent = r.n ? `${r.n} new ${r.n === 1 ? 'word' : 'words'}, 0 lost` : 'Zipped. Type on either side';
}

/* ---- a phone ---- */
function field(doc, path, label, hint) {
  const f = el('div', 'field'), u = el('div', 'under'), t = el('textarea'); u.setAttribute('aria-hidden', 'true'); t.rows = 1; t.setAttribute('aria-label', label); t.spellcheck = false; if (hint) t.placeholder = hint;
  t.addEventListener('keydown', e => { if (e.key === 'Enter' && path[path.length - 1] !== 'notes') { e.preventDefault(); t.blur(); } });
  f.append(u, t); const off = Merge.tie(doc, path, t);
  f.paint = () => { u.replaceChildren(...doc.authors(path).map(p => el('span', p.who === 'Ann' ? 'a' : p.who === 'Bo' ? 'b' : '', p.text)), '\u200b'); }; f.off = off; f.paint(); return f;
}
class Side {
  constructor(box, doc) {
    this.box = box; this.doc = doc; this.rows = new Map(); this.backs = new Set(); this.close = false; this.was = wordsOf(doc); const who = doc.who.split('~')[0];
    box.replaceChildren(); const h = el('header', '', who), bars = el('span', 'bars'); for (let i = 1; i < 4; i++) { const b = el('i'); b.style.setProperty('--n', i); bars.append(b); } this.net = el('span', '', ''); bars.setAttribute('role', 'img'); this.bars = bars; h.append(bars); 
    const title = el('div', 'line title'); this.title = field(doc, ['title'], `${who}: title`); this.title.style.flex = 1; title.append(this.title);
    this.leave = el('div', 'line'); this.leave.append(el('b', '', 'Leave at')); this.seg = el('div', 'seg'); this.leave.append(this.seg);
    for (const t of TIMES) { const b = el('button', '', t); b.type = 'button'; b.onclick = () => { if (this.split) doc.settle('leave', t); else doc.change(d => { d.leave = t; }); }; this.seg.append(b); }
    this.ask = el('span', 'ask', 'You two disagree. Tap one.');
    const ppl = el('div', 'line'), st = el('div', 'step'), less = el('button', '', '−'), more = el('button', '', '+'); this.num = el('output'); less.type = more.type = 'button'; less.setAttribute('aria-label', 'One person fewer'); more.setAttribute('aria-label', 'One person more');
    less.onclick = () => doc.change(d => { d.people = Math.max(0, d.people - 1); }); more.onclick = () => doc.change(d => { d.people++; }); st.append(less, this.num, more); ppl.append(el('b', '', 'People'), st); this.ppl = ppl;
    this.list = el('ul', 'items');
    const add = el('form', 'add'), inp = el('input'), ok = el('button', '', 'Add'); inp.placeholder = 'Add something'; inp.setAttribute('aria-label', `${who}: add something`); inp.autocomplete = 'off'; add.append(inp, ok);
    add.onsubmit = e => { e.preventDefault(); const v = inp.value.trim(); if (!v) return inp.focus(); doc.change(d => { d.items.push({ id: Math.random().toString(36).slice(2), name: v, done: false }); }); inp.value = ''; };
    const notes = el('div', 'notes'); this.notes = field(doc, ['notes'], `${who}: notes`, 'Notes'); this.read = el('p', 'read', 'You both wrote right here. Read it once.'); notes.append(this.notes, this.read);
    box.append(h, title, this.leave, ppl, this.list, add, notes);
    this.off = doc.on(e => { const now = wordsOf(doc); if (e.mine) { note(this.was, now); this.close = false; } this.was = now; if (e.mine && joined) sync(); this.draw(!e.mine); tally(); });
    this.draw();
  }
  draw(landed) {
    const { doc } = this, v = doc.value, pop = e => { if (landed) { e.classList.remove('new'); void e.offsetWidth; e.classList.add('new'); } };
    this.title.paint(); this.notes.paint(); this.read.hidden = !this.close;
    const c = doc.clashes().find(c => c.path[0] === 'leave'), by = {}; this.split = !!c; if (c) { by[c.shown] = c.who; for (const o of c.others) by[o.value] = o.who; }
    this.seg.classList.toggle('split', !!c); if (c) this.leave.append(this.ask); else this.ask.remove();
    $$('button', this.seg).forEach(b => { b.setAttribute('aria-pressed', !c && b.textContent === v.leave); if (by[b.textContent]) b.dataset.by = by[b.textContent]; else delete b.dataset.by; });
    if (this.num.textContent !== String(v.people)) { if (this.num.textContent) pop(this.ppl); this.num.textContent = v.people; }
    const seen = new Set();
    v.items.forEach((x, i) => {
      seen.add(x.id); let r = this.rows.get(x.id);
      if (!r) {
        const li = el('li'), tick = el('input', 'tick'), bin = el('button', 'bin'), at = d => d.items.find(y => y.id === x.id); tick.type = 'checkbox'; tick.setAttribute('aria-label', 'Packed'); bin.type = 'button'; bin.innerHTML = BIN;
        tick.onchange = () => doc.change(d => { at(d).done = tick.checked; }); const out = () => { this.backs.delete(x.id); doc.change(d => { d.items = d.items.filter(y => y.id !== x.id); }); }; bin.onclick = out;
        const f = field(doc, ['items', { id: x.id }, 'name'], 'Item'), back = el('div', 'back', 'Thrown out by one, changed by the other.'); 
        li.append(tick, f, bin, back); this.rows.set(x.id, r = { li, tick, f, back, bin }); if (landed) pop(li);
      }
      r.bin.setAttribute('aria-label', `Throw out ${x.name}`); r.tick.checked = x.done; r.f.paint(); r.back.hidden = !this.backs.has(x.id);
      if (this.list.children[i] !== r.li) this.list.insertBefore(r.li, this.list.children[i] || null);
    });
    for (const [id, r] of this.rows) if (!seen.has(id)) { r.f.off(); r.li.remove(); this.rows.delete(id); }
  }
  report(r) { for (const b of r.back) if (b.path[0] === 'items') { const x = this.doc.value.items[b.path[1]]; if (x) this.backs.add(x.id); } this.close = this.close || r.close.some(c => c.path[0] === 'notes'); this.draw(); }
}
let busy = false;
function sync() {
  if (busy) return; busy = true;
  const pa = A.pack(B.have), pb = B.pack(A.have), ra = A.merge(pb), rb = B.merge(pa); busy = false; sides[0].report(ra); sides[1].report(rb);
  if (JSON.stringify(A.value) !== JSON.stringify(B.value)) console.error('The two sides differ.');
}
function net(on) {
  if (on === joined) return; joined = on; sides.forEach(s => { s.box.classList.toggle('net', on); s.bars.setAttribute('aria-label', on ? 'Joined' : 'No signal'); if (!on) { s.backs.clear(); s.close = false; s.draw(); } });
  if (on) { sync(); $$('#scenes button').forEach(b => b.setAttribute('aria-pressed', false)); } else ledger = { typed: new Set(), wiped: new Set() };
  tally();
}
function begin() {
  sides.forEach(s => { s.off(); s.title.off(); s.notes.off(); s.rows.forEach(r => r.f.off()); });
  A = Merge.open({ who: 'Ann', ...opts }); B = Merge.open({ who: 'Bo', ...opts }); joined = false; ledger = { typed: new Set(), wiped: new Set() };
  $$('.sheet').forEach(s => s.classList.remove('net')); sides = [new Side($('.ann'), A), new Side($('.bo'), B)]; sides.forEach(s => s.bars.setAttribute('aria-label', 'No signal')); tally();
}
begin();

const narrow = matchMedia('(max-width:900px)'), stage = $('#stage'), zip = $('#zip');
const j = new Jacket(stage, {
  label: 'Zip. Shut joins the two phones, open cuts the signal', snap: true, axis: () => narrow.matches ? 'x' : 'y',
  open: () => narrow.matches ? 17 : 34, mid: () => narrow.matches ? zip.offsetTop + zip.offsetHeight / 2 : zip.offsetLeft + zip.offsetWidth / 2,
  from: (W, H) => narrow.matches ? 100 : Math.min(H - 120, 360), to: (W, H) => narrow.matches ? H - 40 : 40, ongrab: () => stage.classList.remove('nudge'),
  onframe(j) {
    sides.forEach((s, i) => { const m = i ? 1 : -1, g = j.gap(narrow.matches ? j.H / 2 : 120) * .55; s.box.style.transform = narrow.matches ? `translateY(${m * g * .4}px)` : `translateX(${m * g}px) rotate(${m * g * .025}deg)`; });
    net(j.p > .93);
  },
});
document.fonts?.ready.then(() => j.size()); narrow.addEventListener('change', () => j.size()); window.jacket = j;

/* ---- let them do it ---- */
const wait = ms => new Promise(r => setTimeout(r, calm.matches ? 0 : ms)); let run = 0;
async function type(doc, get, set, to) {
  const from = get(doc.value), [h] = [Merge.edits(from, to)], me = run; let s = from, off = 0;
  for (const e of h) { const at = e.at + off; if (e.del) { s = s.slice(0, at) + s.slice(at + e.del); if (!e.ins) { doc.change(d => set(d, s)); await wait(200); } } for (let i = 1; i <= e.ins.length; i++) { if (me !== run) return; const t = s.slice(0, at) + e.ins.slice(0, i) + s.slice(at); if (i === e.ins.length || !calm.matches) { doc.change(d => set(d, t)); } await wait(38); } s = s.slice(0, at) + e.ins + s.slice(at); off += e.ins.length - e.del; }
}
const title = [d => d.title, (d, s) => { d.title = s; }], notes = [d => d.notes, (d, s) => { d.notes = s; }], item = id => [d => d.items.find(x => x.id === id).name, (d, s) => { d.items.find(x => x.id === id).name = s; }];
const BANK = 'soap map rope lamp salt knife tarp spoon mug torch socks tape chalk string plums bread jam mats radio comb'.split(' ');
function wild(doc, seed) {
  const r = n => Math.floor(Math.random() * n), w = () => BANK[r(BANK.length)] + seed + r(1000);
  for (let i = 0; i < 100; i++) doc.change(d => {
    const k = r(9), x = d.items[r(d.items.length || 1)];
    if (k < 2 && d.items.length < 7) d.items.splice(r(d.items.length + 1), 0, { id: w(), name: w(), done: false }); else if (k === 2 && d.items.length > 3) d.items.splice(r(d.items.length), 1); else if (k === 3 && x) x.done = !x.done;
    else if (k === 4 && x) { const a = x.name.split(' '); if (a.length < 3) a.splice(r(a.length + 1), 0, w()); else a.splice(r(a.length), 1); x.name = a.join(' '); }
    else if (k === 5) d.people = Math.max(0, d.people + r(3) - 1); else if (k === 6) d.leave = TIMES[r(3)]; else { const a = d.notes.split(' '); if (a.length < 9) a.splice(r(a.length + 1), 0, w()); else a.splice(r(a.length), 1); d.notes = a.join(' '); }
  });
}
const scenes = [
  ['Same sentence', () => [type(A, ...title, 'Long weekend in Hampi'), type(B, ...title, 'Weekend in Hampi with Dad')]],
  ['Same time', async () => { await wait(300); $$('.ann .seg button')[0].click(); await wait(400); $$('.bo .seg button')[2].click(); }],
  ['One bins, one edits', async () => { await type(B, ...item('hats'), 'Sun hats for everyone'); await wait(250); $$('.ann .bin')[1].click(); }],
  ['Same typo', () => [type(A, ...notes, 'Meet at the bus stand.'), type(B, ...notes, 'Meet at the bus stand.')]],
  ['Same spot', () => [type(A, ...notes, 'Meet at teh bus stand. Bring cash.'), type(B, ...notes, 'Meet at teh bus stand. Call Ravi.')]],
  ['200 wild edits', async () => { await wait(200); wild(A, 'a'); await wait(200); wild(B, 'b'); }],
];
for (const [name, go] of scenes) {
  const b = el('button', '', name); b.type = 'button'; b.setAttribute('aria-pressed', false); $('#scenes').append(b);
  b.onclick = async () => {
    const me = ++run; $$('#scenes button').forEach(x => { x.setAttribute('aria-pressed', x === b); x.disabled = true; }); j.go(0); begin(); j.locked = true; j.grip.disabled = true;
    if (narrow.matches) stage.scrollIntoView({ block: 'start', behavior: calm.matches ? 'auto' : 'smooth' });
    await wait(500); await Promise.all([await go()].flat()); if (me !== run) return;
    $$('#scenes button').forEach(x => { x.disabled = false; }); j.locked = false; j.grip.disabled = false; stage.classList.add('nudge'); j.go(.1); await wait(260); if (j.want === .1) j.go(0);
  };
}
$('#again').onclick = () => { run++; $$('#scenes button').forEach(x => { x.disabled = false; x.setAttribute('aria-pressed', false); }); j.locked = false; j.grip.disabled = false; j.go(0); begin(); };
// While the two phones are on screen, the credit steps aside so nothing sits on the list.
const quiet = () => { const r = stage.getBoundingClientRect(), on = r.bottom > innerHeight - 70; document.body.classList.toggle('past', !on); window.Amogh?.tuck?.(on); };
addEventListener('scroll', quiet, { passive: true }); addEventListener('resize', quiet); addEventListener('load', quiet); quiet();
window.sides = () => [A, B];
