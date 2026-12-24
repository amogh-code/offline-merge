// Every attack on merge.js. The test page runs these in the visitor's browser and test/run.mjs runs them in Node.
// expect 'holds': we tried to break it and could not. expect 'through': the attack works, and `instead` says what to do about it.
import { round } from './test/fuzz.mjs';
import { replay } from './test/replay.mjs';

const nap = () => new Promise(r => setTimeout(r));
const same = (...d) => d.every(x => JSON.stringify(x.value) === JSON.stringify(d[0].value));
const swap = (a, b) => { const p = a.pack(), q = b.pack(); return [a.merge(q), b.merge(p)]; };
const pair = (M, start, o = {}) => [M.open({ who: 'Ann', start, ...o }), M.open({ who: 'Bo', start, ...o })];
const n = x => x.toLocaleString('en');

export const attacks = [
  { id: 'random', expect: 'holds', title: 'Random edits, terrible post', how: '300 rounds. Up to five phones edit at random. Their packs arrive late, twice and in the wrong order.',
    async run(M, { tick }) { let words = 0; for (let s = 1; s <= 300; s++) { const x = round(s + 1e5, { people: 2 + s % 4, steps: 20 + s % 60 }); words += x.added; if (!x.same || x.missing.length || !x.countOk || !x.reload) return { ok: false, saw: `Round ${s} went wrong.` }; if (s % 5 === 0) { tick(s / 300); await nap(); } } return { ok: true, saw: `All phones matched, 300 times. ${n(words)} words written, 0 lost.` }; } },
  { id: 'real', expect: 'holds', title: 'Two real people, typing at once', how: 'A real recording of two people writing one page with a one second delay. Every keystroke is replayed.',
    async run(M, { load, tick }) {
      const d = await load('data/two-writers.json'); tick(.1); await nap();
      const txns = d.txns.map(([agent, back, p], i) => ({ agent, parents: back.map(b => i - b), patches: Array.from({ length: p.length / 3 }, (_, k) => p.slice(k * 3, k * 3 + 3)) }));
      const t = performance.now(), docs = replay(M, { numAgents: 2, txns }), ms = Math.round(performance.now() - t);
      return { ok: same(...docs) && docs[0].value === d.end, saw: `${n(txns.length)} keystrokes in ${(ms / 1000).toFixed(1)} s. Both ended with the page they really wrote, letter for letter.` };
    } },
  { id: 'sentence', expect: 'holds', title: 'Both type in the same spot', how: 'Letters could shuffle together, like two hands of cards.',
    async run(M) { const [a, b] = pair(M, 'Bring .'); for (const c of [...'cash and coins'].entries()) a.change(s => 'Bring ' + 'cash and coins'.slice(0, c[0] + 1) + '.'); for (const c of [...'cards and keys'].entries()) b.change(s => 'Bring ' + 'cards and keys'.slice(0, c[0] + 1) + '.'); swap(a, b); const v = a.value; return { ok: same(a, b) && v.includes('cash and coins') && v.includes('cards and keys'), saw: `“${v}” Each phrase is whole.` }; } },
  { id: 'bin', expect: 'holds', title: 'One deletes, the other edits', how: 'Ann throws out the rope while Bo is writing on it.',
    async run(M) { const [a, b] = pair(M, { items: [{ id: 1, name: 'Rope', n: 1 }] }); a.change(d => { d.items = []; }); b.change(d => { d.items[0].name = 'Rope, 20 m'; }); const [r] = swap(a, b); return { ok: same(a, b) && a.value.items[0]?.name === 'Rope, 20 m' && r.back.length === 1, saw: `“${a.value.items[0]?.name}” stayed, and Ann was told it came back.` }; } },
  { id: 'answer', expect: 'holds', title: 'Two answers to one question', how: 'Ann sets the time to 5. Bo sets it to 7.',
    async run(M) { const [a, b] = pair(M, { time: 6 }); a.change({ time: 5 }); b.change({ time: 7 }); swap(a, b); const c = a.clashes()[0]; return { ok: same(a, b) && c && [c.shown, c.others[0].value].sort().join() === '5,7', saw: `Shows ${c.shown}, keeps ${c.others[0].value} beside it, says who said which.` }; } },
  { id: 'move', expect: 'holds', title: 'Both move the same thing', how: 'Copying it would leave two. Ann moves C first, Bo moves it last, 50 times over.',
    async run(M) { for (let i = 0; i < 50; i++) { const s = [...'ABCDE'].map(id => ({ id })), [a, b] = pair(M, s); a.change(d => { d.unshift(d.splice(2, 1)[0]); }); b.change(d => { d.push(d.splice(2, 1)[0]); }); swap(a, b); if (!same(a, b) || a.value.length !== 5 || new Set(a.value.map(x => x.id)).size !== 5) return { ok: false, saw: a.value.map(x => x.id).join(' ') }; } return { ok: true, saw: 'Always five letters, always one C, always the same place on both.' }; } },
  { id: 'typo', expect: 'holds', title: 'Both fix the same typo', how: '“teh” becomes “the” on both phones. Yjs 13.6 then says “thethe”, Automerge 3.6 says “thhe”.',
    async run(M) { const [a, b] = pair(M, 'Meet at teh gate.'); a.change('Meet at the gate.'); b.change('Meet at the gate.'); swap(a, b); return { ok: same(a, b) && a.value === 'Meet at the gate.', saw: `“${a.value}”` }; } },
  { id: 'cut', expect: 'holds', title: 'The pack is cut short', how: 'A pack is cut at 400 places, then 400 more have one letter changed.',
    async run(M, { tick }) {
      const [a, b] = pair(M, { items: ['Rope'], notes: 'Meet at the gate.' }); for (let i = 0; i < 12; i++) a.change(d => { d.items.push('thing ' + i); d.notes += ' more' + i; }); const p = a.pack(); let no = 0, odd = 0;
      for (let i = 0; i < 800; i++) {
        const k = Math.floor(p.length * ((i % 400) + .5) / 400), q = i < 400 ? p.slice(0, k) : p.slice(0, k) + String.fromCharCode(33 + (i * 7) % 90) + p.slice(k + 1); if (q === p) continue;
        const c = M.open({ from: b.pack(), who: 'Cy' }), was = JSON.stringify(c.value);
        try { c.merge(q); if (JSON.stringify(c.value) !== JSON.stringify(a.value)) odd++; } catch (e) { if (!e.code) return { ok: false, saw: 'It crashed: ' + e.message }; if (e.code !== 'drift') { no++; if (JSON.stringify(c.value) !== was) return { ok: false, saw: 'A refused pack still changed the document.' }; } else no++; }
        if (i % 50 === 0) { tick(i / 800); await nap(); }
      }
      return { ok: odd === 0, saw: `${n(no)} damaged packs refused in plain words, 0 crashes, ${odd} slipped in.` };
    } },
  { id: 'poison', expect: 'holds', title: 'A poisoned name', how: 'A field called __proto__ can take over a careless page.',
    async run(M) { const [a, b] = pair(M, {}); a.change(JSON.parse('{"__proto__":{"admin":true},"constructor":1}')); b.merge(a.pack()); const v = b.value; return { ok: ({}).admin === undefined && v.admin === undefined && Object.keys(v).join() === '__proto__,constructor', saw: 'It arrived as plain data and touched nothing.' }; } },
  { id: 'book', expect: 'holds', title: 'A whole book', how: 'Two people each make 200 edits to 600,000 letters.',
    async run(M, { tick }) {
      const line = 'The quick brown fox packs five dozen jugs of cold water for the long road.\n'; let s = ''; for (let i = 0; s.length < 6e5; i++) s += i + ' ' + line; const [a, b] = pair(M, s); tick(.2); await nap(); let slow = 0;
      for (let i = 0; i < 200; i++) for (const [d, w] of [[a, 'ann'], [b, 'bo']]) { const v = d.value, k = (i * 7919 * (w === 'bo' ? 3 : 1)) % v.length, t = performance.now(); d.change(v.slice(0, k) + ` ${w}${i} ` + v.slice(k)); slow = Math.max(slow, performance.now() - t); if (i % 20 === 0) { tick(.2 + .6 * i / 200); await nap(); } }
      const t = performance.now(); swap(a, b); const ms = performance.now() - t, all = a.value; let miss = 0; for (let i = 0; i < 200; i++) if (!all.includes(`ann${i} `) || !all.includes(`bo${i} `)) miss++;
      return { ok: same(a, b) && !miss, saw: `Merged on both sides in ${Math.round(ms)} ms. Slowest single edit: ${Math.round(slow)} ms.` };
    } },

  { id: 'sense', expect: 'through', title: 'Every word kept, sentence broken', how: 'Ann changes “cat” to “dog”. Bo changes “cat” to “cow”.',
    async run(M) { const [a, b] = pair(M, 'Feed the cat at noon.'); a.change('Feed the dog at noon.'); b.change('Feed the cow at noon.'); const [r] = swap(a, b); return { ok: /dogcow|cowdog/.test(a.value) && r.close.length > 0, saw: `“${a.value}” Nothing lost, but it’s nonsense.` }; },
    instead: 'merge() reports these spots in “close”. Highlight them and let a person read them.' },
  { id: 'seat', expect: 'through', title: 'Selling the last seat twice', how: 'One seat left. Ann and Bo each sell it offline.',
    async run(M) { const [a, b] = pair(M, { seats: 1 }, { count: ['seats'] }); a.change({ seats: 0 }); b.change({ seats: 0 }); swap(a, b); return { ok: a.value.seats === -1, saw: `Seats left: ${a.value.seats}. The sum is right. The seat was still sold twice.` }; },
    instead: 'No offline tool can stop this. Sell the last few online, or keep a spare.' },
  { id: 'stale', expect: 'through', title: 'Saving from an old copy', how: 'The app keeps its own copy, a merge arrives, then the app saves its old copy.',
    async run(M) { const [a, b] = pair(M, { items: ['rope'] }), mine = a.value; b.change(d => { d.items.push('torch'); }); a.merge(b.pack()); mine.items.push('mug'); a.change(mine); return { ok: !a.value.items.includes('torch'), saw: `Only “${a.value.items.join(', ')}” is left. Bo’s torch counts as deleted.` }; },
    instead: 'Give change() a function: doc.change(d => …). It always starts from the newest copy.' },
  { id: 'twice', expect: 'through', title: 'Both add milk', how: 'Ann adds milk to the list. So does Bo.',
    async run(M) { const [a, b] = pair(M, { items: [] }); a.change(d => { d.items.push('milk'); }); b.change(d => { d.items.push('milk'); }); swap(a, b); return { ok: a.value.items.join() === 'milk,milk', saw: `The list says ${a.value.items.join(', ')}. It can’t know you meant the same milk.` }; },
    instead: 'If a thing can only be there once, use its name as the key: { milk: true }.' },
  { id: 'tangle', expect: 'through', title: 'Fixing a word in a deleted line', how: 'Ann deletes a sentence. Bo fixes one letter inside it.',
    async run(M) { const [a, b] = pair(M, 'Pack well. Bring the lmp. Leave early.'); a.change('Pack well. Leave early.'); b.change('Pack well. Bring the lamp. Leave early.'); swap(a, b); return { ok: a.value === 'Pack well. aLeave early.', saw: `“${a.value}” One stray letter stays behind.` }; },
    instead: 'Inside one text, a delete wins and only new letters stay. Make each paragraph a list item, and the whole paragraph comes back.' },
  { id: 'ghost', expect: 'through', title: 'Reading what was deleted', how: 'Ann types a PIN, deletes it, then shares the document.',
    async run(M) { const [a, b] = pair(M, 'Door code: '); a.change('Door code: 4471'); a.change('Door code: ask me'); const p = a.pack(); return { ok: !a.value.includes('4471') && p.includes('4471'), saw: 'The document doesn’t show 4471. The pack still holds it.' }; },
    instead: 'History is what makes merging work. For a clean start, open a new document with start: doc.value and share that one.' },
  { id: 'forge', expect: 'through', title: 'Writing as somebody else', how: 'Cy opens the document under Ann’s name.',
    async run(M) { const [a, b] = pair(M, { by: '' }); const cy = M.open({ from: b.pack(), who: 'Ann' }); cy.change({ by: 'I resign.' }); b.merge(cy.pack()); return { ok: b.authors('by')[0].who === 'Ann', saw: `Bo sees “${b.value.by}” written by ${b.authors('by')[0].who}.` }; },
    instead: 'Names here are labels, not proof. Check who is who before you pass a pack to merge().' },
];

export async function attempt(a, M, env) {
  try { const r = await a.run(M, { tick() {}, ...env }); return { right: r.ok, saw: r.saw }; } catch (e) { return { right: false, saw: 'It stopped: ' + e.message }; }
}
