// Motion trace: verify drag inertia, jelly stretch and the release rebound.
//   node liquid-glass-slider/tools/motion.mjs
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import puppeteer from 'puppeteer-core';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const OUT = path.join(ROOT, 'build', 'glass-motion');
const URL = process.env.GLASS_URL || 'http://127.0.0.1:8753/liquid-glass-slider/index.html';
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9339;
fs.mkdirSync(OUT, { recursive: true });

const child = spawn(EDGE, [
  '--headless=new', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader',
  '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', '--disable-extensions',
  '--mute-audio', `--remote-debugging-port=${PORT}`, `--user-data-dir=${path.join(ROOT, 'build', 'edge-profile-motion')}`,
  '--window-size=1440,1000', '--force-device-scale-factor=2', 'about:blank',
], { detached: true, stdio: 'ignore' });
child.unref();
let up = false;
for (let i = 0; i < 50; i++) {
  try { if ((await fetch(`http://127.0.0.1:${PORT}/json/version`)).ok) { up = true; break; } } catch {}
  await sleep(300);
}
if (!up) { console.error('browser did not start'); process.exit(1); }
const vinfo = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json();
const browser = await puppeteer.connect({ browserWSEndpoint: vinfo.webSocketDebuggerUrl, defaultViewport: { width: 1440, height: 1000, deviceScaleFactor: 2 } });
const page = await browser.newPage();
await page.setCacheEnabled(false);
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text().slice(0, 140)); });
page.on('pageerror', (e) => problems.push('pageerror ' + e.message.slice(0, 140)));

async function load() {
  await page.goto(URL, { waitUntil: 'networkidle0', timeout: 30000 });
  await page.waitForFunction('document.querySelector(".glass-slider")?.hasAttribute("data-enhanced")', { timeout: 15000 });
  await sleep(400);
}

const slots = () => page.evaluate(() => [...document.querySelectorAll('.glass-slider > .glass-slider__item')].map((el) => {
  const b = el.getBoundingClientRect();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}));

async function trace(name, release) {
  await page.evaluate(() => {
    window.__stop = false;
    window.__rec = [];
    const s = document.querySelector('.glass-slider');
    const t0 = performance.now();
    const read = (v, fallback) => {
      const n = parseFloat(s.style.getPropertyValue(v));
      return Number.isFinite(n) ? n : fallback;
    };
    const loop = () => {
      window.__rec.push({
        t: +(performance.now() - t0).toFixed(1),
        x: read('--drag-x', NaN),
        press: read('--press', 0),
        stretch: read('--stretch', 1),
        squash: read('--squash', 1),
        state: s.dataset.state,
      });
      if (!window.__stop) requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  });
  const points = await slots();
  const a = points[0], b = points[3];
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  const steps = release === 'fast' ? 7 : 24;
  const gap = release === 'fast' ? 14 : 26;
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(a.x + (b.x - a.x) * i / steps, a.y, { steps: 1 });
    await sleep(gap);
  }
  if (release === 'slow') await sleep(220);
  await page.mouse.up();
  await sleep(1500);
  await page.evaluate(() => { window.__stop = true; });
  const rec = await page.evaluate(() => window.__rec);
  fs.writeFileSync(path.join(OUT, `${name}.json`), JSON.stringify(rec, null, 1));

  const xs = rec.map((r) => r.x);
  const presses = rec.map((r) => r.press);
  const stretches = rec.map((r) => r.stretch);
  const target = xs[xs.length - 1];
  const moved = xs.slice(xs.findIndex((v) => Math.abs(v - xs[0]) > 1));
  const peak = Math.max(...moved), trough = Math.min(...moved);
  const overshoot = target > xs[0] ? peak - target : target - trough;
  const pressPeak = Math.max(...presses);
  const stretchMax = Math.max(...stretches);
  const stretchMin = Math.min(...stretches);
  const settleFrames = rec.findIndex((r) => r.state === 'idle' && Math.abs(r.x - target) < .5);
  console.log(JSON.stringify({
    name, frames: rec.length, fps: +(1000 / ((rec.at(-1).t - rec[0].t) / (rec.length - 1))).toFixed(1),
    startX: xs[0], targetX: +target.toFixed(1), peakX: +peak.toFixed(1), troughX: +trough.toFixed(1),
    overshootPx: +overshoot.toFixed(1), pressPeak: +pressPeak.toFixed(3),
    stretchRange: [+stretchMin.toFixed(3), +stretchMax.toFixed(3)],
    idleFromMs: settleFrames >= 0 ? rec[settleFrames].t : null,
  }, null, 1));
  return rec;
}

await load();
await trace('fast-release', 'fast');
await load();
await trace('slow-release', 'slow');

// snapshots across the release transition
await load();
const points = await slots();
const a = points[0], b = points[3];
const box = await page.evaluate(() => {
  const r = document.querySelector('.glass-slider').getBoundingClientRect();
  return { x: r.x - 24, y: r.y - 22, width: r.width + 48, height: r.height + 44 };
});
await page.mouse.move(a.x, a.y);
await page.mouse.down();
for (let i = 1; i <= 6; i++) {
  await page.mouse.move(a.x + (b.x - a.x) * i / 6, a.y, { steps: 1 });
  await sleep(12);
}
await page.mouse.up();
for (const ms of [0, 45, 90, 140, 200, 300, 450, 700]) {
  await sleep(ms === 0 ? 0 : 45);
  if (ms) { /* fixed cadence */ }
}
// second pass with explicit waits
await page.mouse.move(a.x, a.y);
await page.mouse.down();
for (let i = 1; i <= 6; i++) {
  await page.mouse.move(a.x + (b.x - a.x) * i / 6, a.y, { steps: 1 });
  await sleep(12);
}
await page.mouse.up();
for (const [i, wait] of [0, 40, 40, 50, 60, 80, 120].entries()) {
  if (wait) await sleep(wait);
  await page.screenshot({ path: path.join(OUT, `release-${i}.png`), clip: box });
}
console.log(problems.length ? `PROBLEMS\n${problems.join('\n')}` : 'no console errors');
await browser.disconnect();
try { process.kill(child.pid); } catch {}
process.exit(0);
