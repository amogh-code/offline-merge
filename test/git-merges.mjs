// Real merges that people made by hand or by git, redone by merge.js.
// node test/git-merges.mjs <bare repo folder> [most merges to look at]
// Compares with what the maintainers really ended up with, and with git's own merge.
import Merge from '../merge.js';
import { execFileSync, spawnSync } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const [repo, most = 5000] = process.argv.slice(2), dir = mkdtempSync(join(tmpdir(), 'gm-'));
const git = (...a) => execFileSync('git', ['-C', repo, ...a], { maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] }).toString();
const [part, parts] = (process.env.PART || '0/1').split('/').map(Number); let nth = 0;   // run several at once: PART=0/3, 1/3, 2/3
const prose = /\.(md|markdown|asc|adoc|txt|rst)$/i, sum = { repo: repo.split('/').pop(), files: 0, clean: 0, cleanSame: 0, clash: 0, clashSame: 0, agree: 0, ms: 0, odd: [] };
const diffNames = (a, b) => new Map(git('diff-tree', '-r', '--raw', '--no-abbrev', a, b).trim().split('\n').filter(Boolean).map(l => { const [m, name] = l.split('\t'), f = m.split(' '); return [name, { from: f[2], to: f[3], st: f[4] }]; }));
const zero = /^0+$/, seen = new Set();
for (const line of git('log', '--merges', '--format=%H %P', '-n', String(most)).trim().split('\n')) {
  const [m, a, b, extra] = line.split(' '); if (extra || !b || nth++ % parts !== part) continue;
  let base; try { base = git('merge-base', a, b).trim(); } catch { continue; } if (base === a || base === b) continue;
  const A = diffNames(base, a), B = diffNames(base, b); let M = null;
  for (const [f, x] of A) {
    const y = B.get(f); if (!y || !prose.test(f) || x.to === y.to || [x.from, x.to, y.to].some(h => zero.test(h))) continue;
    const id = x.from + x.to + y.to; if (seen.has(id)) continue; seen.add(id);
    M = M || diffNames(base, m); const h = M.get(f); if (!h || zero.test(h.to)) continue;
    const [o, p, q, human] = [x.from, x.to, y.to, h.to].map(h => git('cat-file', 'blob', h));
    if ([o, p, q].some(s => s.includes('\0') || s.length > 400000)) continue;
    [o, p, q].forEach((s, i) => writeFileSync(join(dir, 'obq'[i]), s));
    const g = spawnSync('git', ['merge-file', '-p', join(dir, 'b'), join(dir, 'o'), join(dir, 'q')], { maxBuffer: 1 << 28 }), t = performance.now();
    const one = Merge.open({ who: 'one~1', start: o }), two = Merge.open({ who: 'two~2', start: o }); one.change(p); two.change(q); one.merge(two.pack()); two.merge(one.pack());
    sum.ms += performance.now() - t; sum.files++; if (one.value !== two.value) throw new Error('copies differ: ' + m + ' ' + f);
    const same = one.value === human;
    if (g.status === 0) { sum.clean++; if (same) sum.cleanSame++; if (one.value === g.stdout.toString()) sum.agree++; else sum.odd.push([m, f]); }
    else { sum.clash++; if (same) sum.clashSame++; }
  }
}
sum.ms = Math.round(sum.ms); const odd = sum.odd; sum.odd = odd.length; console.log(JSON.stringify(sum)); if (process.env.ODD) console.log(odd.slice(0, 6).map(x => x.join(' ')).join('\n'));
