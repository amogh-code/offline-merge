// Every page at laptop, tablet and phone sizes, by mouse, touch and keyboard.
// node test/pages.mjs [address] [first|second]   needs playwright
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright');
const base = process.argv[2] || 'http://localhost:8123/', half = process.argv[3], b = await chromium.launch(); let bad = 0;
const ok = (c, m) => { if (!c) { bad++; console.log('BAD', m); } };
const open = async (page, w, h, o = {}) => { const touch = w < 1000, c = await b.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch, ...o }), p = await c.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('console', m => m.type() === 'error' && p.errs.push(m.text())); p.on('response', r => r.status() >= 400 && p.errs.push(r.status() + ' ' + r.url())); await p.goto(base + page); await p.waitForTimeout(500); return p; };
const pull = async (p, touch, to) => { // drag the slider like a finger or a mouse
  const g = await p.locator('.grip').boundingBox(), x = g.x + g.width / 2, y = g.y + g.height / 2, [X, Y] = to(x, y);
  if (touch) { const c = await p.context().newCDPSession(p); await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); for (let i = 1; i <= 14; i++) { await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + (X - x) * i / 14, y: y + (Y - y) * i / 14 }] }); await p.waitForTimeout(16); } await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); }
  else { await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(X, Y, { steps: 14 }); await p.mouse.up(); }
  await p.waitForTimeout(1500);
};
const sizes = [[1440, 900], [1280, 680], [820, 1180], [390, 844], [360, 640], [320, 568], [740, 360]];
if (half !== 'second') for (const [w, h] of sizes) for (const page of ['index.html', 'play.html', 'test.html', 'use.html']) {
  const p = await open(page, w, h), at = `${page} ${w}x${h}`;
  const r = await p.evaluate(() => {
    const W = document.documentElement.clientWidth, out = [];
    if (document.documentElement.scrollWidth > screen.width + 1 && innerWidth <= screen.width) out.push('wide ' + document.documentElement.scrollWidth);
    for (const e of document.querySelectorAll('a,button:not(.grip),input,textarea')) { const q = e.getBoundingClientRect(); if (!q.width || getComputedStyle(e).visibility === 'hidden' || e.closest('details:not([open])')) continue; if (matchMedia('(pointer:coarse)').matches && q.height < 43.5 && !e.matches('.tick,p a,.fine a,li a:not(.loops a)')) out.push('small ' + e.outerHTML.slice(0, 70) + ' ' + q.height); if (!e.closest('.scenes') && (q.right > W + 1 || q.left < -1)) out.push('off side ' + e.outerHTML.slice(0, 60)); }
    const h1 = document.querySelector('h1'); for (const s of h1.children.length ? h1.children : [h1]) { const g = document.createRange(); g.selectNodeContents(s); const q = g.getBoundingClientRect(); if (q.right > W + 2 || q.left < -2) out.push(`h1 cut ${q.left | 0} ${q.right | 0}`); }
    return out;
  });
  r.forEach(m => ok(false, at + ' ' + m)); p.errs.forEach(e => ok(false, at + ' ' + e)); await p.context().close();
}
if (half !== 'first') {
  for (const [w, h] of [[1280, 680], [390, 844], [320, 568], [740, 360]]) {
    const t = w < 1000, p = await open('index.html', w, h); await pull(p, t, (x, y) => [x, 30]);
    ok(await p.evaluate(() => jacket.p) > .999, `home ${w} zip shuts by ${t ? 'touch' : 'mouse'}: ${await p.evaluate(() => jacket.p)}`); ok(/lost/.test(await p.locator('h1').getAttribute('aria-label')), `home ${w} says nothing lost`); ok(await p.locator('.row.on').count() === (h < 600 ? 3 : 5), `home ${w} rows joined`);
    const clip = await p.evaluate(() => [...document.querySelectorAll('.one')].filter(o => o.offsetParent).flatMap(o => { const q = o.getBoundingClientRect(); return q.left < 0 || q.right > document.documentElement.clientWidth ? ['off'] : []; }).concat([...document.querySelectorAll('.one')].filter(o => o.offsetParent).flatMap((o, i, a) => i && o.getBoundingClientRect().top < a[i - 1].getBoundingClientRect().bottom - 3 ? ['overlap ' + i] : []))); ok(!clip.length, `home ${w}x${h} labels ${clip}`);
    if (h >= 600) { await p.locator('.one button').first().click(); ok(/you chose/.test(await p.locator('.one').first().textContent()), `home ${w} choice`); }
    if (t) { const y0 = await p.evaluate(() => scrollY), c = await p.context().newCDPSession(p); await c.send('Input.synthesizeScrollGesture', { x: 40, y: h * .6, yDistance: -200 }); ok(await p.evaluate(() => scrollY) > y0 + 50, `home ${w} still scrolls beside the zip`); }
    p.errs.forEach(e => ok(false, e)); await p.context().close();
  }
  const k = await open('index.html', 1280, 800); await k.locator('.grip').focus(); await k.keyboard.press('Enter'); await k.waitForTimeout(1500); ok(await k.evaluate(() => jacket.p) > .999, 'home by keyboard'); await k.context().close();
  for (const [w, h] of [[1280, 680], [390, 844]]) {
    const t = w < 1000, p = await open('play.html', w, h), val = i => p.evaluate(i => JSON.stringify(sides()[i].value), i), tally = () => p.locator('#tally span').textContent();
    await p.locator('.ann textarea').first().fill('Long weekend in Hampi'); await p.locator('.bo textarea').first().fill('Weekend in Hampi with Dad'); await p.locator('.ann .step button').nth(1).click(); await p.locator('.bo .step button').nth(1).click(); await p.locator('.bo .add input').fill('Torch'); await p.locator('.bo .add input').press('Enter');
    ok(await val(0) !== await val(1), 'apart while open'); await p.locator('.grip').scrollIntoViewIfNeeded(); await p.waitForTimeout(200); await pull(p, t, (x, y) => t ? [w - 20, y] : [x, y - 420]);
    const v = JSON.parse(await val(0)); ok(await val(0) === await val(1), 'same after zip'); ok(v.title === 'Long weekend in Hampi with Dad' && v.people === 4 && v.items.length === 3, `play ${w} joined: ${JSON.stringify(v)}`); ok(/4 new words, 0 lost/.test(await tally()) || /0 lost/.test(await tally()), 'tally ' + await tally());
    await p.locator('.ann textarea').last().focus(); await p.keyboard.type('Hello! '); await p.waitForTimeout(100); ok((await p.locator('.bo textarea').last().inputValue()).includes('Hello!'), 'live typing crosses');
    for (let i = 0; i < 6; i++) { await p.locator('#scenes button').nth(i).click(); await p.waitForFunction(() => !document.querySelector('#scenes button').disabled, null, { timeout: 15000 }); await p.waitForTimeout(700); await p.evaluate(() => jacket.go(1)); await p.waitForTimeout(1300); const s = await tally(); ok(await val(0) === await val(1) && !/Lost/.test(s), `scene ${i}: ${s}`); if (process.env.SAY) console.log(w, i, s, i < 5 ? (await val(0)).slice(0, 400) : ''); }
    await p.locator('#again').click(); await p.waitForTimeout(300); ok(/Change both/.test(await tally()), 'start again'); p.errs.forEach(e => ok(false, 'play ' + e)); await p.context().close();
  }
  const x = await open('test.html', 1280, 800); await x.locator('#all').click(); await x.waitForFunction(() => /held/.test(document.querySelector('#status').textContent), null, { timeout: 60000 }); console.log(await x.locator('#status').textContent()); ok(/10 held, 7 got through/.test(await x.locator('#status').textContent()) && !await x.locator('.wrong').count(), 'attacks'); ok(await x.locator('#big > div').count() === 3, 'results shown'); await x.context().close();
  const u = await open('use.html', 1280, 800); ok(/same on both: true/.test(await u.locator('#out').textContent()) && /with Dad/.test(await u.locator('#out').textContent()), 'live example'); await u.locator('#open').click(); ok(/eggs/.test(await u.locator('#said').textContent()), 'hand pack'); await u.locator('#hand').fill((await u.locator('#hand').inputValue()).replace('eggs', 'eggz')); await u.locator('#open').click(); ok(/damaged/.test(await u.locator('#said').textContent()), 'changed pack refused');
  // the pasted example, in two tabs
  const html = (await u.locator('.first pre').textContent()).replace('https://amogh-code.github.io/offline-merge/', base); await u.context().route('**/paste.html', r => r.fulfill({ contentType: 'text/html', body: html }));
  const one = await u.context().newPage(), two = await u.context().newPage(); await one.goto(base + 'paste.html'); await two.goto(base + 'paste.html'); await one.locator('#notes').pressSequentially('hello from one'); await one.waitForTimeout(250); ok(await two.locator('#notes').inputValue() === 'hello from one', 'two tabs: ' + await two.locator('#notes').inputValue());
  await two.locator('#notes').focus(); await two.evaluate(() => { const n = document.querySelector('#notes'); n.setSelectionRange(5, 5); }); await one.locator('#notes').press('Home'); await one.keyboard.type('>> '); await two.waitForTimeout(250); ok(await two.evaluate(() => document.querySelector('#notes').selectionStart) === 8, 'cursor stays with its word'); await one.close(); await two.close(); const three = await u.context().newPage(); await three.goto(base + 'paste.html'); ok(await three.locator('#notes').inputValue() === '>> hello from one', 'comes back after closing'); await u.context().close();
  const f = async (page, w, h, slow, act) => { const p = await open(page, w, h), c = await p.context().newCDPSession(p); await c.send('Emulation.setCPUThrottlingRate', { rate: slow }); const n = await p.evaluate(async () => { let n = 0, on = true; const t = performance.now(), tick = () => { n++; if (on) requestAnimationFrame(tick); }; requestAnimationFrame(tick); for (let i = 0; i < 4; i++) { jacket.go(i % 2 ? 0 : 1); await new Promise(r => setTimeout(r, 600)); } on = false; return Math.round(n / (performance.now() - t) * 1000); }); console.log(page, w, `processor ${slow}x slower`, n, 'frames a second'); await p.context().close(); };
  await f('index.html', 1440, 900, 1); await f('index.html', 390, 844, 4); await f('play.html', 390, 844, 4);
  const q = await open('index.html', 1280, 800, { reducedMotion: 'reduce' }); await q.locator('.grip').focus(); await q.keyboard.press('Enter'); await q.waitForTimeout(200); ok(await q.evaluate(() => jacket.p) === 1, 'reduced motion jumps'); await q.context().close();
}
await b.close(); console.log(bad ? bad + ' BAD' : 'pages all good'); process.exit(bad ? 1 : 0);
