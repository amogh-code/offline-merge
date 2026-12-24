// Replay a real two-person writing session, keystroke by keystroke, with each person seeing only what they had really received.
// Data: github.com/josephg/editing-traces (friendsforever, clownschool), CC BY 4.0.
export function replay(Merge, d, onStep) {
  const N = d.numAgents, docs = Array.from({ length: N }, (_, i) => Merge.open({ who: 'writer ' + (i + 1) })), got = docs.map(() => new Uint8Array(d.txns.length)), post = [];
  const learn = (k, j) => { const list = [], go = [j]; while (go.length) { const i = go.pop(); if (got[k][i]) continue; got[k][i] = 1; list.push(i); go.push(...d.txns[i].parents); } list.sort((a, b) => a - b); for (const i of list) if (post[i]) docs[k].merge(post[i]); };
  d.txns.forEach((x, i) => {
    const k = x.agent, doc = docs[k]; for (const p of x.parents) learn(k, p);
    const before = doc.have; let s = doc.value; if (typeof s !== 'string') s = '';
    for (const [p, n, ins] of x.patches) s = s.slice(0, p) + ins + s.slice(p + n);
    doc.change(s); got[k][i] = 1; post[i] = x.patches.length ? doc.pack(before) : null; if (onStep) onStep(i, docs, k);
  });
  for (const a of docs) for (const b of docs) if (a !== b) b.merge(a.pack(b.have));
  return docs;
}
