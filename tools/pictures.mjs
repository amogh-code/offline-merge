// Takes the pictures in shots/ from the real pages. node tools/pictures.mjs [address]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright');
const base = process.argv[2] || 'http://localhost:8123/', b = await chromium.launch(), c = await b.newContext({ viewport: { width: 1280, height: 760 } }), p = await c.newPage();
await p.route('**/signature.js', r => r.abort());
const snap = n => p.screenshot({ path: `shots/${n}.jpg`, type: 'jpeg', quality: 82 }), go = async (u, w = 700) => { await p.goto(base + u); await p.waitForTimeout(w); };
await go('index.html'); await snap('start'); await p.evaluate(() => jacket.go(.45)); await p.waitForTimeout(1500); await snap('half'); await p.evaluate(() => jacket.go(1)); await p.waitForTimeout(1600); await snap('zipped');
await go('play.html'); await p.locator('#scenes button').first().click(); await p.waitForTimeout(3600); await snap('apart'); await p.evaluate(() => jacket.go(1)); await p.waitForTimeout(1600); await snap('joined');
await go('test.html'); await p.locator('#all').click(); await p.waitForFunction(() => /held/.test(document.querySelector('#status').textContent), null, { timeout: 60000 }); await p.evaluate(() => document.querySelector('#through').scrollIntoView()); await p.waitForTimeout(900); await snap('through');
await p.setViewportSize({ width: 1200, height: 630 }); await go('index.html'); await p.evaluate(() => jacket.go(.45)); await p.waitForTimeout(1500); await snap('share'); await b.close();
