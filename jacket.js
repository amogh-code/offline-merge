// The jacket: two panels of cloth and one zip. Drawn on a canvas; the page's own words ride on top.
export const calm = matchMedia('(prefers-reduced-motion: reduce)');
const INK = '#180F3D';

export class Jacket {
  /* o: { axis: 'y' | 'x' | () => axis, open: widest half gap in px (W, H) => px, from, to: where the slider travels, as (W, H) => px,
          onframe(jacket), onrest(p), label } */
  constructor(box, o) {
    this.box = box; this.o = o; this.p = this.want = o.start || 0; this.v = 0; this.wob = 0; this.wv = 0; this.swing = 0; this.sv = 0;
    this.cv = document.createElement('canvas'); this.cv.setAttribute('aria-hidden', 'true'); box.prepend(this.cv); this.c = this.cv.getContext('2d');
    const g = this.grip = document.createElement('button'); g.className = 'grip'; g.type = 'button'; g.setAttribute('role', 'slider'); g.setAttribute('aria-label', o.label || 'Zip');
    g.setAttribute('aria-valuemin', 0); g.setAttribute('aria-valuemax', 100); box.append(g); this.hands();
    this.ro = new ResizeObserver(() => this.size()); this.ro.observe(box); this.size();
  }
  get side() { return (typeof this.o.axis === 'function' ? this.o.axis() : this.o.axis) === 'x'; }
  size() {
    const r = this.box.getBoundingClientRect(); if (!r.width) return;
    const side = this.side; this.box.classList.toggle('sideways', side);
    const d = Math.min(devicePixelRatio || 1, 2); this.d = d;
    this.W = side ? r.height : r.width; this.H = side ? r.width : r.height;        // the zip always runs along H
    this.cv.width = Math.round(r.width * d); this.cv.height = Math.round(r.height * d);
    this.from = this.o.from(this.W, this.H); this.to = this.o.to(this.W, this.H); this.max = this.o.open(this.W, this.H); this.mid = this.o.mid ? this.o.mid(this.W, this.H) : this.W / 2;
    this.cloth = [this.sew(0), this.sew(1)]; this.draw(); if (this.o.onframe) this.o.onframe(this);
  }
  // One panel, drawn once.
  sew(k) {
    const { W, H, d, mid } = this, w = Math.ceil(Math.max(mid, W - mid)) + 40, cv = document.createElement('canvas'); cv.width = w * d; cv.height = H * d;
    const c = cv.getContext('2d'); c.scale(d, d); if (k === 0) { c.translate(w, 0); c.scale(-1, 1); }   // both drawn outward from the zip
    const [main, deep, line] = k ? ['#08796C', '#055A50', '#6FF0CF'] : ['#5330DC', '#3B1DB0', '#B9A6FF'];
    c.fillStyle = main; c.fillRect(0, 0, w, H);
    c.fillStyle = deep; const y0 = H * .56, y1 = H * .56 - w * .42; c.beginPath(); c.moveTo(0, y0); c.lineTo(w, y1); c.lineTo(w, H); c.lineTo(0, H); c.fill();
    const ty = Math.min(46, H * .07); c.fillStyle = '#FFD233'; c.beginPath(); c.moveTo(0, y0 - ty); c.lineTo(w, y1 - ty); c.lineTo(w, y1); c.lineTo(0, y0); c.globalAlpha = .96; c.fill(); c.globalAlpha = 1;
    c.strokeStyle = '#fff'; c.lineWidth = 1; c.globalAlpha = .07; c.beginPath();       // ripstop
    for (let x = 6.5; x < w; x += 13) { c.moveTo(x, 0); c.lineTo(x, H); } for (let y = 6.5; y < H; y += 13) { c.moveTo(0, y); c.lineTo(w, y); } c.stroke(); c.globalAlpha = 1;
    const st = (a, b, e, f) => { c.strokeStyle = line; c.lineWidth = 2; c.setLineDash([8, 6]); c.beginPath(); c.moveTo(a, b); c.lineTo(e, f); c.stroke(); c.setLineDash([]); };
    st(0, y0 - ty - 7, w, y1 - ty - 7); st(0, y0 + 7, w, y1 + 7);
    const g = c.createLinearGradient(0, 0, w, 0); g.addColorStop(0, 'rgba(24,15,61,.42)'); g.addColorStop(.09, 'rgba(24,15,61,0)'); g.addColorStop(.3, 'rgba(255,255,255,.09)'); g.addColorStop(.55, 'rgba(24,15,61,.06)'); g.addColorStop(1, 'rgba(24,15,61,.28)');
    c.fillStyle = g; c.fillRect(0, 0, w, H);
    return { cv, w };
  }
  at(p) { return this.from + (this.to - this.from) * p; }
  get s() { return this.at(this.p); }
  // Half the gap at y. Shut on the side the slider has passed.
  gap(y) {
    const dir = this.to < this.from ? 1 : -1, u = (this.s - y) * dir; if (u <= 0) return 0;
    const L = Math.max(60, Math.abs(this.from - this.to) * .42); return this.max * (1 - Math.exp(-u / L)) * (1 + this.wob);
  }
  passed(y) { return (this.s - y) * (this.to < this.from ? 1 : -1) <= 0; }

  draw() {
    const { c, W, H, d, mid } = this, side = this.side; if (!W) return;
    c.setTransform(1, 0, 0, 1, 0, 0); if (side) c.setTransform(0, d, d, 0, 0, 0); else c.scale(d, d);
    c.fillStyle = INK; c.fillRect(0, 0, W, H);
    const N = Math.ceil(H / 12), edge = []; for (let i = 0; i <= N; i++) { const y = Math.min(H, i * 12); edge.push([y, this.gap(y)]); }
    for (const k of [0, 1]) {
      const m = k ? 1 : -1, { cv, w } = this.cloth[k]; c.save(); c.beginPath(); c.moveTo(mid + m * (w + 9), 0);
      for (const [y, g] of edge) c.lineTo(mid + m * (g + 9), y); c.lineTo(mid + m * (w + 9), H); c.closePath(); c.clip();
      const pushed = edge[0][1] * .5; c.drawImage(cv, k ? mid + Math.min(pushed, 34) : mid - w - Math.min(pushed, 34), 0, w, H); c.restore();
      c.lineWidth = 12; c.strokeStyle = k ? '#033F38' : '#28127F'; c.lineJoin = 'round'; c.beginPath();   // zip tape
      edge.forEach(([y, g], i) => c[i ? 'lineTo' : 'moveTo'](mid + m * (g + 9), y)); c.stroke();
      c.strokeStyle = k ? '#6FF0CF' : '#B9A6FF'; c.lineWidth = 1.6; c.setLineDash([6, 5]); c.beginPath(); edge.forEach(([y, g], i) => c[i ? 'lineTo' : 'moveTo'](mid + m * (g + 20), y)); c.stroke(); c.setLineDash([]);
    }
    const P = 15; c.lineWidth = 1;                                     // teeth
    for (let i = 0; i * P < H + P; i++) for (const k of [0, 1]) {
      const m = k ? 1 : -1, y = i * P + (k ? P / 2 : 0), g = this.gap(y), g2 = this.gap(y + 4), x = mid + m * g, a = Math.atan2(g2 - g, 4) * -m;
      c.save(); c.translate(x, y); c.rotate(a * .8);
      c.fillStyle = '#C9951A'; c.beginPath(); c.roundRect(k ? -5 : -8, -3.6, 13, 8.4, 2.6); c.fill();
      c.fillStyle = '#FFE27A'; c.beginPath(); c.roundRect(k ? -5 : -8, -3.6, 13, 5, 2.4); c.fill(); c.restore();
    }
    this.slider(c, mid, this.s, side); c.setTransform(1, 0, 0, 1, 0, 0);
    const X = side ? this.s : mid, Y = side ? mid : this.s; this.grip.style.transform = `translate(${X}px,${Y}px)`; this.grip.setAttribute('aria-valuenow', Math.round(this.p * 100));
  }
  slider(c, x, y) {
    const up = this.to < this.from ? 1 : -1; c.save(); c.translate(x, y); c.scale(1, up);
    c.fillStyle = 'rgba(24,15,61,.35)'; c.beginPath(); c.ellipse(3, 14, 32, 30, 0, 0, 7); c.fill();
    c.fillStyle = '#E3A90F'; c.beginPath(); c.moveTo(-32, -22); c.quadraticCurveTo(0, -34, 32, -22); c.quadraticCurveTo(33, 10, 18, 28); c.quadraticCurveTo(0, 35, -18, 28); c.quadraticCurveTo(-33, 10, -32, -22); c.fill();
    c.fillStyle = '#FFD233'; c.beginPath(); c.moveTo(-28, -21); c.quadraticCurveTo(0, -31, 28, -21); c.quadraticCurveTo(28, 6, 15, 22); c.quadraticCurveTo(0, 28, -15, 22); c.quadraticCurveTo(-28, 6, -28, -21); c.fill();
    c.fillStyle = 'rgba(255,255,255,.65)'; c.beginPath(); c.ellipse(-13, -12, 7, 4, -.5, 0, 7); c.fill();
    c.translate(0, 2); c.rotate(this.swing); c.strokeStyle = '#B98309'; c.lineWidth = 5; c.beginPath(); c.ellipse(0, 9, 8, 11, 0, 0, 7); c.stroke();
    c.fillStyle = '#E3A90F'; c.beginPath(); c.roundRect(-14, 18, 28, 58, [8, 8, 14, 14]); c.fill(); c.fillStyle = '#FFE27A'; c.beginPath(); c.roundRect(-14, 18, 28, 53, [8, 8, 14, 14]); c.fill();
    c.fillStyle = INK; c.beginPath(); c.moveTo(0, 32); c.lineTo(7, 42); c.lineTo(-7, 42); c.fill(); c.fillRect(-2.2, 41, 4.4, 14); c.restore();
  }

  hands() {
    const g = this.grip; let hold = null, moved = 0;
    const pos = e => { const r = this.box.getBoundingClientRect(); return this.side ? e.clientX - r.left : e.clientY - r.top; };
    g.addEventListener('touchstart', e => e.preventDefault(), { passive: false });
    g.addEventListener('pointerdown', e => { if (this.locked || e.button) return; g.setPointerCapture(e.pointerId); hold = pos(e) - this.s; moved = 0; g.focus({ preventScroll: true }); if (this.o.ongrab) this.o.ongrab(); });
    g.addEventListener('pointermove', e => { if (hold === null) return; const y = pos(e) - hold; moved += Math.abs(y - this.s); this.want = Math.max(0, Math.min(1, (y - this.from) / (this.to - this.from))); this.held = true; this.wake(); });
    const drop = () => { if (hold === null) return; hold = null; this.held = false; if (moved < 6) this.go(this.p > .5 ? 0 : 1); else if (this.want > .82) this.go(1); else if (this.want < .14 || this.o.snap) this.go(this.o.snap && this.want >= .5 ? 1 : 0); };
    g.addEventListener('pointerup', drop); g.addEventListener('pointercancel', drop);
    g.addEventListener('keydown', e => {
      const more = ['ArrowUp', 'ArrowRight', 'PageUp'], less = ['ArrowDown', 'ArrowLeft', 'PageDown'], k = e.key; if (this.locked) return;
      if (more.includes(k)) this.go(Math.min(1, this.want + (this.o.snap ? 1 : .2))); else if (less.includes(k)) this.go(Math.max(0, this.want - (this.o.snap ? 1 : .2)));
      else if (k === 'Home') this.go(0); else if (k === 'End') this.go(1); else if (k === ' ' || k === 'Enter') this.go(this.want > .5 ? 0 : 1); else return; e.preventDefault();
    });
  }
  go(p) { this.want = p; this.wake(); }
  wake() { if (!this.raf) { this.last = performance.now(); this.raf = requestAnimationFrame(t => this.tick(t)); } }
  tick(t) {
    let dt = Math.min(.05, Math.max(.001, (t - this.last) / 1000)); this.last = t; const still = calm.matches;
    if (still) { this.p = this.want; this.v = this.wob = this.swing = 0; }
    else for (let n = Math.ceil(dt / .008), h = dt / n; n--;) {
      const k = this.held ? 420 : 60, z = this.held ? 34 : 14.5; this.v += ((this.want - this.p) * k - this.v * z) * h; this.p += this.v * h;
      if (this.p < 0) { this.p = 0; this.v *= -.2; } if (this.p > 1) { this.p = 1; this.v *= -.25; }
      this.wv += (-this.wob * 170 - this.wv * 9 - this.v * 5) * h; this.wob += this.wv * h; this.wob = Math.max(-.3, Math.min(.35, this.wob));
      this.sv += (-this.swing * 90 - this.sv * 5 + this.v * 26 * (Math.sin(t / 90) > 0 ? 1 : -1)) * h; this.swing += this.sv * h;
    }
    const rest = !this.held && Math.abs(this.want - this.p) < .0006 && Math.abs(this.v) < .003 && Math.abs(this.wob) < .002 && Math.abs(this.wv) < .02 && Math.abs(this.swing) < .004 && Math.abs(this.sv) < .03;
    if (rest) { this.p = this.want; this.v = this.wob = this.wv = this.swing = this.sv = 0; }
    this.draw(); if (this.o.onframe) this.o.onframe(this);
    if (rest || (still && !this.held)) { this.raf = 0; if (this.o.onrest) this.o.onrest(this.p); } else this.raf = requestAnimationFrame(t => this.tick(t));
  }
}

export const $ = (s, e = document) => e.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)];
export function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
// Words coloured by who wrote them.
export function ink(parts) { return parts.map(({ who, text }) => el('span', who === 'Ann' ? 'a' : who === 'Bo' ? 'b' : '', text)); }
export function copies() {
  for (const b of $$('.copy button')) b.addEventListener('click', async () => {
    const t = $('pre', b.parentNode).textContent; try { await navigator.clipboard.writeText(t); b.textContent = 'Copied'; } catch { const r = document.createRange(); r.selectNodeContents($('pre', b.parentNode)); const s = getSelection(); s.removeAllRanges(); s.addRange(r); b.textContent = 'Press copy now'; }
    setTimeout(() => { b.textContent = 'Copy'; }, 1800);
  });
}
