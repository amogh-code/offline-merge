/*! merge.js 1.0.0 | Offline Merge, by Amogh Sai Krishnan | MIT licence
 *  Two people edit apart. Join them later and nothing is lost.
 *  https://amogh-code.github.io/offline-merge/
 *
 *  Known technique, made easy to plug in. The ideas inside belong to:
 *    text order          Weidner and Kleppmann, The Art of the Fugue (2023), with Seph Gentle's list version of it
 *    nested data         Kleppmann and Beresford, A Conflict-Free Replicated JSON Datatype (2017)
 *    edit beats delete   Shapiro, Preguica, Baquero and Zawirski, observed-remove sets (2011)
 *    moving things       Kleppmann, Moving Elements in List CRDTs (2020)
 *    finding the edit    Myers, An O(ND) Difference Algorithm (1986)
 *  No other code inside. No network calls. Nothing runs until you call it.
 *
 *    const doc = Merge.open({ who: 'Ann', start: { items: [] } })
 *    doc.change(d => { d.items.push('eggs') })
 *    const pack = doc.pack()          // a string: post it, store it, turn it into a QR code
 *    otherDoc.merge(pack)             // any order, any number of times
 *    otherDoc.value                   // plain data, the same on both sides
 */
(function (root, make) {
  const Merge = make();
  if (typeof module === 'object' && module.exports) module.exports = Merge;
  else root.Merge = Merge;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const VERSION = '1.0.0', FORMAT = 1;
  const SHIFT = 2 ** 34;                       // an id is (who, count), kept as one number
  const idOf = (w, t) => w * SHIFT + t;

  function fail(code, say) { const e = new Error(say); e.code = code; e.name = 'MergeError'; return e; }

  /* ------------------------------------------------------------------ *
   *  Finding what changed between two versions
   * ------------------------------------------------------------------ */

  // Shortest edit script (Myers). Gives pairs [i, j] that stayed, or null when the two are too different to bother.
  function stayed(a, b, cap) {
    const N = a.length, M = b.length, max = Math.min(N + M, cap), off = max + 1;
    let V = new Int32Array(2 * max + 3); const seen = [];
    for (let d = 0; d <= max; d++) {
      seen.push(V.slice(off - d - 1, off + d + 2));
      for (let k = -d; k <= d; k += 2) {
        let x = k === -d || (k !== d && V[off + k - 1] < V[off + k + 1]) ? V[off + k + 1] : V[off + k - 1] + 1;
        while (x < N && x - k < M && a[x] === b[x - k]) x++;
        V[off + k] = x;
        if (x >= N && x - k >= M) {
          const out = []; let cx = N, cy = M;
          for (let e = d; e >= 0; e--) {
            const P = seen[e], at = i => P[i + e + 1], kk = cx - cy;
            const pk = kk === -e || (kk !== e && at(kk - 1) < at(kk + 1)) ? kk + 1 : kk - 1;
            const px = e ? at(pk) : 0, py = e ? px - pk : 0;
            while (cx > px && cy > py) out.push([--cx, --cy]);
            cx = px; cy = py;
          }
          return out.reverse();
        }
      }
    }
    return null;
  }

  const CJK = '\\u0e00-\\u0eff\\u1000-\\u109f\\u1780-\\u17ff\\u3040-\\u30ff\\u3400-\\u9fff\\uf900-\\ufaff';
  const TOKENS = new RegExp('[' + CJK + ']\\p{M}*|\\p{RI}\\p{RI}|(?:(?![' + CJK + '])[\\p{L}\\p{N}\\p{M}_\\u2019\'\\u200c\\u200d])+|\\s+|.', 'gsu');
  const WRITING = new RegExp('\\S\\s+\\S|[' + CJK + ']{4}', 'u');
  const MARK = /\p{M}/u, WORD = new RegExp('(?![' + CJK + '])[\\p{L}\\p{N}\\p{M}_\\u2019\']', 'u');

  // True when cutting the string at i would tear one visible letter in two.
  function tears(s, i) {
    if (i <= 0 || i >= s.length) return false;
    const c = s.charCodeAt(i), p = s.charCodeAt(i - 1);
    if (c < 0x300 && p < 0x300) return false;
    return (c >= 0xdc00 && c < 0xe000) || c === 0x200d || p === 0x200d || (c >= 0xfe00 && c <= 0xfe0f) ||
      (c === 0xd83c && (s.charCodeAt(i + 1) >= 0xdde6 || s.charCodeAt(i + 1) >= 0xdffb && s.charCodeAt(i + 1) <= 0xdfff)) || MARK.test(s[i]);
  }

  // "the cat" to "the fat cat" could be "fat " or "he fat t"... Slide a pure insert or delete so it falls on whole words.
  // lo and hi: how far it may go without running into its neighbours. Whole lines are best of all.
  function slideTo(s, at, piece, end, lo, hi) {
    const ok = (p, q) => !p || !q || !WORD.test(p) || !WORD.test(q), last = x => x[x.length - 1];
    const score = (at, x) => (ok(s[at - 1], x[0]) ? 1 : 0) + (ok(last(x), s[at + end]) ? 1 : 0) + ((!at || s[at - 1] === '\n') && last(x) === '\n' ? 2 : 0);
    let i = at, x = piece, n = 0;
    while (n++ < 1000 && i + end < hi && s[i + end] === x[0]) { x = x.slice(1) + x[0]; i++; }
    let best = [i, x, score(i, x)];
    for (n = 0; best[2] < 4 && n < 2000 && i > lo && s[i - 1] === last(x); n++) {
      x = last(x) + x.slice(0, -1); i--; const c = score(i, x);
      if (c > best[2] && !tears(s, i) && !tears(x + (s[i + end] || ''), x.length)) best = [i, x, c];
    }
    return best;
  }

  // Edits that turn a into b: [{ at, del, ins }], positions in a, left to right.
  // One small edit stays letter by letter. A swapped word is swapped whole, so two swaps never shuffle letters.
  function edits(a, b) {
    if (a === b) return [];
    const trim = (a, b) => {
      let p = 0, s = 0; const n = Math.min(a.length, b.length), K = 512;
      while (p + K <= n && a.slice(p, p + K) === b.slice(p, p + K)) p += K;   // long texts: skip in strides
      while (p < n && a.charCodeAt(p) === b.charCodeAt(p)) p++;
      while (p && (tears(a, p) || tears(b, p))) p--;
      while (s + K <= n - p && a.slice(a.length - s - K, a.length - s) === b.slice(b.length - s - K, b.length - s)) s += K;
      while (s < n - p && a.charCodeAt(a.length - 1 - s) === b.charCodeAt(b.length - 1 - s)) s++;
      while (s && (tears(a, a.length - s) || tears(b, b.length - s))) s--;
      return [p, s];
    };
    let [p, s] = trim(a, b);
    const pure = (at, del, ins, lo, hi) => {
      const [x, y, whole] = slideTo(a, at, ins || a.slice(at, at + del), del, lo, hi);
      return del && whole < 2 && /\s/.test(y) ? null : { at: x, del, ins: ins && y };  // null: this would weld two half words
    };
    if (p + s === a.length || p + s === b.length) { const h = pure(p, a.length - p - s, b.slice(p, b.length - s), 0, a.length); if (h) return [h]; }
    while (p && WORD.test(a[p - 1]) && (WORD.test(a[p]) || WORD.test(b[p]))) p--;
    const ea = () => a.length - s, eb = () => b.length - s;
    while (s && WORD.test(a[ea()]) && (WORD.test(a[ea() - 1]) || WORD.test(b[eb() - 1]))) s--;
    while (p && (tears(a, p) || tears(b, p))) p--;
    while (s && (tears(a, ea()) || tears(b, eb()))) s--;
    const ma = a.slice(p, ea()), mb = b.slice(p, eb());
    let ta = ma.match(TOKENS) || [], tb = mb.match(TOKENS) || [], keep = stayed(ta, tb, 1200);
    if (!keep) {                                // a big rewrite: compare line by line instead
      ta = ma.split(/(?<=\n)/); tb = mb.split(/(?<=\n)/); keep = stayed(ta, tb, 2500);
      if (!keep) return [{ at: p, del: ma.length, ins: mb }];
    }
    const raw = []; let i = 0, j = 0, at = p;
    for (const [x, y] of keep.concat([[ta.length, tb.length]])) {
      const del = ta.slice(i, x).join(''), ins = tb.slice(j, y).join('');
      if (del || ins) raw.push({ at, del, ins });
      at += del.length + (ta[x] || '').length; i = x + 1; j = y + 1;
    }
    const out = [];
    for (const h of raw) {                      // "red cat" to "blue dog" is one swap, not two
      const l = out[out.length - 1];
      if (l && l.del && l.ins && h.del && h.ins) {
        const gap = a.slice(l.at + l.del.length, h.at);
        if (gap.length < 3 && !gap.trim()) { l.del += gap + h.del; l.ins += gap + h.ins; continue; }
      }
      out.push(h);
    }
    let lo = 0;
    return out.map((h, i) => {
      const [q, r] = trim(h.del, h.ins), hi = i + 1 < out.length ? out[i + 1].at : a.length;
      const e = (q + r === h.del.length || q + r === h.ins.length) && pure(h.at + q, h.del.length - q - r, h.ins.slice(q, h.ins.length - r), lo, hi) ||
        { at: h.at, del: h.del.length, ins: h.ins };
      lo = e.at + e.del; return e;
    }).filter(h => h.del || h.ins);
  }

  // Is b an edit of a, or a different thing altogether?
  // A short label whose number changed ("6 am", "24 Dec 2026") is a different answer: merging digits would invent one.
  function near(a, b, h) {
    if (a.length < 25 && h.some(x => /\d/.test(a.substr(x.at, x.del)) || (/\d/.test(x.ins) && /\d/.test(a.slice(Math.max(0, x.at - 1), x.at + 1))))) return false;
    if (h.length === 1 && (!h[0].del || !h[0].ins)) return true;
    let gone = 0; for (const x of h) gone += x.del;
    return 3 * (a.length - gone) >= a.length;
  }

  /* ------------------------------------------------------------------ *
   *  An ordered line of pieces, used for text and for lists.
   *  Every letter has a permanent id, so "after this letter" still means
   *  the same thing when someone else has moved everything around it.
   * ------------------------------------------------------------------ */

  class Line {
    constructor(doc) { this.doc = doc; this.blocks = [{ a: [], n: 0, i: 0 }]; this.by = []; this.str = null; this.twins = null; }

    find(w, t) {
      const l = this.by[w]; if (!l) return null;
      let lo = 0, hi = l.length - 1;
      while (lo <= hi) { const m = (lo + hi) >> 1, x = l[m]; if (t < x.t) hi = m - 1; else if (t >= x.t + x.n) lo = m + 1; else return x; }
      return null;
    }
    next(x) { const b = x.b, i = b.a.indexOf(x) + 1; if (i < b.a.length) return b.a[i]; for (let k = b.i + 1; k < this.blocks.length; k++) if (this.blocks[k].a.length) return this.blocks[k].a[0]; return null; }
    prev(x) { const b = x.b, i = b.a.indexOf(x) - 1; if (i >= 0) return b.a[i]; for (let k = b.i - 1; k >= 0; k--) { const a = this.blocks[k].a; if (a.length) return a[a.length - 1]; } return null; }
    first() { for (const b of this.blocks) if (b.a.length) return b.a[0]; return null; }
    order(x, y) { return x === y ? 0 : x.b !== y.b ? x.b.i - y.b.i : x.b.a.indexOf(x) - y.b.a.indexOf(y); }

    // Where two ids stand relative to each other. A missing id is an end of the line.
    cmp(aw, at, bw, bt, none) {
      if (aw === bw && at === bt) return 0;
      if (aw < 0) return none; if (bw < 0) return -none;
      const x = this.find(aw, at), y = this.find(bw, bt);
      return x === y ? at - bt : this.order(x, y);
    }
    put(x, before) {                            // before: a piece, or null for the end
      let b, i;
      if (before) { b = before.b; i = b.a.indexOf(before); } else { b = this.blocks[this.blocks.length - 1]; i = b.a.length; }
      b.a.splice(i, 0, x); x.b = b; if (!x.dead && !x.echo) b.n += x.n;
      if (b.a.length > 200) {
        const half = { a: b.a.splice(100), n: 0, i: 0 };
        for (const y of half.a) { y.b = half; if (!y.dead && !y.echo) half.n += y.n; }
        b.n -= half.n; this.blocks.splice(b.i + 1, 0, half);
        for (let k = b.i + 1; k < this.blocks.length; k++) this.blocks[k].i = k;
      }
    }
    index(x) {                                  // remember where an id lives
      const l = this.by[x.w] || (this.by[x.w] = []);
      if (!l.length || l[l.length - 1].t < x.t) l.push(x);
      else { let lo = 0, hi = l.length; while (lo < hi) { const m = (lo + hi) >> 1; if (l[m].t < x.t) lo = m + 1; else hi = m; } l.splice(lo, 0, x); }
    }
    split(x, k) {                               // cut a run in two, return the right half
      if (k <= 0) return x; if (k >= x.n) return this.next(x);
      const y = { w: x.w, t: x.t + k, n: x.n - k, lw: x.w, lt: x.t + k - 1, rw: x.rw, rt: x.rt, s: x.dead ? '' : x.s.slice(k), el: null, dead: x.dead, echo: x.echo, b: null };
      const after = this.next(x);
      if (!x.dead) { if (!x.echo) x.b.n -= y.n; x.s = x.s.slice(0, k); }
      x.n = k; this.put(y, after); this.index(y); return y;
    }

    // Put a new piece in its one right place, whatever order the pieces arrive in.
    add(w, t, lw, lt, rw, rt, s, el) {
      const n = el ? 1 : s.length;
      let left = null, right = null;
      if (lw >= 0) { left = this.find(lw, lt); if (!left) throw fail('broken-pack', 'This pack points at a letter that does not exist. Ask for it again.'); }
      if (rw >= 0) { right = this.find(rw, rt); if (!right) throw fail('broken-pack', 'This pack points at a letter that does not exist. Ask for it again.'); right = this.split(right, rt - right.t); if (left && lw >= 0) left = this.find(lw, lt); }
      let go = left ? (lt - left.t + 1 < left.n ? this.split(left, lt - left.t + 1) : this.next(left)) : this.first();
      let dest = go;
      if (go !== right) {                       // someone else was here too
        const names = this.doc.names; let scan = false;
        for (;;) {
          if (!scan) dest = go;
          if (!go || go === right) break;
          const l = this.cmp(go.lw, go.lt, lw, lt, -1);
          if (l < 0) break;
          if (l === 0) {
            const r = this.cmp(go.rw, go.rt, rw, rt, 1);
            if (r === 0 && !el && go.w !== w) this.twin(lw + ',' + lt + ',' + rw + ',' + rt, [w, t], [go.w, go.t]);
            if (r < 0) scan = true;
            else if (r === 0 && names[w] < names[go.w]) break;
            else scan = false;
          }
          go = this.next(go);
        }
      }
      const was = dest ? this.prev(dest) : (() => { const a = this.blocks[this.blocks.length - 1].a; return a[a.length - 1]; })();
      if (!el && was && !was.dead && !was.echo && was.w === w && was.t + was.n === t && lw === w && lt === t - 1 && was.rw === rw && was.rt === rt) {
        was.s += s; was.n += n; was.b.n += n; this.str = null; return was;
      }
      const x = { w, t, n, lw, lt, rw, rt, s, el: el || null, dead: false, echo: false, b: null };
      this.put(x, dest); this.index(x); this.str = null; return x;
    }

    // Visible letter i: which piece, how far in.
    at(i) {
      for (const b of this.blocks) {
        if (i >= b.n) { i -= b.n; continue; }
        for (const x of b.a) { if (x.dead || x.echo) continue; if (i < x.n) return [x, i]; i -= x.n; }
      }
      return null;
    }
    kill(w, t, n) {                             // letters [t, t+n) written by w go away
      while (n > 0) {
        let x = this.find(w, t); if (!x) throw fail('broken-pack', 'This pack deletes a letter that does not exist. Ask for it again.');
        if (!x.dead) {
          if (t > x.t) x = this.split(x, t - x.t);
          if (n < x.n) this.split(x, n);
          if (!x.echo) x.b.n -= x.n; x.dead = true; x.echo = false; x.s = '';
        }
        const step = x.t + x.n - t; t += step; n -= step;
      }
      this.str = null;
    }
    text() {
      if (this.str === null) { const out = []; for (const b of this.blocks) if (b.n) for (const x of b.a) if (!x.dead && !x.echo) out.push(x.s); this.str = out.join(''); }
      return this.str;
    }

    // Two people often make the very same fix. Then the text would say "the the". When two runs were written
    // in the same gap, apart, and are still letter for letter the same, only the first is shown: the other is an echo.
    twin(key, a, b) { const m = this.twins || (this.twins = new Map()); let l = m.get(key); if (!l) m.set(key, l = new Map()); for (const x of [a, b]) l.set(x.join(), x); }
    echoes() {
      if (!this.twins) return;
      const flag = (x, on) => { if (x.echo !== on && !x.dead) { x.echo = on; x.b.n += on ? -x.n : x.n; this.str = null; } };
      const all = [];
      for (const heads of this.twins.values()) for (const [w, t] of heads.values()) { const x = this.find(w, t); if (x.t < t) this.split(x, t - x.t); }
      for (const heads of this.twins.values()) {
        const runs = []; all.push(runs);
        for (const [w, t] of heads.values()) {
          let x = this.find(w, t), s = '', whole = true, live = false; const parts = [];
          for (;;) {
            parts.push(x); s += x.dead ? '\0'.repeat(x.n) : x.s; live = live || !x.dead;
            const y = this.find(w, x.t + x.n); if (!y || y.lw !== w || y.lt !== y.t - 1 || y.rw !== x.rw || y.rt !== x.rt) break;
            if (this.next(x) !== y) whole = false; x = y;
          }
          for (const p of parts) flag(p, false);
          if (whole && live) runs.push({ s, parts });
        }
      }
      for (const runs of all) {
        runs.sort((a, b) => this.order(a.parts[0], b.parts[0])); const first = new Set();
        for (const r of runs) if (first.has(r.s)) r.parts.forEach(p => flag(p, true)); else first.add(r.s);
      }
    }
    *all() { for (const b of this.blocks) yield* b.a; }
  }

  /* ------------------------------------------------------------------ *
   *  The document. A place holds one or more things: a plain value, or a
   *  node (map, list, text, count). More than one alive means a clash.
   * ------------------------------------------------------------------ */

  const newPlace = (par, key, el) => ({ par, key, el, gone: null, vals: [], nodes: [], dels: null, ft: Infinity, fw: -1 });

  class Doc {
    constructor(o) {
      this.o = { text: o.text || [], whole: o.whole || [], count: o.count || [], id: o.id || ['id', 'key', '_id', 'uid'] };
      this.ears = new Set(); this.busy = 0; this.reset();
      this.me = -1; this.name = '';
    }
    reset() {
      this.names = []; this.nameIx = new Map(); this.have_ = []; this.vv = [];
      this.log = []; this.clock = 0; this.turn = 0; this.sum = 0; this.fresh = true; this.waiting = [];
      this.nodes = new Map(); this.els = new Map(); this.twinned = new Set(); this.top = newPlace(null, null, null); this.note = null;
    }
    intern(name) {
      let i = this.nameIx.get(name);
      if (i === undefined) { i = this.names.length; this.names.push(name); this.nameIx.set(name, i); this.have_[i] = 0; this.vv[i] = []; this.log[i] = []; }
      return i;
    }

    /* ---- reading ---- */

    // Everything alive in a place, the one that shows first.
    alive(p) {
      const g = p.gone, out = [];
      for (const v of p.vals) if (!g || v.t > (g[v.w] || 0)) out.push({ t: v.t, w: v.w, val: v });
      for (const n of p.nodes) {
        let t = 0, w = -1;
        for (const k in n.last) { const x = n.last[k]; if ((!g || x > (g[k] || 0)) && (x > t || (x === t && this.names[k] > this.names[w]))) { t = x; w = +k; } }
        if (t) out.push({ t, w, node: n });
      }
      if (out.length > 1) out.sort((a, b) => b.t - a.t || (this.names[a.w] < this.names[b.w] ? 1 : this.names[a.w] > this.names[b.w] ? -1 : a.node ? 1 : -1));
      return out;
    }
    show(e) { return e.val ? copy(e.val.v) : this.read(e.node); }
    read(n) {
      if (n.kind === 't') return n.line.text();
      if (n.kind === 'n') return round(n.sum);
      if (n.kind === 'l') { const out = []; for (const el of this.row(n)) out.push(this.show(this.alive(el.place)[0])); return out; }
      const keys = []; for (const p of n.kids.values()) { const a = this.alive(p); if (a.length) keys.push([p, a[0]]); }
      keys.sort((a, b) => a[0].ft - b[0].ft || (this.names[a[0].fw] < this.names[b[0].fw] ? -1 : 1));
      const out = {}; for (const [p, e] of keys) own(out, p.key, this.show(e)); return out;
    }
    row(n) { const out = []; for (const x of n.line.all()) if (x.el.spot === x && this.alive(x.el.place).length) out.push(x.el); return out; }

    get value() { const a = this.alive(this.top); return a.length ? this.show(a[0]) : {}; }
    get who() { return this.name; }
    get have() { const o = {}; this.have_.forEach((t, i) => { if (t) o[this.names[i]] = t; }); return o; }

    walk(path) {                                // the place at a path, or null
      let p = this.top;
      for (const k of steps(path)) {
        const e = this.alive(p)[0]; if (!e || !e.node) return null;
        if (e.node.kind === 'm') p = e.node.kids.get(String(k));
        else if (e.node.kind === 'l') { const row = this.row(e.node), el = typeof k === 'object' ? row.find(el => fits(this.show(this.alive(el.place)[0]), k)) : row[+k]; p = el && el.place; }
        else return null;
        if (!p) return null;
      }
      return p;
    }
    pathOf(p) {
      const out = [];
      while (p.par) { out.unshift(p.el ? this.row(p.par).indexOf(p.el) : p.key); p = p.par.place; }
      return out;
    }

    // Who wrote what in a piece of text: [{ who, text }]
    authors(path) {
      const p = this.walk(path || []), e = p && this.alive(p)[0]; if (!e) return [];
      if (!e.node || e.node.kind !== 't') return [{ who: label(this.names[e.w]), text: String(this.show(e)) }];
      const out = [];
      for (const x of e.node.line.all()) if (!x.dead && !x.echo) { const who = label(this.names[x.w]), l = out[out.length - 1]; if (l && l.who === who) l.text += x.s; else out.push({ who, text: x.s }); }
      return out;
    }

    // Places where two people gave different answers. One shows, the others are kept here.
    clashes() { const a = this.alive(this.top), c = this.clash(this.top, a); return (c ? [c] : []).concat(a.length && a[0].node ? this.inside(a[0].node) : []); }
    inside(n) {
      const out = [], places = n.kind === 'm' ? [...n.kids.values()] : n.kind === 'l' ? this.row(n).map(el => el.place) : [];
      for (const p of places) {
        const a = this.alive(p); if (!a.length) continue;
        const c = this.clash(p, a); if (c) out.push(c); if (a[0].node) out.push(...this.inside(a[0].node));
      }
      return out;
    }
    clash(p, a) {
      if (a.length < 2) return null;
      const shown = this.show(a[0]), key = JSON.stringify(shown), others = [], had = new Set([key]);
      for (const e of a.slice(1)) { const v = this.show(e), k = JSON.stringify(v); if (!had.has(k)) { had.add(k); others.push({ value: v, who: label(this.names[e.w]) }); }
        if (e.node) for (const c of this.inside(e.node)) others.push(...c.others.map(o => ({ ...o, at: c.path }))); }
      return others.length ? { path: this.pathOf(p), shown, who: label(this.names[a[0].w]), others } : null;
    }

    /* ---- one step of history, the same code for mine and yours ---- */

    know(w) { return this.vv[w]; }
    bump(n, w, t) {
      while (n) {
        if (!(n.last[w] >= t)) n.last[w] = t;
        if (this.note) this.returned(n.place, w);
        n = n.place.par;
      }
    }
    returned(p, w) {                            // deleted by one, edited by another who did not know
      if (!p.dels) return;
      for (const k in p.dels) if (+k !== w && (this.vv[w][k] || 0) < p.dels[k]) { this.note.back.add(p); return; }
    }
    clear(p, w, t) {
      const g = p.gone || (p.gone = []), v = this.vv[w];
      for (const k in v) if (!(g[k] >= v[k])) g[k] = v[k];
      if (!(g[w] >= t - 1)) g[w] = t - 1;
      if (p.vals.length) p.vals = p.vals.filter(x => x.t > (g[x.w] || 0));
    }
    place(ref) {                                // ref: 0 | [w, t] list item | [w, t, key]
      if (!ref) return this.top;
      if (ref.length === 2) { const el = this.els.get(idOf(ref[0], ref[1])); if (!el) throw lost(); return el.place; }
      const n = this.nodes.get(idOf(ref[0], ref[1])); if (!n || n.kind !== 'm') throw lost();
      let p = n.kids.get(ref[2]); if (!p) n.kids.set(ref[2], p = newPlace(n, ref[2], null)); return p;
    }
    node(ref, kinds) { const n = this.nodes.get(idOf(ref[0], ref[1])); if (!n || !kinds.includes(n.kind)) throw lost(); return n; }
    stamp(p, w, t) { if (t < p.ft || (t === p.ft && this.names[w] < this.names[p.fw])) { p.ft = t; p.fw = w; } }

    run(op, w) {
      const t = op.t;
      switch (op.k) {
        case '=': { const p = this.place(op.at); this.clear(p, w, t); p.vals.push({ w, t, v: op.v }); this.stamp(p, w, t); if (this.note) { this.note.touched.add(p); this.returned(p, w); } this.bump(p.par, w, t); break; }
        case 'x': {
          const p = this.place(op.at); this.clear(p, w, t); (p.dels || (p.dels = []))[w] = t;
          if (this.note && this.alive(p).length) this.note.back.add(p);
          break;
        }
        case '+': {
          const p = this.place(op.at); this.clear(p, w, t); this.stamp(p, w, t);
          let n = op.e ? p.nodes.find(n => n.kind === op.kind && n.e === op.e) : null;
          if (!n) { n = { id: [w, t], kind: op.kind, e: op.e, place: p, last: [] }; if (op.kind === 'm') n.kids = new Map(); else if (op.kind === 'n') n.sum = 0; else n.line = new Line(this); p.nodes.push(n); }
          this.nodes.set(idOf(w, t), n); if (this.note) this.note.touched.add(p); this.bump(n, w, t); break;
        }
        case 't': {
          const n = this.node(op.at, 't'); n.line.add(w, t, op.lw, op.lt, op.rw, op.rt, op.s, null);
          if (n.line.twins) this.twinned.add(n.line); if (this.note) this.note.typed.push([n, w, t, op.n]);
          this.bump(n, w, t + op.n - 1); break;
        }
        case '-': { const n = this.node(op.at, 't'); for (const [a, b, c] of op.r) if (c > 0) n.line.kill(a, b, c); else n.line.kill(a, b + c + 1, -c); break; }
        case 'i': {
          const n = this.node(op.at, 'l'), el = { id: [w, t], place: null, spot: null }; el.place = newPlace(n, null, el);
          el.spot = n.line.add(w, t, op.lw, op.lt, op.rw, op.rt, null, el); this.els.set(idOf(w, t), el); this.bump(n, w, t); break;
        }
        case '>': {
          const el = this.els.get(idOf(op.at[0], op.at[1])); if (!el) throw lost();
          const x = el.place.par.line.add(w, t, op.lw, op.lt, op.rw, op.rt, null, el), s = el.spot;
          if (t > s.t || (t === s.t && this.names[w] > this.names[s.w])) el.spot = x; break;
        }
        case '#': { const n = this.node(op.at, 'n'); n.sum += op.v; this.bump(n, w, t); break; }
      }
      this.sum = (this.sum + this.print(op, w)) >>> 0;
      const end = t + op.n - 1; if (end > this.clock) this.clock = end; this.have_[w] = end;
    }

    // A running fingerprint of every step, so two copies that claim to match can check it.
    print(op, w) {
      const who = hash(this.names[w]);
      const ref = r => r ? hash(this.names[r[0]] + ',' + r.slice(1).join()) : 7;
      if (op.k === 't') { let h = 0; for (let i = 0; i < op.s.length; i++) h = (h + mix(who, op.t + i, op.s.charCodeAt(i))) >>> 0; return h; }
      if (op.k === '-') { let h = 0; for (const [a, b, c] of op.r) { const o = hash(this.names[a]); for (let i = 0; i < Math.abs(c); i++) h = (h + mix(who ^ 99, o, b + (c > 0 ? i : -i))) >>> 0; } return h; }
      return mix(who, op.t, hash(op.k + (op.kind || '') + (op.e || '') + JSON.stringify(op.v === undefined ? 0 : op.v)) ^ ref(op.at));
    }

    /* ---- making my own steps ---- */

    step(op) {
      const w = this.me, log = this.log[w]; op.t = this.clock + 1; op.n = op.n || 1;
      let c = log[log.length - 1];
      if (!c || this.fresh) {                   // I have learned something since: say what I had seen
        const d = [], v = this.vv[w];
        this.have_.forEach((t, i) => { if (i !== w && t > (v[i] || 0)) { d.push([i, t]); v[i] = t; } });
        if (!c || d.length) log.push(c = { w, p: this.have_[w], t: op.t, d, ops: [], turn: this.turn++ });
        this.fresh = false;
      }
      this.run(op, w); append(c, op); return op;
    }

    // Make a place hold this value, using the fewest steps.
    write(p, want, key) {
      const cur = this.alive(p)[0], node = cur && cur.node, o = this.o, at = this.ref(p);
      const make = (kind, once) => {
        let e = 0; if (!once) for (const n of p.nodes) if (n.kind === kind && n.e > e) e = n.e;
        const op = this.step({ k: '+', at, kind, e: once ? 0 : e + 1 }); return this.nodes.get(idOf(this.me, op.t));
      };
      if (Array.isArray(want)) return this.writeList(node && node.kind === 'l' ? node : make('l'), want, key);
      if (want && typeof want === 'object') {
        const n = node && node.kind === 'm' ? node : make('m');
        for (const [k, q] of n.kids) if (!has(want, k) && this.alive(q).length) this.step({ k: 'x', at: this.ref(q) });
        for (const k of Object.keys(want)) { const q = n.kids.get(k) || this.place([...n.id, k]); this.write(q, want[k], k); }
        return;
      }
      if (typeof want === 'number' && o.count.includes(key)) {
        const n = node && node.kind === 'n' ? node : make('n'), d = want - round(n.sum);
        if (d) this.step({ k: '#', at: n.id, v: round(d) }); return;
      }
      if (typeof want === 'string' && !o.whole.includes(key)) {
        const named = p === this.top || o.text.includes(key);
        if (node && node.kind === 't') {
          const was = node.line.text(); if (was === want) return;
          const h = edits(was, want); if (named || near(was, want, h)) return this.type(node, h, want);
        }
        if (named || WRITING.test(want)) { const n = make('t', !named); const was = n.line.text(); return was === want ? undefined : this.type(n, edits(was, want), want); }
      }
      if (cur && cur.val && cur.val.v === want) return;
      this.step({ k: '=', at, v: want });
    }
    type(n, h, want) {
      const at = n.id, line = n.line; let shift = 0;
      if (line.twins) { const r = []; for (const x of line.all()) if (x.echo) r.push([x.w, x.t, x.n]); if (r.length) this.step({ k: '-', at, r, n: r.reduce((a, x) => a + x[2], 0) }); }
      for (const { at: a, del, ins } of h) {
        const i = a + shift;
        if (ins) {
          const l = i ? line.at(i - 1) : null; let lw = -1, lt = 0, right;
          if (l) { const [x, k] = l; lw = x.w; lt = x.t + k; right = k + 1 < x.n ? [x.w, lt + 1] : (() => { const y = line.next(x); return y ? [y.w, y.t] : null; })(); }
          else { const y = line.first(); right = y ? [y.w, y.t] : null; }
          this.step({ k: 't', at, lw, lt, rw: right ? right[0] : -1, rt: right ? right[1] : 0, s: ins, n: ins.length });
        }
        if (del) {
          const r = []; let left = del, [x, k] = line.at(i + ins.length);
          while (left > 0) { if (!x.dead && !x.echo) { const n = Math.min(left, x.n - k); r.push([x.w, x.t + k, n]); left -= n; } k = 0; if (left > 0) x = line.next(x); }
          this.step({ k: '-', at, r, n: del });
        }
        shift += ins.length - del;
      }
      line.str = want;
    }
    writeList(n, want, key) {
      const row = this.row(n), old = row.map(el => this.show(this.alive(el.place)[0]));
      const A = old.map(v => JSON.stringify(v)), B = want.map(v => JSON.stringify(v));
      const take = new Array(want.length).fill(-1), used = new Array(row.length).fill(false);
      const pair = (j, i) => { take[j] = i; used[i] = true; };
      const idv = v => { if (v && typeof v === 'object') for (const k of this.o.id) if (has(v, k) && (typeof v[k] === 'string' || typeof v[k] === 'number')) return k + ':' + v[k]; return null; };
      const byId = new Map(); old.forEach((v, i) => { const k = idv(v); if (k) { if (byId.has(k)) byId.get(k).push(i); else byId.set(k, [i]); } });
      const free = [];
      want.forEach((v, j) => { const k = idv(v); if (k) { const l = byId.get(k); if (l && l.length) pair(j, l.shift()); } else free.push(j); });
      const loose = []; old.forEach((v, i) => { if (!idv(v)) loose.push(i); });
      let s = 0; while (s < free.length && s < loose.length && A[loose[s]] === B[free[s]]) { pair(free[s], loose[s]); s++; }
      let ea = loose.length, eb = free.length; while (ea > s && eb > s && A[loose[ea - 1]] === B[free[eb - 1]]) pair(free[--eb], loose[--ea]);
      const la = loose.slice(s, ea), lb = free.slice(s, eb);
      if (la.length && lb.length) {
        for (const [i, j] of stayed(la.map(i => A[i]), lb.map(j => B[j]), 800) || []) pair(lb[j], la[i]);
        const same = new Map(); for (const i of la) if (!used[i]) { if (same.has(A[i])) same.get(A[i]).push(i); else same.set(A[i], [i]); }
        for (const j of lb) if (take[j] < 0) { const l = same.get(B[j]); if (l && l.length) pair(j, l.shift()); }
        // what is left between the same two neighbours is probably the same item, edited
        const mate = new Map(); take.forEach((i, j) => { if (i >= 0) mate.set(i, j); });
        const gapA = new Map(), gapB = new Map(), into = (m, k, x) => { if (m.has(k)) m.get(k).push(x); else m.set(k, [x]); };
        for (const i of la) if (!used[i]) { let q = i - 1; while (q >= 0 && !used[q]) q--; into(gapA, q < 0 ? -1 : mate.get(q), i); }
        for (const j of lb) if (take[j] < 0) { let q = j - 1; while (q >= 0 && take[q] < 0) q--; into(gapB, q, j); }
        for (const [g, rb] of gapB) {
          const ra = gapA.get(g) || []; let q = 0;
          if (ra.length === rb.length) rb.forEach((j, q) => { if (ra.length === 1 ? typeof old[ra[0]] === typeof want[j] : alike(old[ra[q]], want[j])) pair(j, ra[q]); });
          else for (const j of rb) for (let z = q; z < ra.length; z++) if (alike(old[ra[z]], want[j])) { pair(j, ra[z]); q = z + 1; break; }
        }
      }
      row.forEach((el, i) => { if (!used[i]) this.step({ k: 'x', at: this.ref(el.place) }); });
      const still = rising(take.filter(i => i >= 0)); let last = null;
      const after = () => {
        let l = last ? last.spot : null; const y = l ? n.line.next(l) : n.line.first();
        return { lw: l ? l.w : -1, lt: l ? l.t : 0, rw: y ? y.w : -1, rt: y ? y.t : 0 };
      };
      want.forEach((v, j) => {
        let el;
        if (take[j] < 0) { const op = this.step({ k: 'i', at: n.id, ...after() }); el = this.els.get(idOf(this.me, op.t)); }
        else { el = row[take[j]]; if (!still.has(take[j])) this.step({ k: '>', at: el.id, ...after() }); }
        this.write(el.place, v, key); last = el;
      });
    }
    ref(p) { return !p.par ? 0 : p.el ? p.el.id : [...p.par.id, p.key]; }

    /* ---- the verbs ---- */

    /** Change the document. Give a function that edits a draft, or the whole new value. */
    change(next) {
      if (this.busy) throw fail('busy', 'change() was called from inside change(). Finish the first one first.');
      this.busy = 1; let want;
      try {
        if (typeof next === 'function') { const d = this.value, r = next(d); want = d && typeof d === 'object' ? d : r === undefined ? d : r; } else want = next;
      } finally { this.busy = 0; }
      want = plain(want); const was = this.clock; this.write(this.top, want, null); this.settleTwins();
      if (this.clock !== was) this.tell({ mine: true }); return this.value;
    }

    /** Everything the other side needs, as a string. Give their `have` to send only what they are missing. */
    pack(have) {
      if (have !== undefined && (!have || typeof have !== 'object' || Array.isArray(have))) throw fail('bad-have', 'pack() takes nothing, or the other copy\'s doc.have.');
      const ch = []; have = have || {};
      this.log.forEach((l, w) => {
        const h = has(have, this.names[w]) ? +have[this.names[w]] || 0 : 0;
        for (let i = l.length - 1; i >= 0; i--) { const c = l[i]; if (endOf(c) <= h) break; ch.push(h >= c.t ? cut(c, h) : c); }
      });
      ch.sort((a, b) => a.turn - b.turn);
      const names = [], ix = []; const nm = w => { if (w < 0) return -1; if (ix[w] === undefined) { ix[w] = names.length; names.push(this.names[w]); } return ix[w]; };
      const c = ch.map(c => [nm(c.w), c.p, c.t, c.d.flatMap(([w, t]) => [nm(w), t]), c.ops.map(o => lay(o, nm))]);
      const body = JSON.stringify({ merge: FORMAT, sum: this.sum, all: this.have_.reduce((a, b) => a + b, 0), names, c });
      return body.slice(0, -1) + ',"check":' + hash(body) + '}';
    }

    /** Take in someone else's pack. Safe in any order, any number of times. */
    merge(pack) {
      if (this.busy) throw fail('busy', 'merge() was called from inside change(). Call it afterwards.');
      const p = open(pack), before = this.have_.slice(), n0 = this.names.length;
      const list = p.c.map(c => { const nm = i => i < 0 ? -1 : this.intern(p.names[i]); return { w: nm(c.w), p: c.p, t: c.t, d: c.d.map(([w, t]) => [nm(w), t]), ops: c.ops.map(o => rename(o, nm)), turn: 0 }; });
      const held = this.waiting; let todo = held.concat(list), moved = true;
      this.note = { touched: new Set(), back: new Set(), typed: [], seen: new Map() };
      try {
        while (moved && todo.length) {
          moved = false; const later = [];
          for (const c of todo) {
            if (endOf(c) <= this.have_[c.w]) continue;
            if (c.p > this.have_[c.w] || c.d.some(([w, t]) => t > this.have_[w])) { later.push(c); continue; }
            this.take(c); moved = true;
          }
          todo = later;
        }
      } catch (e) {                             // put everything back as it was
        this.note = null; this.rewind(before, n0, held); throw e.code ? e : fail('broken-pack', 'This pack is damaged. Nothing was changed. Ask for it again.');
      }
      this.settleTwins(); this.waiting = todo; const changed = this.have_.some((t, i) => t > (before[i] || 0));
      const rep = { changed, waiting: todo.length, same: [], back: [], close: [] }, note = this.note; this.note = null;
      if (!todo.length && p.all === this.have_.reduce((a, b) => a + b, 0) && p.sum !== this.sum) throw fail('drift', 'These two copies have the same steps with different contents, so one was altered. Start again from a copy you trust.');
      if (changed) {
        this.fresh = true;
        const reach = q => { for (; q; q = q.par && q.par.place) { const a = this.alive(q); if (!a.length) return false; if (q.par && this.alive(q.par.place)[0]?.node !== q.par) return false; } return true; };
        for (const q of note.touched) if (reach(q)) { const c = this.clash(q, this.alive(q)); if (c) rep.same.push(c); }
        for (const q of note.back) if (reach(q)) rep.back.push({ path: this.pathOf(q), value: this.show(this.alive(q)[0]) });
        for (const [n, w, t, len] of note.typed) this.beside(n, w, t, len, before, note.seen.get(w), rep.close, reach);
        this.tell({ mine: false, ...rep });
      }
      return rep;
    }
    settleTwins() { for (const l of this.twinned) l.echoes(); }
    take(c) {
      const h = this.have_[c.w], v = this.vv[c.w]; if (h >= c.t) c = cut(c, h);
      if (c.t <= this.have_[c.w]) throw lost();
      const d = c.d.filter(([w, t]) => t > (v[w] || 0)); for (const [w, t] of d) v[w] = t;
      if (this.note && !this.note.seen.has(c.w)) this.note.seen.set(c.w, null);
      for (const op of c.ops) this.run(op, c.w);
      if (this.note) this.note.seen.set(c.w, v.slice());
      const l = this.log[c.w], z = l[l.length - 1];
      if (z && !d.length && endOf(z) + 1 === c.t) for (const op of c.ops) append(z, op);
      else l.push({ w: c.w, p: h, t: c.t, d, ops: c.ops.slice(), turn: this.turn++ });
    }
    rewind(before, n0, held) {
      const all = this.log.flat().sort((a, b) => a.turn - b.turn).map(c => cut(c, 0, before[c.w] || 0)).filter(Boolean), names = this.names.slice(0, n0), me = this.name;
      const old = held; this.reset(); names.forEach(n => this.intern(n)); for (const c of all) this.take(c); this.settleTwins(); this.waiting = old; this.me = this.intern(me);
    }
    // Two people typed at the very same spot: both are kept, but a person should read it.
    beside(n, w, t, len, before, seen, out, reach) {
      if (!reach(n.place)) return;
      const line = n.line, check = (x, y) => {   // y: the neighbour, skipping deleted letters
        if (!y || y.w === w || !(y.t <= (before[y.w] || 0)) || (seen && y.t <= (seen[y.w] || 0))) return false; return true;
      };
      for (let k = t; k < t + len;) {
        const x = line.find(w, k); if (!x) return; k = x.t + x.n; if (x.dead || x.echo) continue;
        let l = line.prev(x), r = line.next(x); while (l && (l.dead || l.echo)) l = line.prev(l); while (r && (r.dead || r.echo)) r = line.next(r);
        const y = check(x, l) ? l : check(x, r) ? r : null; if (!y) continue;
        let at = 0; for (const z of line.all()) { if (z === x || z === y) break; if (!z.dead && !z.echo) at += z.n; }
        out.push({ path: this.pathOf(n.place), at, text: y === l ? y.s + x.s : x.s + y.s, theirs: x.s, yours: y.s });
      }
    }

    /** Pick the answer for a clash, or for any place. */
    settle(path, value) {
      const p = this.walk(path); if (!p) throw fail('no-such-place', 'There is nothing at ' + JSON.stringify(path) + '.');
      value = plain(value); const key = steps(path).filter(k => typeof k === 'string' && isNaN(k)).pop() || null;
      if (value === null || typeof value !== 'object') {
        if (typeof value === 'string' && (p === this.top || this.o.text.includes(key))) { const q = this.step({ k: 'x', at: this.ref(p) }); this.write(p, value, key); }
        else this.step({ k: '=', at: this.ref(p), v: value });
      } else { this.step({ k: 'x', at: this.ref(p) }); this.write(p, value, key); }
      this.tell({ mine: true }); return this.value;
    }

    /** Call fn after every change, mine or theirs. Returns a function that stops it. */
    on(fn) { this.ears.add(fn); return () => this.ears.delete(fn); }
    tell(e) { for (const f of [...this.ears]) f(e, this); }
  }

  /* ---- small helpers ---- */

  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const own = (o, k, v) => { if (k === '__proto__') Object.defineProperty(o, k, { value: v, enumerable: true, configurable: true, writable: true }); else o[k] = v; };
  const copy = v => v && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v;
  const round = x => Math.abs(x) < 1e15 ? Math.round(x * 1e9) / 1e9 : x;
  const lost = () => fail('broken-pack', 'This pack is damaged: it edits something that does not exist. Nothing was changed. Ask for it again.');
  const label = n => n.replace(/~[^~]*$/, '');
  const steps = p => Array.isArray(p) ? p : p === '' || p == null ? [] : String(p).split('.');
  const fits = (v, k) => v && typeof v === 'object' && Object.keys(k).every(x => v[x] === k[x]);  // a list item named by its id: { id: 'tent' }
  const into = (v, k) => v === null || v === undefined ? undefined : k && typeof k === 'object' ? (Array.isArray(v) ? v.find(x => fits(x, k)) : undefined) : has(v, k) ? v[k] : undefined;
  const mix = (a, b, c) => { let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15 | 0, 0xc2b2ae35); h ^= h >>> 15; h = Math.imul(h ^ c, 0x27d4eb2f); h ^= h >>> 13; h = Math.imul(h, 0x165667b1); return (h ^ h >>> 16) >>> 0; };
  const seenHash = new Map();
  function hash(s) { let h = seenHash.get(s); if (h !== undefined) return h; h = 0x811c9dc5; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193); h >>>= 0; if (s.length < 40 && seenHash.size < 5000) seenHash.set(s, h); return h; }

  function plain(v) {
    if (typeof v === 'string') return v;
    let s; try { s = JSON.stringify(v); } catch (e) { throw fail('not-plain', 'Only plain data can be saved: text, numbers, true, false, null, lists and objects. (' + e.message + ')'); }
    if (s === undefined) throw fail('not-plain', 'There is nothing to save. Give plain data: text, numbers, lists or objects.');
    return JSON.parse(s);
  }
  function alike(a, b) {
    if (typeof a !== typeof b || Array.isArray(a) !== Array.isArray(b) || !a !== !b) return false;
    if (typeof a === 'string') return near(a, b, edits(a, b));
    if (!a || typeof a !== 'object') return true;
    const ka = Object.keys(a), kb = Object.keys(b); if (!ka.length || !kb.length) return ka.length === kb.length;
    let same = 0; for (const k of ka) if (has(b, k) && JSON.stringify(a[k]) === JSON.stringify(b[k])) same++;
    return same * 2 >= Math.max(ka.length, kb.length);
  }
  function rising(a) {                          // longest run that is already in order: those need not move
    const tail = [], from = []; a.forEach((x, i) => { let lo = 0, hi = tail.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[tail[m]] < x) lo = m + 1; else hi = m; } from[i] = lo ? tail[lo - 1] : -1; tail[lo] = i; });
    const out = new Set(); for (let i = tail.length ? tail[tail.length - 1] : -1; i >= 0; i = from[i]) out.add(a[i]); return out;
  }

  /* ---- history: joining, cutting, writing down ---- */

  const endOf = c => { const o = c.ops[c.ops.length - 1]; return o.t + o.n - 1; };
  function append(c, op) {                      // typing "hello" is one step, not five
    const l = c.ops[c.ops.length - 1];
    if (l && l.k === op.k && l.at && l.at[0] === op.at[0] && l.at[1] === op.at[1] && l.t + l.n === op.t) {
      if (op.k === 't' && op.lw === c.w && op.lt === op.t - 1 && op.rw === l.rw && op.rt === l.rt) { l.s += op.s; l.n += op.n; return; }
      if (op.k === '-') { for (const r of op.r) { const z = l.r[l.r.length - 1]; if (z[0] === r[0] && z[2] > 0 && r[2] > 0 && z[1] + z[2] === r[1]) z[2] += r[2]; else if (z[0] === r[0] && r[2] === 1 && (z[2] < 0 || z[2] === 1) && z[1] - Math.abs(z[2]) === r[1]) z[2] = -Math.abs(z[2]) - 1; else l.r.push(r.slice()); } l.n += op.n; return; }
    }
    c.ops.push(op.k === '-' ? { ...op, r: op.r.map(r => r.slice()) } : { ...op });
  }
  function cut(c, after, upto) {                // the steps numbered after < t <= upto
    if (upto === undefined) upto = Infinity;
    const ops = [];
    for (const o of c.ops) {
      const end = o.t + o.n - 1; if (end <= after || o.t > upto) continue;
      if (o.t > after && end <= upto) { ops.push(o); continue; }
      const a = Math.max(0, after + 1 - o.t), b = Math.min(o.n, upto + 1 - o.t);
      if (o.k === 't') ops.push(a ? { ...o, t: o.t + a, n: b - a, s: o.s.slice(a, b), lw: c.w, lt: o.t + a - 1 } : { ...o, n: b, s: o.s.slice(0, b) });
      else { const r = []; let i = 0; for (const [w, t, n] of o.r) { const m = Math.abs(n), x = Math.max(a - i, 0), y = Math.min(b - i, m); if (y > x) r.push(n > 0 ? [w, t + x, y - x] : y - x === 1 ? [w, t - x, 1] : [w, t - x, -(y - x)]); i += m; } ops.push({ ...o, t: o.t + a, n: b - a, r }); }
    }
    return ops.length ? { w: c.w, p: Math.max(after, c.p), t: ops[0].t, d: c.d, ops, turn: c.turn } : null;
  }
  const mapRef = (r, nm) => r ? [nm(r[0]), ...r.slice(1)] : 0;
  function rename(o, nm) {
    const x = { ...o, at: mapRef(o.at, nm) };
    if (o.lw !== undefined) { x.lw = nm(o.lw); x.rw = nm(o.rw); }
    if (o.r) x.r = o.r.map(([w, t, n]) => [nm(w), t, n]);
    return x;
  }
  function lay(o, nm) {
    const at = mapRef(o.at, nm), ends = () => [nm(o.lw), o.lt, nm(o.rw), o.rt];
    switch (o.k) {
      case '=': case '#': return [o.k, at, o.v];
      case 'x': return [o.k, at];
      case '+': return [o.k, at, o.kind, o.e];
      case 't': return [o.k, at, ...ends(), o.s];
      case '-': return [o.k, at, o.r.flatMap(([w, t, n]) => [nm(w), t, n])];
      default: return [o.k, at, ...ends()];
    }
  }

  // Read a pack and check every part of it before anything is touched.
  function open(pack) {
    const bad = () => fail('broken-pack', 'This pack is damaged or cut short. Nothing was changed. Ask for it again.');
    let p = pack; if (typeof p === 'string') { try { p = JSON.parse(p); } catch (e) { throw bad(); } }
    if (!p || typeof p !== 'object' || !('merge' in p)) throw fail('not-a-pack', 'This is not a pack. merge() takes what the other copy\'s pack() gave you.');
    if (p.merge !== FORMAT) throw fail('newer-pack', 'This pack was made by a different version of merge.js. Update both sides to the same one.');
    const { check, ...body } = p; if (check !== hash(JSON.stringify(body))) throw bad();
    const N = Array.isArray(p.names) ? p.names.length : -1, int = x => Number.isSafeInteger(x) && x >= 0 && x < SHIFT, who = x => int(x) && x < N, end = x => x === -1 || who(x);
    if (N < 0 || !Array.isArray(p.c) || !p.names.every(n => typeof n === 'string' && n.length && n.length < 300) || new Set(p.names).size !== N) throw bad();
    const id = r => Array.isArray(r) && r.length === 2 && who(r[0]) && int(r[1]);
    const place = r => r === 0 || id(r) || (Array.isArray(r) && r.length === 3 && who(r[0]) && int(r[1]) && typeof r[2] === 'string');
    const c = p.c.map(c => {
      if (!Array.isArray(c) || c.length !== 5) throw bad();
      const [w, pr, t0, d, ops] = c;
      if (!who(w) || !int(pr) || !int(t0) || t0 <= pr || !Array.isArray(d) || d.length % 2 || !Array.isArray(ops) || !ops.length) throw bad();
      const dd = []; for (let i = 0; i < d.length; i += 2) { if (!who(d[i]) || !int(d[i + 1])) throw bad(); dd.push([d[i], d[i + 1]]); }
      let t = t0; const out = ops.map(a => {
        if (!Array.isArray(a)) throw bad();
        const [k, at] = a, o = { k, at, t, n: 1 };
        if (k === '=') { if (!place(at) || a.length !== 3 || (a[2] && typeof a[2] === 'object')) throw bad(); o.v = a[2]; }
        else if (k === '#') { if (!id(at) || !Number.isFinite(a[2])) throw bad(); o.v = a[2]; }
        else if (k === 'x') { if (!place(at)) throw bad(); }
        else if (k === '+') { if (!place(at) || !['m', 'l', 't', 'n'].includes(a[2]) || !int(a[3])) throw bad(); o.kind = a[2]; o.e = a[3]; }
        else if (k === 't' || k === 'i' || k === '>') {
          if (!id(at) || !end(a[2]) || !int(a[3]) || !end(a[4]) || !int(a[5])) throw bad(); o.lw = a[2]; o.lt = a[3]; o.rw = a[4]; o.rt = a[5];
          if (k === 't') { if (typeof a[6] !== 'string' || !a[6]) throw bad(); o.s = a[6]; o.n = o.s.length; }
        } else if (k === '-') {
          if (!id(at) || !Array.isArray(a[2]) || !a[2].length || a[2].length % 3) throw bad(); o.r = []; o.n = 0;
          for (let i = 0; i < a[2].length; i += 3) { const [w, t, n] = a[2].slice(i, i + 3); if (!who(w) || !int(t) || !Number.isSafeInteger(n) || !n || (n < 0 && t + n + 1 < 1)) throw bad(); o.r.push([w, t, n]); o.n += Math.abs(n); }
        } else throw bad();
        t += o.n; if (t >= SHIFT) throw bad(); return o;
      });
      return { w, p: pr, t: t0, d: dd, ops: out };
    });
    return { names: p.names, c, sum: p.sum, all: p.all };
  }

  /* ------------------------------------------------------------------ *
   *  Merge.open, and two shortcuts for web pages
   * ------------------------------------------------------------------ */

  function tail() {
    const a = new Uint32Array(2);
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(a); else { a[0] = Math.random() * 2 ** 32; a[1] = Math.random() * 2 ** 32; }
    return a[0].toString(36) + a[1].toString(36);
  }

  /** Open a document. { who, start, from, text, whole, count, id } are all optional. */
  function openDoc(o) {
    o = o || {}; if (typeof o !== 'object') throw fail('bad-options', 'Merge.open() takes an object, like { who: "Ann" }.');
    for (const k of ['text', 'whole', 'count', 'id']) if (o[k] !== undefined && !(Array.isArray(o[k]) && o[k].every(x => typeof x === 'string'))) throw fail('bad-options', k + ' must be a list of field names, like ["notes"].');
    const doc = new Doc(o), who = o.who === undefined ? 'someone' : String(o.who);
    if (o.from) doc.merge(o.from);
    else if (o.start !== undefined) {           // the same start on two devices is the same start, not two
      const s = plain(o.start); doc.me = doc.intern('start~' + hash(JSON.stringify(s)).toString(36)); doc.write(doc.top, s, null); doc.fresh = true;
    }
    doc.name = who.includes('~') ? who : who + '~' + tail(); doc.me = doc.intern(doc.name); return doc;
  }

  /** Keep a document in this browser, and in step with its other tabs. Returns a function that stops it. */
  function keep(doc, name, o) {
    const key = 'merge:' + name, oops = (o && o.onerror) || (e => console.error(e)); let timer = 0;
    const load = () => { try { const s = localStorage.getItem(key); if (s) doc.merge(s); } catch (e) { oops(e); } };
    const save = () => { clearTimeout(timer); timer = 0; load(); try { localStorage.setItem(key, doc.pack()); } catch (e) { oops(fail('no-room', 'The browser has no room to save this document. It is still open, but not stored.')); } };
    load(); const chan = typeof BroadcastChannel === 'function' ? new BroadcastChannel(key) : null; let sent = doc.have;
    const off = doc.on(e => { if (chan && e.mine) { chan.postMessage(doc.pack(sent)); } sent = doc.have; if (!timer) timer = setTimeout(save, 150); });
    if (chan) { chan.onmessage = m => { try { if (m.data && m.data.have) chan.postMessage(doc.pack(m.data.have)); else doc.merge(m.data); } catch (e) { oops(e); } }; chan.postMessage({ have: doc.have }); }
    const bye = () => { if (timer) save(); }; addEventListener('pagehide', bye); save();
    return () => { bye(); off(); if (chan) chan.close(); removeEventListener('pagehide', bye); };
  }

  /** Tie a text box to a place in the document. The cursor stays with its word when others type. */
  function tie(doc, path, box) {
    const p = steps(path), read = () => { let v = doc.value; for (const k of p) v = into(v, k); return v === undefined || v === null ? '' : String(v); };
    let writing = false, shown = null;
    const draw = () => {
      if (writing || box.isComposing_) return; const now = read(); if (now === box.value) { shown = now; return; }
      const h = edits(box.value, now), here = typeof document !== 'undefined' && document.activeElement === box, a = box.selectionStart, b = box.selectionEnd;
      box.value = now; shown = now; if (here && a !== null) box.setSelectionRange(slide(a, h), slide(b, h));
    };
    const put = () => {
      if (box.isComposing_) return; const v = box.value; writing = true;
      try { if (!p.length) doc.change(v); else doc.change(d => { let o = d; for (const k of p.slice(0, -1)) { const x = into(o, k); if (x === undefined && typeof k === 'object') return; o = x === undefined ? (o[k] = {}) : x; } o[p[p.length - 1]] = v; }); } finally { writing = false; }
      draw();
    };
    const c0 = () => { box.isComposing_ = true; }, c1 = () => { box.isComposing_ = false; put(); };
    box.addEventListener('input', put); box.addEventListener('compositionstart', c0); box.addEventListener('compositionend', c1);
    const off = doc.on(draw); draw();
    return () => { off(); box.removeEventListener('input', put); box.removeEventListener('compositionstart', c0); box.removeEventListener('compositionend', c1); };
  }
  function slide(i, h) { let s = 0; for (const e of h) { if (e.at >= i) break; s += e.ins.length - Math.min(e.del, i - e.at); } return Math.max(0, i + s); }

  return { version: VERSION, open: openDoc, keep, tie, edits };
});
