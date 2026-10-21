/*
 * 把源码打包成可直接复用的库文件：
 *   dist/liquid-glass-slider.js      传统 <script> 引入，挂到 window.LiquidGlassSlider
 *   dist/liquid-glass-slider.esm.js  ESM 引入
 *   dist/liquid-glass-slider.css     组件样式
 *   dist/LICENSE.txt                 本组件 + vendor 的完整许可
 *   dist/NOTICE.md                   第三方声明
 *
 * 用法：node tools/build.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

const VERSION = '3.0.0';
const parts = [
  'glass-filter.js',
  'glass-material.js',
  'liquid-glass.js',
];
const source = parts
  .map((file) => `/* ---- ${file} ---- */\n${read(file)}`)
  .join('\n\n');

const banner = `/*!
 * Liquid Glass Slider v${VERSION}
 * MIT License · https://github.com/<your-name>/liquid-glass-slider
 *
 * 位移贴图/三通道色散算法改编自 nikdelvin/liquid-glass (MIT, © 2025 Nikita Stadnik),
 * 完整许可见 dist/LICENSE.txt 与 THIRD_PARTY_NOTICES.md。
 */`;

const dist = path.join(root, 'dist');
fs.mkdirSync(dist, { recursive: true });

fs.writeFileSync(
  path.join(dist, 'liquid-glass-slider.js'),
  `${banner}\n${source}\n`
);

fs.writeFileSync(
  path.join(dist, 'liquid-glass-slider.esm.js'),
  `${banner}\n${source}\n\nexport default window.LiquidGlassSlider;\nexport const { version, instances, mount, create, refresh } = window.LiquidGlassSlider;\n`
);

fs.copyFileSync(path.join(root, 'liquid-glass.css'), path.join(dist, 'liquid-glass-slider.css'));

const thirdParty = read('THIRD_PARTY_NOTICES.md');
const license = read('LICENSE');
fs.writeFileSync(
  path.join(dist, 'LICENSE.txt'),
  `${license}\n\n${'-'.repeat(72)}\n\n${thirdParty}\n`
);
fs.writeFileSync(
  path.join(dist, 'NOTICE.md'),
  `# 第三方许可\n\n完整许可见 \`LICENSE.txt\` 与仓库根目录 \`THIRD_PARTY_NOTICES.md\`。\n\n${thirdParty}\n`
);

console.log(
  `built v${VERSION}:`,
  ['liquid-glass-slider.js', 'liquid-glass-slider.esm.js', 'liquid-glass-slider.css', 'LICENSE.txt']
    .map((f) => `${f} (${(fs.statSync(path.join(dist, f)).size / 1024).toFixed(1)}KB)`)
    .join(', ')
);

