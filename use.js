import { $, el, copies } from './jacket.js';
copies();
const SAMPLE = `const start = { title: 'Weekend in Hampi', people: 2, items: ['Torch'] }
const ann = Merge.open({ who: 'Ann', start, count: ['people'] })
const bo  = Merge.open({ who: 'Bo',  start, count: ['people'] })

// no signal: each changes their own copy
ann.change(d => {
  d.title = 'Long weekend in Hampi'
  d.people += 1
  d.items.push('Rope')
})
bo.change(d => {
  d.title = 'Weekend in Hampi with Dad'
  d.people += 2
  d.items[0] = 'Torch and batteries'
})

// signal: swap packs
const report = ann.merge(bo.pack())
bo.merge(ann.pack())

show(ann.value)
show('same on both:', JSON.stringify(ann.value) === JSON.stringify(bo.value))
show('title by:', ann.authors('title'))
show('pack size:', ann.pack().length, 'letters')
`;
const code = $('#code'), out = $('#out'); code.value = SAMPLE;
const text = x => { if (typeof x === 'string') return x; const s = JSON.stringify(x); return s === undefined ? String(x) : s.length < 50 ? s : Array.isArray(x) ? '\n' + x.map(y => '  ' + JSON.stringify(y)).join('\n') : JSON.stringify(x, null, 2).replace(/\[\s+([^[\]{}]*?)\s+\]/g, (m, l) => '[' + l.replace(/\s*\n\s*/g, ' ') + ']'); };
const show = (...a) => out.append(el('pre', '', a.map(text).join(' ')));
function run() { out.replaceChildren(); try { new Function('Merge', 'show', '"use strict";' + code.value)(window.Merge, show); if (!out.children.length) show('It ran. Use show(…) to print something.'); } catch (e) { out.append(el('pre', 'err', e.message)); } }
$('#run').onclick = run; $('#reset').onclick = () => { code.value = SAMPLE; run(); };
code.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); run(); } });
run();

const a = Merge.open({ who: 'Ann', start: { list: ['milk'] } }); a.change(d => { d.list.push('eggs', 'a kilo of rice'); }); $('#hand').value = a.pack();
const mine = Merge.open({ who: 'you', start: { list: ['milk'] } }); mine.change(d => { d.list.push('soap'); });
$('#open').onclick = () => { const s = $('#said'); try { mine.merge($('#hand').value.trim()); s.textContent = `Your list had soap. Now it has ${mine.value.list.join(', ')}.`; } catch (e) { s.textContent = e.message; } };
