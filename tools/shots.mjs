// Headless visual check for the liquid glass slider demo.
//   node liquid-glass-slider/tools/shots.mjs before
//   node liquid-glass-slider/tools/shots.mjs after
// Starts a detached headless Edge, attaches with puppeteer-core over CDP,
// captures idle / hover / pressed / dragging / settled states in both themes.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import puppeteer from 'puppeteer-core';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const OUT = path.join(ROOT, 'build', 'glass-shots');
const TAG = process.argv[2] || 'shot';
const URL = process.env.GLASS_URL || 'http://127.0.0.1:8752/';
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9335;
const PROFILE = path.join(ROOT, 'build', 'edge-profile-glass');

fs.mkdirSync(OUT, { recursive: true });

const child = spawn(EDGE, [
  '--headless=new', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader',
  '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', '--disable-extensions',
  '--disable-features=Translate,MediaRouter', '--mute-audio',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`,
  '--window-size=1440,1000', '--force-device-scale-factor=2', 'about:blank',
], { detached: true, stdio: 'ignore' });
child.unref();

let up = false;
for (let i = 0; i < 50; i++) {
  try {
    const r = await fetch(`http://127.0.0.1:${PORT}/json/version`);
    if (r.ok) { up = true; break; }
  } catch { /* not ready */ }
  await sleep(300);
}
if (!up) { console.error('browser did not start'); process.exit(1); }

const info = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json();
const browser = await puppeteer.connect({
  browserWSEndpoint: info.webSocketDebuggerUrl,
  defaultViewport: { width: 1440, height: 1000, deviceScaleFactor: 2 },
});
const page = await browser.newPage();
await page.setCacheEnabled(false);
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push(`[console] ${m.text()}`); });
page.on('pageerror', (e) => problems.push(`[pageerror] ${e.message}`));

await page.goto(URL, { waitUntil: 'networkidle0', timeout: 30000 });
await page.waitForFunction('document.querySelector(".glass-slider")?.hasAttribute("data-enhanced")', { timeout: 15000 });
await sleep(600);

const box = await page.evaluate(() => {
  const el = document.querySelector('.glass-slider');
  const r = el.getBoundingClientRect();
  return { x: r.x, y: r.y, width: r.width, height: r.height };
});
const stage = await page.evaluate(() => {
  const el = document.querySelector('.stage');
  const r = el.getBoundingClientRect();
  return { x: r.x, y: r.y, width: r.width, height: r.height };
});

const clipOf = (b, pad = 26) => ({
  x: Math.max(0, b.x - pad), y: Math.max(0, b.y - pad),
  width: Math.min(1440 - Math.max(0, b.x - pad), b.width + pad * 2),
  height: Math.min(1000 - Math.max(0, b.y - pad), b.height + pad * 2),
});

async function shot(name, clip) {
  const file = path.join(OUT, `${TAG}-${name}.png`);
  await page.screenshot({ path: file, clip });
  console.log('shot', path.relative(ROOT, file));
}

async function theme(mode) {
  await page.evaluate((m) => {
    document.body.dataset.theme = m;
    document.querySelector('.glass-slider').dataset.theme = m;
  }, mode);
  await sleep(350);
}

const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
const firstSlot = { x: box.x + box.width * 0.1, y: box.y + box.height / 2 };
const thirdSlot = { x: box.x + box.width * 0.5, y: box.y + box.height / 2 };

// 1. idle light
await shot('01-idle-light', clipOf(box));
await shot('01-stage-light', stage);

// 2. hover over a tab
await page.mouse.move(firstSlot.x, firstSlot.y);
await sleep(260);
await shot('02-hover', clipOf(box));

// 3. press on the first tab, hold（截图会中断手势，所以按下单独一次）
await page.mouse.down();
await sleep(420);
await shot('03-press', clipOf(box));
await page.mouse.up();
await sleep(500);

// 4. drag toward the plus slot（中间不截图，避免截图打断手势）
await page.mouse.move(firstSlot.x, firstSlot.y);
await page.mouse.down();
await sleep(220);
for (let i = 1; i <= 12; i++) {
  await page.mouse.move(firstSlot.x + (thirdSlot.x - firstSlot.x) * (i / 12), firstSlot.y, { steps: 1 });
  await sleep(30);
}
await sleep(500);
await shot('04-drag', clipOf(box));

// 5. release and settle
await page.mouse.up();
await sleep(1200);
await shot('05-settled', clipOf(box));

// 6. dark theme idle
await theme('dark');
await page.mouse.move(center.x - 40, center.y);
await sleep(300);
await shot('06-dark-idle', clipOf(box));
await shot('06-stage-dark', stage);

// 7. dark pressed + drag
await page.mouse.down();
await sleep(180);
await page.mouse.move(center.x + 200, center.y, { steps: 10 });
await sleep(150);
await shot('07-dark-drag', clipOf(box));
await page.mouse.up();
await sleep(700);

// 8. mobile width (light theme)
await theme('light');
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
await sleep(500);
const mobile = await page.evaluate(() => {
  const r = document.querySelector('.glass-slider').getBoundingClientRect();
  return { x: r.x, y: r.y, width: r.width, height: r.height };
});
await shot('08-mobile', { x: mobile.x - 10, y: mobile.y - 14, width: mobile.width + 20, height: mobile.height + 28 });

const report = await page.evaluate(() => {
  const el = document.querySelector('.glass-slider');
  const cs = getComputedStyle(el);
  return {
    material: el.dataset.material,
    state: el.dataset.state,
    checked: el.querySelector('.glass-slider__input:checked')?.value,
    backdrop: cs.backdropFilter || cs.webkitBackdropFilter,
    thumbBackdrop: getComputedStyle(el.querySelector('.glass-slider__thumb')).backdropFilter,
  };
});
console.log('REPORT', JSON.stringify(report, null, 2));
console.log(problems.length ? `PROBLEMS\n${problems.join('\n')}` : 'no console errors');

await browser.disconnect();
try { process.kill(child.pid); } catch { /* ignore */ }
process.exit(0);

