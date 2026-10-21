/*
 * 生成单文件版：把组件 CSS/JS 与示例页的预览样式内联进一个 HTML，
 * 适合直接发给别人 / 离线打开。
 *
 * 用法：node tools/standalone.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

let html = read('index.html');

// 单文件分发时也要带上完整许可（MIT 要求副本中保留版权与许可声明）。
const notices = read('THIRD_PARTY_NOTICES.md');
const licenseComment = `<!--\nLiquid Glass Slider v3.0.0 · MIT License\n\n${notices.replace(/--/g, '- -')}\n-->`;
html = html.replace('<!doctype html>', `<!doctype html>\n${licenseComment}`);

// 单文件版不再指向外部页面/文件
html = html.replace('href="./index.html"', 'href="#"');
html = html.replace(
  /<a href="\.\/dist\/liquid-glass-slider\.css[^"]*" download>[\s\S]*?<\/a>/,
  '<span>基于 SVG 位移滤镜的液态玻璃</span>'
);

const css = [
  ['dist/liquid-glass-slider.css', '组件样式'],
  ['preview.css', '预览页样式'],
]
  .map(([file, label]) => `/* ---- ${label}（${file}） ---- */\n${read(file)}`)
  .join('\n\n');

html = html.replace(/\s*<link rel="stylesheet" href="\.\/[^"]+">/g, '');
html = html.replace('</head>', `  <style>\n${css}\n  </style>\n</head>`);

const js = [
  ['dist/liquid-glass-slider.js', '组件 + 滤镜'],
  ['preview.js', '预览页脚本'],
]
  .map(([file, label]) => `/* ---- ${label}（${file}） ---- */\n${read(file)}`)
  .join('\n\n');

html = html.replace(/\s*<script src="\.\/[^"]+"[^>]*><\/script>/g, '');
html = html.replace('</body>', `  <script>\n${js}\n  </script>\n</body>`);

const out = path.join(root, 'liquid-glass-slider.standalone.html');
fs.writeFileSync(out, html, 'utf8');
console.log('wrote', out, (fs.statSync(out).size / 1024).toFixed(1) + 'KB');

