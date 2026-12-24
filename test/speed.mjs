// How fast, how big, next to two well known libraries, on a real paper typed letter by letter.
// npm i yjs @automerge/automerge, get sequential_traces/automerge-paper.json.gz from github.com/josephg/editing-traces, then
// node test/speed.mjs automerge-paper.json.gz merge|yjs|automerge
import { readFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
const [file, who] = process.argv.slice(2), d = JSON.parse(gunzipSync(readFileSync(file))), edits = d.txns.flatMap(x => x.patches);
const time = f => { const t = performance.now(), r = f(); return [r, Math.round(performance.now() - t)]; };
const lib = {
  async merge() { const M = (await import('../merge.js')).default; return { type() { const m = M.open(); let s = ''; m.change(''); for (const [p, n, i] of edits) { s = s.slice(0, p) + i + s.slice(p + n); m.change(s); } return m; }, save: m => m.pack(), open: p => M.open({ from: p }).value }; },
  async yjs() { const Y = await import('yjs'); return { type() { const y = new Y.Doc(), t = y.getText(); for (const [p, n, i] of edits) { if (n) t.delete(p, n); if (i) t.insert(p, i); } return y; }, save: y => Y.encodeStateAsUpdate(y), open: p => { const y = new Y.Doc(); Y.applyUpdate(y, p); return y.getText().toString(); } }; },
  async automerge() { const A = await import('@automerge/automerge'); return { type: () => A.change(A.from({ t: '' }), q => { for (const [p, n, i] of edits) A.splice(q, ['t'], p, n, i); }), save: a => A.save(a), open: p => A.load(p).t }; },
};
const L = await lib[who](), [doc, typing] = time(L.type), [saved] = time(() => L.save(doc)), [text, opening] = time(() => L.open(saved));
console.log(JSON.stringify({ who, right: text === d.endContent, edits: edits.length, typing, opening, bytes: Buffer.byteLength(saved), zipped: gzipSync(saved).length }));
