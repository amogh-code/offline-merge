import { Jacket, $, $$, el, ink, copies } from './jacket.js';

const wrap = (tag, ...kids) => { const s = el(tag); s.append(...kids); return s; };

// Real merges, not a film: this is the same merge.js you can take away.
const start = { leave: '6 am', items: [{ id: 'tent', name: 'Tent for two' }, { id: 'rope', name: 'Rope' }], water: 2 };
const opts = { start, count: ['water'] };
const ann = Merge.open({ who: 'Ann', ...opts }), bo = Merge.open({ who: 'Bo', ...opts });
ann.change(d => { d.leave = '5 am'; d.items[0].name = 'Tent for two, with pegs'; d.items.splice(1, 1); d.water++; d.items.push({ id: 'choc', name: 'Chocolate' }); });
bo.change(d => { d.leave = '7 am'; d.items[0].name = 'Blue tent for two'; d.items[1].name = 'Rope, the 20 m one'; d.water += 2; d.items.push({ id: 'torch', name: 'Torch' }); });
const A = ann.value, B = bo.value, both = Merge.open({ from: ann.pack(), who: 'you', ...opts, start: undefined });
both.merge(bo.pack()); const V = both.value, find = (v, id) => v.items.findIndex(x => x.id === id);
const name = id => { const i = find(V, id); return i < 0 ? [] : [wrap('span', ...ink(both.authors(['items', i, 'name'])))]; };

const clash = both.clashes().find(c => c.path[0] === 'leave');
const pick = () => {
  const s = [el('span', '', 'Leave at')]; const mk = (v, c, w) => { const b = el('button', c, v); b.type = 'button'; b.setAttribute('aria-label', `${v}, said ${w}`); b.onclick = () => { both.settle('leave', v); one.replaceChildren(el('span', '', `Leave at ${both.value.leave}`), el('small', '', 'you chose')); }; return b; };
  const all = [{ value: clash.shown, who: clash.who }, ...clash.others].sort((a, b) => a.who < b.who ? -1 : 1);
  s.push(...all.map(x => mk(x.value, x.who === 'Ann' ? 'a' : 'b', x.who))); return s;
};
const rows = [
  [`Leave at ${A.leave}`, `Leave at ${B.leave}`, pick()],
  [A.items[0].name, B.items[0].name, name('tent')],
  [wrap('s', 'Rope'), B.items[1].name, [...name('rope'), el('small', '', 'Bo still needs it')]],
  [`${A.water} water bottles`, `${B.water} water bottles`, [el('span', '', `${V.water} water bottles`), el('small', '', `2 + 1 + 2`)]],
  ['Chocolate', 'Torch', V.items.filter(x => x.id === 'choc' || x.id === 'torch').map(x => ink(both.authors(['items', find(V, x.id), 'name']))[0])],
];
const box = $('#rows'); let one;
const made = rows.map(([l, r, m], i) => {
  const row = el('div', 'row'), a = el('div', 'half l'), b = el('div', 'half r'), c = el('div', 'one');
  a.append(l); b.append(r); c.append(...m); if (!i) one = c; row.append(a, b, c); box.append(row); return { row, a, b, y: 0 };
});

const small = matchMedia('(max-width:700px)'), h1 = $('#hero h1'), [hl, hr] = $$('span', h1), [sl, sr] = $$('.said'), after = $('.after'); let won = false;
const say = done => {
  if (done === won) return; won = done; h1.classList.remove('won'); void h1.offsetWidth; h1.classList.add('won');
  hl.textContent = done ? (small.matches ? 'Not a\nword' : 'Nothing') : 'Pull\nup'; hr.textContent = done ? (small.matches ? 'got\nlost.' : 'lost.') : 'the\nzip.'; h1.setAttribute('aria-label', done ? 'Nothing lost.' : 'Pull up the zip.');
  sl.textContent = done ? 'Purple words are Ann’s.' : 'Ann changed the list. No signal.'; sr.textContent = done ? 'Green words are Bo’s.' : 'So did Bo. No signal.'; after.classList.toggle('on', done);
};
let top = 0, low = 0;
const j = new Jacket($('#hero'), {
  label: 'Zip. Up joins the two lists, down parts them', axis: 'y',
  open: (W, H) => W < 700 ? 30 : Math.min(W * .062, 96),
  from: (W, H) => H - (H < 480 ? 104 : H < 620 && W < 560 ? 142 : W < 700 ? 196 : 122), to: (W, H) => 34,
  onframe(j) {
    const H = j.H; top = small.matches ? Math.max(sl.offsetTop + sl.offsetHeight, sr.offsetTop + sr.offsetHeight) + 40 : sl.offsetTop + sl.offsetHeight + 46; low = j.from - (H < 480 ? 62 : small.matches ? 44 : 60); if (H < 480) top = 152;
    const seen = made.filter(m => m.row.offsetParent || getComputedStyle(m.row).display !== 'none');
    const at = (e, y) => { const g = Math.max(0, j.gap(y)); e[0].style.transform = `translateX(${-g}px) rotate(${-g * .02}deg)`; e[1].style.transform = `translateX(${g}px) rotate(${g * .02}deg)`; };
    at([hl, hr], hl.parentNode.offsetTop + 20); at([sl, sr], sl.offsetTop);
    seen.forEach((m, i) => { const y = top + (low - top) * i / (seen.length - 1); if (m.y !== y) { m.y = y; m.row.style.top = y + 'px'; } at([m.a, m.b], y); m.row.classList.toggle('on', j.passed(y - 14)); });
    say(j.p > .93);
  },
});
document.fonts?.ready.then(() => j.size());
if (!matchMedia('(prefers-reduced-motion: reduce)').matches) setTimeout(() => { if (j.p === 0 && !j.held && scrollY < 40) { j.go(.07); setTimeout(() => { if (j.want === .07) j.go(0); }, 420); } }, 1400);
window.jacket = j;

// The usual way: the later save wins.
new IntersectionObserver((es, o) => { for (const e of es) if (e.isIntersecting) { o.disconnect(); $$('.gone').forEach((p, i) => setTimeout(() => p.classList.add('zap'), 700 + i * 260)); } }, { threshold: .6 }).observe($('#usual'));

const told = $('.told');
$$('#picks button').forEach(b => { b.onclick = () => {
  const ok = 'right' in b.dataset; $$('#picks button').forEach(x => { x.disabled = true; x.classList.add('right' in x.dataset ? 'right' : 'wrong'); });
  told.textContent = (ok ? 'Yes. ' : 'Not quite. ') + 'The rope stays, with Bo’s words on it, and both are told it came back. Throwing it out again takes a second. Writing it again from memory doesn’t.';
}; });
copies();
