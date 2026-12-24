// Random offline edits on several copies, delivered late, twice and out of order.
// node test/fuzz.mjs [rounds] [seed]
const Merge = globalThis.Merge || (await import('../merge.js')).default;


export function dice(seed) { let s = seed >>> 0; const r = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; r.n = k => Math.floor(r() * k); r.of = a => a[r.n(a.length)]; return r; }
const stable = v => JSON.stringify(v, (k, x) => x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x)) : x);

export function round(seed, { people = 3, steps = 40 } = {}) {
  const r = dice(seed); let word = 0;
  const start = { title: 'Pack for the high pass', when: 'monday', left: 5, items: [{ id: 'a', name: 'Tent for two', done: false }, { id: 'b', name: 'Rope', done: false }], tags: ['snow', 'two nights'], notes: 'Meet at the gate.', plan: { cook: 'Ann' } };
  const opts = { start, text: ['notes'], count: ['left'] };
  const docs = Array.from({ length: people }, (_, i) => Merge.open({ who: 'p' + i + '~' + seed.toString(36), ...opts }));
  const mail = docs.map(() => []), added = new Set(), wiped = new Set(); let count = 5;
  const fresh = () => { const w = 'w' + seed + 'x' + String(word++).padStart(4, '0') + 'z'; added.add(w); return w; };
  const drop = v => { for (const m of (JSON.stringify(v === undefined ? null : v).match(/w\w+?z/g) || [])) wiped.add(m); };
  const mess = (s, r) => { // put a word in, take up to three words out
    const w = s.replace(/z(?=w\d)/g, 'z ').split(' '), a = r.n(w.length + 1), gone = w.splice(a, r() < .4 ? r.n(4) : 0, ...(r() < .8 ? [fresh()] : [])); drop(gone);
    return w.join(' ');
  };
  for (let i = 0; i < steps; i++) {
    const k = r.n(people), doc = docs[k];
    const hid = () => JSON.stringify(doc.clashes().map(c => c.others)).match(/w\w+?z/g) || [], old = hid();  // answering a clash drops the other answers
    if (r() < .75) doc.change(d => {
      if (!d.items) d.items = []; if (!d.tags) d.tags = []; if (!d.plan) d.plan = {}; if (d.notes === undefined) d.notes = '';
      if (r() < .12) { d.notes = r() < .5 ? d.notes.replace('at the gate', 'near the old gate') : d.notes.replace('old', 'big'); return; }  // the same fix, made by several people
      switch (r.n(15)) {
        case 0: case 1: d.items.splice(r.n(d.items.length + 1), 0, { id: fresh(), name: fresh() + ' and ' + fresh(), done: false }); break;
        case 2: if (d.items.length) { const [x] = d.items.splice(r.n(d.items.length), 1); drop(x); } break;
        case 3: if (d.items.length) r.of(d.items).done = r() < .5; break;
        case 4: if (d.items.length) { const x = r.of(d.items); x.name = mess(String(x.name), r); } break;
        case 5: case 6: case 7: d.notes = mess(d.notes, r); break;
        case 8: if (d.items.length > 1) d.items.splice(r.n(d.items.length), 0, d.items.splice(r.n(d.items.length), 1)[0]); break;
        case 9: { const v = fresh(); drop(d.when); d.when = v; break; }
        case 10: { const n = r.n(7) - 3; d.left = (d.left || 0) + n; count += n; break; }
        case 11: d.tags.splice(r.n(d.tags.length + 1), 0, fresh()); break;
        case 12: if (d.tags.length) drop(d.tags.splice(r.n(d.tags.length), 1)); break;
        case 13: { const q = r.of(['cook', 'drive', '__proto__', 'constructor']); if (r() < .3) { if (Object.hasOwn(d.plan, q)) drop(d.plan[q]); delete d.plan[q]; } else { if (Object.hasOwn(d.plan, q)) drop(d.plan[q]); Object.defineProperty(d.plan, q, { value: r() < .5 ? fresh() : { a: fresh(), l: [fresh()] }, enumerable: true, configurable: true, writable: true }); } break; }
        case 14: if (r() < .1) { drop(d.tags); d.tags = r() < .5 ? [] : fresh(); if (typeof d.tags === 'string') { const t = d.tags; d.tags = [t]; } } break;
      }
    });
    if (old.length) { const now = new Set([...hid(), ...(stable(doc.value).match(/w\w+?z/g) || [])]); for (const w of old) if (!now.has(w)) wiped.add(w); }
    if (r() < .35) { const to = r.n(people); if (to !== k) mail[to].push(doc.pack(r() < .5 ? docs[to].have : undefined)); if (r() < .3 && to !== k) mail[to].push(doc.pack()); }
    if (r() < .35) { const to = r.n(people), m = mail[to]; if (m.length) docs[to].merge(r() < .7 ? m.splice(r.n(m.length), 1)[0] : m[r.n(m.length)]); }
  }
  for (let q = 0; q < 2; q++) for (const a of docs) for (const b of docs) if (a !== b) b.merge(q ? a.pack(b.have) : a.pack());
  const out = docs.map(d => stable(d.value)); const same = out.every(x => x === out[0]);
  const again = Merge.open({ from: docs[0].pack(), ...opts, start: undefined });
  const reload = stable(again.value) === out[0] && again.pack({}) .length > 0;
  const all = out[0] + JSON.stringify(docs[0].clashes());
  const away = [...added].filter(w => !wiped.has(w) && !all.includes(w));
  // A word someone else typed inside of is split, not missing: all its letters are there in order, with only whole words between them.
  const split = away.filter(w => new RegExp([...w].join('(?:\\s*w\\d+x\\d{4}z\\s*)*')).test(all)), missing = away.filter(w => !split.includes(w));
  return { same, reload, missing, split, countOk: docs[0].value.left === count, added: added.size, out, docs };
}

if (typeof process !== 'undefined' && process.argv[1]?.endsWith('fuzz.mjs')) {
  const n = +process.argv[2] || 2000, s0 = +process.argv[3] || 1; let bad = 0, words = 0, split = 0; const t = Date.now();
  for (let s = s0; s < s0 + n && bad < 5; s++) {
    let x; try { x = round(s, { people: 2 + s % 4, steps: 20 + s % 60 }); } catch (e) { console.log('seed', s, 'threw', String(e.stack).slice(0, 600)); bad++; continue; }
    words += x.added; split += x.split.length; if (!x.same || !x.reload || x.missing.length || !x.countOk) { bad++; console.log('seed', s, { same: x.same, reload: x.reload, missing: x.missing, countOk: x.countOk }); if (!x.same) console.log(x.out.slice(0, 2).join('\n').slice(0, 1500)); }
  }
  console.log(bad ? 'FAILED' : 'ok', n, 'rounds', words, 'words, 0 missing,', split, 'split by someone typing inside,', (Date.now() - t) / 1000 + ' s'); process.exit(bad ? 1 : 0);
}
