// State / regression check for the liquid glass slider.
//   node liquid-glass-slider/tools/states.mjs
// Verifies: selection capsule centred on every slot, tint mask matches the lens,
// checked colour never flashes through the unchecked ink colour, no focus ring
// after pointer interaction, and reduced-motion / reduced-transparency fallbacks.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import puppeteer from 'puppeteer-core';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const OUT = path.join(ROOT, 'build', 'glass-states');
const URL = process.env.GLASS_URL || 'http://127.0.0.1:8753/liquid-glass-slider/index.html';
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9341;
fs.mkdirSync(OUT, { recursive: true });

const child = spawn(EDGE, [
  '--headless=new', '--disable-gpu', '--use-gl=swiftshader', '--enable-unsafe-swiftshader',
  '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', '--disable-extensions',
  '--mute-audio', `--remote-debugging-port=${PORT}`, `--user-data-dir=${path.join(ROOT, 'build', 'edge-profile-states')}`,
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

const failures = [];
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' ' + detail : ''}`);
  if (!ok) failures.push(name + (detail ? ' ' + detail : ''));
};

async function load() {
  await page.goto(URL, { waitUntil: 'load', timeout: 30000 });
  await page.waitForFunction('document.querySelector(".glass-slider")?.hasAttribute("data-enhanced")', { timeout: 15000 });
  await sleep(450);
}
async function waitIdle() {
  await page.waitForFunction(() => {
    const s = document.querySelector('.glass-slider');
    if (!s || s.dataset.state !== 'idle') return false;
    const read = (v, f) => { const n = parseFloat(s.style.getPropertyValue(v)); return Number.isFinite(n) ? n : f; };
    return Math.abs(read('--stretch', 1) - 1) < .0002 && Math.abs(read('--press', 0)) < .0002 && Math.abs(read('--squash', 1) - 1) < .0002;
  }, { timeout: 15000 });
  await sleep(120);
}
const box = () => page.evaluate(() => {
  const b = document.querySelector('.glass-slider').getBoundingClientRect();
  return { x: b.x - 20, y: b.y - 20, width: b.width + 40, height: b.height + 40 };
});
const shot = async (name, clip) => page.screenshot({ path: path.join(OUT, `${name}.png`), clip });

/* 1. every slot: capsule centre must equal item centre (no clamping offset). */
await load();
const geometry = await page.evaluate(() => {
  const slider = document.querySelector('.glass-slider');
  const thumb = slider.querySelector('.glass-slider__thumb');
  const t = thumb.getBoundingClientRect();
  return {
    baseWidth: thumb.offsetWidth,
    baseHeight: thumb.offsetHeight,
    thumbCentre: t.x + t.width / 2,
    thumbWidth: t.width,
    slots: [...slider.querySelectorAll('.glass-slider > .glass-slider__item')].map((el) => {
      const b = el.getBoundingClientRect();
      return { centre: b.x + b.width / 2, width: b.width, value: Number(el.previousElementSibling.value) };
    }),
  };
});
for (const [index, slot] of geometry.slots.entries()) {
  const input = await page.evaluate((i) => {
    const slider = document.querySelector('.glass-slider');
    const input = slider.querySelectorAll(':scope > .glass-slider__input')[i];
    input.checked = true;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return Number(input.value);
  }, index);
  await sleep(700);
  await waitIdle();
  const measured = await page.evaluate(() => {
    const slider = document.querySelector('.glass-slider');
    const thumb = slider.querySelector('.glass-slider__thumb');
    const t = thumb.getBoundingClientRect();
    const item = slider.querySelector(`.glass-slider__input[value="${slider.querySelector('.glass-slider__input:checked').value}"]`).nextElementSibling;
    const b = item.getBoundingClientRect();
    const s = slider.getBoundingClientRect();
    return {
      thumbCentre: t.x + t.width / 2,
      itemCentre: b.x + b.width / 2,
      thumbWidth: t.width,
      itemWidth: b.width,
      thumbRight: t.x + t.width,
      sliderRight: s.x + s.width,
      sliderLeft: s.x,
      thumbLeft: t.x,
      thumbTop: t.y,
      thumbBottom: t.y + t.height,
      sliderTop: s.y,
      sliderBottom: s.y + s.height,
    };
  });
  const offset = Math.abs(measured.thumbCentre - measured.itemCentre);
  const ratio = measured.thumbWidth / measured.itemWidth;
  const insideBar = measured.thumbLeft >= measured.sliderLeft - 1 &&
    measured.thumbRight <= measured.sliderRight + 1 &&
    measured.thumbTop >= measured.sliderTop - 1 &&
    measured.thumbBottom <= measured.sliderBottom + 1;
  check(`slot ${input} capsule centred`, offset < 1.5 && Math.abs(ratio - 1) < .04, `offset=${offset.toFixed(2)}px ratio=${ratio.toFixed(3)}`);
  check(`slot ${input} capsule inside bar`, insideBar,
    `left=${(measured.thumbLeft - measured.sliderLeft).toFixed(1)} right=${(measured.sliderRight - measured.thumbRight).toFixed(1)} top=${(measured.thumbTop - measured.sliderTop).toFixed(1)} bottom=${(measured.sliderBottom - measured.thumbBottom).toFixed(1)}`);
  await shot(`slot-${input}`, await box());
}

/* 2. tint mask must coincide with the real lens during a drag over an item. */
await load();
const points = await page.evaluate(() => [...document.querySelectorAll('.glass-slider > .glass-slider__item')].map((el) => {
  const b = el.getBoundingClientRect();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}));
await page.evaluate(() => {
  window.__colors = [];
  window.__stopColors = false;
  const loop = () => {
    const slider = document.querySelector('.glass-slider');
    const checked = slider.querySelector(':scope > .glass-slider__input:checked');
    if (checked) window.__colors.push(getComputedStyle(checked.nextElementSibling).color);
    if (!window.__stopColors) requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
});
await page.mouse.move(points[0].x, points[0].y);
await page.mouse.down();
await sleep(120);
await page.mouse.move(points[0].x + 70, points[0].y, { steps: 6 });
await sleep(160);
const mask = await page.evaluate(() => {
  const slider = document.querySelector('.glass-slider');
  const thumb = slider.querySelector('.glass-slider__thumb');
  const tint = slider.querySelector('.glass-slider__tint');
  const t = thumb.getBoundingClientRect();
  const k = tint.getBoundingClientRect();
  const clip = getComputedStyle(tint).clipPath;
  const nums = [...clip.matchAll(/-?\d+(?:\.\d+)?px/g)].map((m) => parseFloat(m[0]));
  const [top, right, bottom, left] = nums;
  return {
    thumb: { x: t.x, y: t.y, w: t.width, h: t.height },
    tint: { x: k.x, y: k.y, w: k.width, h: k.height },
    clip: { top, right, bottom, left },
    clipRect: {
      x: k.x + left, y: k.y + top,
      w: k.width - left - right, h: k.height - top - bottom,
    },
  };
});
const dx = Math.abs(mask.clipRect.x - mask.thumb.x);
const dy = Math.abs(mask.clipRect.y - mask.thumb.y);
const dw = Math.abs(mask.clipRect.w - mask.thumb.w);
const dh = Math.abs(mask.clipRect.h - mask.thumb.h);
check('tint mask matches lens', dx < 3 && dy < 3 && dw < 3 && dh < 3,
  `d=${[dx, dy, dw, dh].map((v) => v.toFixed(2)).join('/')}`);
await shot('drag-over-item', await box());
const tintText = await page.evaluate(() => {
  const tint = document.querySelector('.glass-slider__tint');
  const covered = tint.querySelector('.glass-slider__item[data-covered]');
  return covered ? getComputedStyle(covered).color : getComputedStyle(tint.querySelector('.glass-slider__item')).color;
});
check('tint copies use accent colour', tintText === 'rgb(13, 153, 92)', tintText);
await page.mouse.move(points[2].x, points[2].y, { steps: 10 });
await sleep(320);
const grown = await page.evaluate(() => {
  const slider = document.querySelector('.glass-slider');
  const thumb = slider.querySelector('.glass-slider__thumb');
  const r = thumb.getBoundingClientRect();
  const s = slider.getBoundingClientRect();
  return {
    width: r.width, height: r.height,
    overTop: s.y - r.y,
    overBottom: (r.y + r.height) - (s.y + s.height),
    items: [...slider.querySelectorAll(':scope > .glass-slider__item')].map((el) => ({
      covered: el.hasAttribute('data-covered'),
      color: getComputedStyle(el).color,
    })),
  };
});
check('lens grows while dragging', grown.width > geometry.baseWidth * 1.3 && grown.width < geometry.baseWidth * 1.95, `width=${grown.width.toFixed(1)} base=${geometry.baseWidth}`);
check('lens protrudes beyond banner while dragging', grown.overTop > 4 && grown.overBottom > 4, `top=${grown.overTop.toFixed(1)} bottom=${grown.overBottom.toFixed(1)}`);
const coveredTint = await page.evaluate(() => {
  const tint = document.querySelector('.glass-slider__tint');
  const copy = tint.querySelector('.glass-slider__item[data-covered]');
  return copy ? getComputedStyle(copy).color : null;
});
check('covered area uses accent tint copy', coveredTint === 'rgb(13, 153, 92)', String(coveredTint));
check('lens covers at most two items', grown.items.filter((item) => item.covered).length <= 2, `covered=${grown.items.filter((item) => item.covered).length}`);
await shot('drag-over-plus', await box());
await page.mouse.up();
await sleep(600);
await waitIdle();
const snapped = await page.evaluate(() => {
  const thumb = document.querySelector('.glass-slider__thumb');
  return { width: thumb.getBoundingClientRect().width, checked: document.querySelector('.glass-slider__input:checked').value };
});
check('lens snaps back to one slot', Math.abs(snapped.width - geometry.baseWidth) < 2, JSON.stringify({ ...snapped, base: geometry.baseWidth }));

const colours = await page.evaluate(() => { window.__stopColors = true; return window.__colors; });
const unique = [...new Set(colours)];
check('checked colour switches ink during gesture and accent normally',
  unique.includes('rgb(23, 26, 24)') && unique.includes('rgb(13, 153, 92)'),
  unique.join(' | '));

/* 3. no focus ring after pointer interaction. */
const focus = await page.evaluate(() => {
  const slider = document.querySelector('.glass-slider');
  const item = slider.querySelector(':scope > .glass-slider__input:checked').nextElementSibling;
  const cs = getComputedStyle(item);
  return { outlineStyle: cs.outlineStyle, outlineWidth: cs.outlineWidth, keyboard: document.documentElement.dataset.input, focusVisible: item.matches(':focus-visible') };
});
check('no pointer focus ring', focus.outlineStyle === 'none' || focus.outlineWidth === '0px', JSON.stringify(focus));
await shot('after-drag-idle', await box());

/* 4. keyboard: arrow keys move selection, focus ring visible. */
await load();
await page.keyboard.press('Tab');
await page.focus('.glass-slider__input[value="0"]');
await page.keyboard.press('ArrowRight');
await sleep(600);
await waitIdle();
const keyboard = await page.evaluate(() => {
  const slider = document.querySelector('.glass-slider');
  const checked = slider.querySelector(':scope > .glass-slider__input:checked');
  const active = document.activeElement;
  const item = checked.nextElementSibling;
  const cs = getComputedStyle(item);
  return {
    checked: checked.value,
    activeIsInput: active === checked,
    outlineVisible: cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0,
    keyboard: document.documentElement.dataset.input,
  };
});
check('keyboard arrows select next tab', keyboard.checked === '1', JSON.stringify(keyboard));
check('keyboard focus ring visible', keyboard.outlineVisible === true, JSON.stringify(keyboard));
await shot('keyboard-focus', await box());

/* 4b. touch drag: implicit pointer capture must still commit the selection. */
await load();
const touchPoints = await page.evaluate(() => [...document.querySelectorAll('.glass-slider > .glass-slider__item')].map((el) => {
  const b = el.getBoundingClientRect();
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}));
const touchCDP = await page.createCDPSession();
await touchCDP.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
await touchCDP.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: touchPoints[0].x, y: touchPoints[0].y }] });
for (let i = 1; i <= 8; i++) {
  await touchCDP.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [{ x: touchPoints[0].x + (touchPoints[1].x - touchPoints[0].x) * i / 8, y: touchPoints[0].y }],
  });
  await sleep(90);
}
await touchCDP.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
await sleep(900);
await waitIdle();
const touch = await page.evaluate(() => ({
  checked: document.querySelector('.glass-slider__input:checked').value,
  state: document.querySelector('.glass-slider').dataset.state,
  pressed: getComputedStyle(document.querySelector('.glass-slider__thumb')).opacity,
}));
check('touch drag selects tab', touch.checked === '1' && touch.state === 'idle' && parseFloat(touch.pressed) < .01, JSON.stringify(touch));
await touchCDP.send('Emulation.setTouchEmulationEnabled', { enabled: false });

/* 5. reduced motion / reduced transparency fallbacks. */
await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
await load();
await page.mouse.move(points[0].x, points[0].y);
await page.mouse.down();
await page.mouse.move(points[0].x + 200, points[0].y, { steps: 4 });
await sleep(200);
const reduced = await page.evaluate(() => {
  const s = document.querySelector('.glass-slider');
  return {
    stretch: s.style.getPropertyValue('--stretch'),
    press: s.style.getPropertyValue('--press'),
    state: s.dataset.state,
    thumbDisplay: getComputedStyle(s.querySelector('.glass-slider__thumb')).display,
  };
});
check('reduced motion skips jelly stretch', reduced.stretch === '1.0000' || reduced.stretch === '1', JSON.stringify(reduced));
await page.mouse.up();
await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'no-preference' }]);
const cdp = await page.createCDPSession();
await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }] });
await load();
const transparency = await page.evaluate(() => {
  const s = document.querySelector('.glass-slider');
  const before = getComputedStyle(s, '::before');
  return { material: s.dataset.material, backdrop: before.backdropFilter, thumb: getComputedStyle(s.querySelector('.glass-slider__thumb')).display };
});
check('reduced transparency falls back', transparency.material === 'frosted-fallback' && transparency.thumb === 'none', JSON.stringify(transparency));
await cdp.send('Emulation.setEmulatedMedia', { features: [] });

/* 5b. public API: destroy + remount a unit. */
const lifecycle = await page.evaluate(() => {
  const el = document.querySelector('.glass-slider');
  const instance = [...window.LiquidGlassSlider.instances][0];
  const before = window.LiquidGlassSlider.instances.size;
  instance.destroy();
  const afterDestroy = window.LiquidGlassSlider.instances.size;
  const remounted = window.LiquidGlassSlider.mount(el);
  return {
    before,
    afterDestroy,
    remounted: Boolean(remounted),
    refreshable: typeof remounted?.refresh === 'function',
    version: window.LiquidGlassSlider.version,
  };
});
check('unit can be destroyed and remounted', lifecycle.before === 1 && lifecycle.afterDestroy === 0 && lifecycle.remounted && lifecycle.refreshable, JSON.stringify(lifecycle));
await sleep(300);
await waitIdle();

/* 6. mobile width screenshot in light theme. */
await load();
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
await sleep(500);
const mb = await page.evaluate(() => {
  const r = document.querySelector('.glass-slider').getBoundingClientRect();
  return { x: r.x - 10, y: r.y - 14, width: r.width + 20, height: r.height + 28 };
});
await shot('mobile-light', mb);

console.log(problems.length ? `PROBLEMS\n${problems.join('\n')}` : 'no console errors');
console.log(failures.length ? `FAILURES (${failures.length})\n${failures.join('\n')}` : 'ALL CHECKS PASSED');
await browser.disconnect();
try { process.kill(child.pid); } catch {}
process.exit(failures.length ? 1 : 0);

















