import { Jacket, $, $$, el } from './jacket.js';
import { attacks, attempt } from './attacks.mjs';

const rows = new Map(), status = $('#status'), all = $('#all');
for (const a of attacks) {
  const li = el('li'); li.id = a.id; const zip = el('div', 'mini'); zip.setAttribute('aria-hidden', 'true'); zip.append(el('i'), el('i'), el('b'));
  const b = el('button', '', 'Run it'); b.type = 'button'; b.setAttribute('aria-label', `Run it: ${a.title}`); b.onclick = () => solo(a);
  const saw = el('p', 'saw'); saw.setAttribute('aria-live', 'polite'); li.append(zip, el('h3', '', a.title), b, el('p', '', a.how), saw); $(a.expect === 'holds' ? '#holds' : '#through').append(li); rows.set(a, li);
}
const measure = () => rows.forEach(li => li.style.setProperty('--w', li.clientWidth + 'px')); new ResizeObserver(measure).observe($('#holds')); measure();
const load = async p => { const r = await fetch(p); if (!r.ok) throw new Error('the recording did not load. Check your connection and run it again.'); return r.json(); };
const lock = on => { all.disabled = on; rows.forEach(li => { $('button', li).disabled = on; }); };
async function run(a) {
  const li = rows.get(a), z = $('.mini', li); li.className = 'on'; $('.saw', li).textContent = ''; z.style.setProperty('--p', 0); await new Promise(r => setTimeout(r, 120));
  const r = await attempt(a, Merge, { load, tick: p => z.style.setProperty('--p', p) }); z.style.setProperty('--p', 1);
  li.className = !r.right ? 'through wrong' : a.expect === 'holds' ? 'held' : 'through'; $('.saw', li).textContent = (r.right ? '' : 'We were wrong here. ') + r.saw;
  if (a.instead && !$('.instead', li)) li.append(el('p', 'instead', a.instead)); $('button', li).textContent = 'Again'; return r;
}
async function solo(a) { lock(true); await run(a); lock(false); }
all.onclick = async () => {
  lock(true); const t = performance.now(); let held = 0, got = 0, wrong = 0; rows.forEach(li => { li.className = ''; }); j.go(0);
  for (const [i, a] of attacks.entries()) { status.textContent = `${i + 1} of ${attacks.length}: ${a.title}`; const r = await run(a); if (!r.right) wrong++; else if (a.expect === 'holds') held++; else got++; j.go((i + 1) / attacks.length); }
  status.textContent = `${held} held, ${got} got through, in ${Math.max(1, Math.round((performance.now() - t) / 1000))} seconds. ${wrong ? `${wrong} went differently than we said.` : 'All as we said below.'}`; all.textContent = 'Again'; lock(false);
};
const j = new Jacket($('#hero'), { label: 'How many attacks have run', axis: 'x', open: W => Math.min(30, W * .05), mid: W => W * (innerWidth < 821 ? .5 : .56), from: (W, H) => H < 700 ? 100 : 130, to: (W, H) => H - 46 });
j.locked = true; j.grip.tabIndex = -1; j.grip.setAttribute('role', 'progressbar'); window.jacket = j; document.fonts?.ready.then(() => j.size()); all.disabled = false;

try {
  const r = await load('results.json'), n = x => x.toLocaleString('en'), cell = (b, t) => { const d = el('div'); d.append(el('span', 'fat', b), el('p', '', t)); return d; };
  $('#big').append(
    cell(n(r.random.missing), `words missing out of ${n(r.random.words)}, in ${n(r.random.rounds)} random rounds. ${r.random.split === 1 ? 'One was split in two' : r.random.split + ' were split'} by someone typing inside it.`),
    cell(`${r.git.sameAsGit} of ${r.git.gitCould}`, 'real GitHub merges came out exactly as git did them.'),
    cell(`${r.git.sameAsPerson} of ${r.git.gitGaveUp}`, 'merges where git gave up came out exactly as the person later fixed them. The rest still need a person.'));
  const race = (title, get, say) => { const d = el('div'), v = [['This file', r.speed.merge, 'me'], ['Yjs', r.speed.yjs, ''], ['Automerge', r.speed.automerge, '']], top = Math.max(...v.map(x => get(x[1]))); d.append(el('h3', '', title)); for (const [name, x, c] of v) { const b = el('div', 'bar ' + c), s = el('span'), i = el('i'); i.style.setProperty('--v', get(x) / top); s.append(i, say(get(x))); b.append(el('span', '', name), s); d.append(b); } return d; };
  $('#race').append(race('Typing a real paper, 259,778 keystrokes', x => x.typing, x => (x / 1000).toFixed(1) + ' s'), race('Saved size, zipped', x => x.zipped, x => Math.round(x / 1000) + ' kB'));
  const a = (t, u) => { const e = el('a', '', t); e.href = u; return e; };
  $('#fine').append(`Run on ${r.date}, shorter is better. Yjs is faster and smaller, and has years of real use behind it. This file is plain text you can read in an evening. `, a('Every number, with the command that makes it', 'results.json'), '. Recordings: ', a('josephg/editing-traces', 'https://github.com/josephg/editing-traces'), ', CC BY 4.0.');
} catch { $('#big').append(el('p', '', 'The saved results didn’t load. The attacks above still run.')); }
