# Liquid Glass Slider

iOS 26 风格「液态玻璃」滑动导航，做成可直接引用的标准单元。

- 纯原生 JS / CSS，无框架、无运行时依赖；
- 真实 SVG `feDisplacementMap` 折射（部分滤镜算法改编自 `nikdelvin/liquid-glass`，MIT），不是简单 `blur`；
- 按住四周等比放大、拖动横向展开、松手带 overshoot 回弹并吸附；
- 覆盖比例染色：透镜盖住图标多少，就显示多少选中色；
- 支持浅色 / 深色、键盘、触摸、`prefers-reduced-transparency` 降级；
- 提供 `create()` API 与声明式自动挂载两种用法。

---

## 1. 快速开始

### 方式 A：`<script>` 引入（零构建）

```html
<link rel="stylesheet" href="./dist/liquid-glass-slider.css">
<script src="./dist/liquid-glass-slider.js"></script>
```

页面里放一个容器，然后：

```js
const nav = LiquidGlassSlider.create('#nav', {
  theme: 'dark',
  value: 0,
  items: [
    { label: '首页', icon: '<path d="M3 12a3 3 0 0 1 1.4-2.55l10-6.3a3 3 0 0 1 3.2 0l10 6.3A3 3 0 0 1 29 12v16a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>' },
    { label: '数码', icon: '<rect x="4" y="2" width="24" height="28" rx="3"/>' },
    { label: '发现', icon: '<circle cx="16" cy="16" r="15"/>' },
    { label: '我的', icon: '<circle cx="16" cy="9" r="7.5"/>' },
  ],
  action: { label: '发布', icon: '<path d="M12 4v16M4 12h16"/>', onClick() {} },
  actionAt: 2,
  onChange(value, item) { console.log(value, item.label); },
});
```

`icon` 可以是完整的 `<svg>…</svg>` 字符串，也可以只是 SVG 内部内容（会自动补 `viewBox="0 0 32 32"`）。

### 方式 B：ESM

```js
import LiquidGlassSlider, { create } from './dist/liquid-glass-slider.esm.js';
import './dist/liquid-glass-slider.css';

const nav = create('#nav', { items: [...] });
```

### 方式 C：声明式（自动挂载）

直接写结构，引入脚本后所有 `.glass-slider` 会自动挂载：

```html
<fieldset class="glass-slider" data-theme="light">
  <legend class="glass-slider__legend">底部导航</legend>
  <span class="glass-slider__rest" aria-hidden="true"></span>
  <span class="glass-slider__thumb" aria-hidden="true"></span>

  <input class="glass-slider__input" type="radio" name="nav" id="nav-home" value="0" checked>
  <label class="glass-slider__item" for="nav-home">
    <svg viewBox="0 0 32 32" aria-hidden="true">…</svg><span>首页</span>
  </label>
  <!-- 其余项 / 中间的 .glass-slider__action 按 DOM 顺序排列 -->
</fieldset>
```

槽位数量由 `--glass-slots` 决定（默认 5），用 `create()` 时会自动计算。

---

## 2. API

### `create(target, options)`

`target` 可以是选择器或 DOM 元素；返回实例（失败返回 `null`）。

| 选项 | 默认 | 说明 |
| --- | --- | --- |
| `items` | 必填 | `[{ label, icon, disabled? }]` |
| `action` | — | `{ label, icon, onClick }`，渲染成中间的圆形按钮 |
| `actionAt` | `Math.floor(items.length / 2)` | 按钮插入的槽位下标（0…items.length） |
| `value` | `0` | 初始选中项下标 |
| `theme` | `'light'` | `'light'` / `'dark'` |
| `accent` | CSS 默认 | 选中色，如 `'#0d995c'` |
| `legend` | `'导航'` | fieldset 的 legend 文案 |
| `name` | 自动 | radio group 名称 |
| `className` / `id` | — | 附加到 fieldset |
| `protrude` | `28` | 透镜上下探出横幅的像素数 |
| `lensGrow` | `1.5` | 拖动时横向宽度上限（叠加 `--glass-lens-grow`） |
| `onChange` | — | `(value, item, instance) => void` |

### 实例

| 成员 | 说明 |
| --- | --- |
| `element` | 生成的 `fieldset.glass-slider` |
| `getValue()` / `setValue(index)` | 读取 / 设置选中项（会触发 `change` 与 `onChange`） |
| `refresh()` | 容器尺寸、字体、主题变化后重新量测 |
| `destroy()` | 解绑事件、移除生成的副本与 DOM |
| `items` | 创建时传入的配置 |
| `version` | `'3.0.0'` |

### 动效 / 交互配置（`config`）

`create()` 支持 `config`，声明式用法则在元素上写 `data-glass-config='{"lensSlots":1.2}'`。
实例还提供 `getConfig()` / `setConfig(patch)`（`setConfig` 会立即重新量测）。

| 配置 | 默认 | 说明 |
| --- | --- | --- |
| `lensSlots` | `1.38` | 拖动时透镜宽度（槽位数） |
| `coverThreshold` | `.85` | 距离透镜中心多少槽位内算被覆盖 |
| `pressThreshold` | `.2` | 按下多少后显示覆盖色 |
| `magnify` / `magnifyLift` | `.1` / `2` | 图标放大比例 / 上移像素 |
| `dragThreshold` | `4` | 判定为拖动的最小位移 px |
| `restSlack` | `.25` | 回弹时静止胶囊允许越界（槽位） |
| `overshoot` | `.08` | 透镜允许越出横幅的比例 |
| `squashLeft` / `squashRight` | `.17` / `.15` | 左移拉伸 / 右移压缩幅度 |
| `lean` / `surge` | `1.2` / `.12` | 速度倾斜角 / 前冲位移比例 |
| `settleSquashLeft` / `settleSquashRight` | `.09` / `.07` | 点击左跳 / 右跳的形变 |
| `drag` | `{stiffness:900,damping:52}` | 拖动跟手弹簧 |
| `settle` | `{stiffness:260,damping:19,zetaMin:.38,zetaSlope:3.2,zetaMax:.92}` | 松手/跳转弹簧（含按距离的阻尼曲线） |
| `pressDown` / `pressUp` | `{760,46}` / `{260,24}` | 按下的淡入/淡出弹簧 |
| `growOut` / `growBack` | `{300,24}` / `{520,34}` | 横向展开 / 收回 |
| `expandOut` / `expandBack` | `{320,28}` / `{480,32}` | 四周等比放大 / 收回 |
| `bounce` | `{stiffness:200,damping:11}` | 果冻回弹 |
| `inertia` | `{projectX:.16,projectV:.12,kick:.35,bounce:3,maxKick:14}` | 松手惯性外推与速度上限 |
| `magnifyReach` | `{width:.9,slot:.75}` | 图标放大的影响半径 |
| `magnifyEnergy` | `.9` | 果冻回弹参与放大的权重 |
| `verticalLock` | `8` | 垂直滑动多少 px 后取消手势 |
| `lightLerp` | `.18` | 鼠标光斑跟随速度 |
| `substeps` | `6` | 弹簧积分子步（越高越稳、越费） |
| `maxFrameDt` | `.032` | 单帧最大步长（秒） |
| `speedRef` / `speedClamp` | `6.5` / `1.15` | 速度归一化参考与上限 |
| `signedRef` / `jumpRef` | `5` / `3` | 方向形变 / 跳转形变参考 |
| `settled` | `{position:.3,velocity:1.5,…}` | 动画结束判定阈值（可逐项覆盖） |
| `respectReducedMotion` | `false` | `true` 时系统“减少动态效果”会直接跳变 |
| `ignoreReducedTransparency` | `false` | `true` 时无视“降低透明度”，保留折射 |

示例：

```js
LiquidGlassSlider.create('#nav', {
  items: [...],
  config: { lensSlots: 1.2, settle: { stiffness: 300 }, coverThreshold: .7 },
});

// 运行中调整
nav.setConfig({ lensSlots: 1.5 });
```

### 全局

`LiquidGlassSlider.mount(el)`（挂载已有结构）、`LiquidGlassSlider.refresh()`、`LiquidGlassSlider.instances`、`LiquidGlassSlider.version`。

---

## 3. 可调参数（CSS 变量）

在 `.glass-slider` 或任意祖先上覆盖：

| 变量 | 默认 | 作用 |
| --- | --- | --- |
| `--glass-accent` | `#0d995c` | 选中色 |
| `--glass-ink` | 深色字 | 未选中图标文字色 |
| `--glass-height` | 自适应 | 横幅高度 |
| `--glass-padding` | `7px` | 横幅内边距 |
| `--glass-lens-protrude` | `28px` | 点击/拖动时上下探出高度 |
| `--glass-lens-grow` | `1.5` | 拖动宽度上限（与 `config.lensSlots` 取较小值） |
| `--glass-lens-strength` | `26` | 透镜位移强度（越大弯折越强） |
| `--glass-lens-depth` | `6` | 透镜倒角深度（越大过渡带越宽） |
| `--glass-lens-cab` | `2.2` | 透镜色散量（彩虹厚度） |
| `--glass-lens-blur` | `0` | 透镜整体模糊（一般保持 0，模糊只来自边缘） |
| `--glass-lens-brightness` / `--glass-lens-saturate` | `1.1` / `1.5` | 透镜亮度 / 饱和度 |
| `--glass-base-strength` / `--glass-base-depth` / `--glass-base-cab` | `18` / `9` / `.5` | 横幅底座折射（默认随高度缩放） |
| `--glass-base-blur` / `--glass-base-brightness` / `--glass-base-saturate` | `3` / `1.03` / `1.3` | 底座模糊与色彩 |
| `--glass-thumb-width` / `--glass-thumb-radius` | — | 静止胶囊宽/圆角 |
| `--glass-slots` / `--glass-grid` | `5` / 等宽 | 槽位数与 grid 模板 |
| `--glass-max-width` | `900px` | 横幅最大宽度 |
| `--glass-border-width` / `--glass-edge` | `1px` / 白 | 底座边线 |
| `--glass-sheen` / `--glass-shadow` | 内置 | 底座高光与阴影 |
| `--glass-thumb-bg` / `--glass-thumb-glow` / `--glass-thumb-shadow` | 内置 | 透镜表面、内发光、投影 |
| `--glass-rest-tint` / `--glass-rest-edge` / `--glass-rest-blur` / `--glass-rest-shadow` | 内置 | 静止胶囊材质 |
| `--glass-tint-copy-scale` | `1.04` | 选中色副本放大（盖住下层字形） |
| `--glass-font` / `--glass-label-size` / `--glass-label-weight` / `--glass-label-line-height` | 内置 | 字体与文字排版 |
| `--glass-icon-size` / `--glass-icon-transition` | 内置 | 图标尺寸与过渡 |
| `--glass-item-gap` / `--glass-item-transition` / `--glass-item-transition-fast` | 内置 | 图标与文字间距、颜色过渡 |
| `--glass-focus-width` / `--glass-focus-offset` | `3px` / `-4px` | 键盘焦点环 |
| `--glass-icon-active-scale` | `.9` | 按下图标缩放 |
| `--glass-action-*` | 内置 | 中间按钮尺寸/圆角/配色/图标/描边/缩放/过渡 |
| `--glass-hover-lift` / `--glass-hover-brightness` | `-2px` / `1.07` | 悬停效果 |
| `--glass-spring` | 内置 | CSS 过渡缓动曲线 |

深色示例：

```css
.my-dark-nav {
  --glass-accent: #3ddc97;
  --glass-lens-strength: 30;
  --glass-lens-cab: 2.6;
}
```

---

## 4. 可调 / 固定的部分

**现在几乎全部可调：**

- 内容结构：图标数、中央按钮及位置、初始选中、主题、强调色、legend、名称；
- 布局排版：槽位数与 grid 模板、最大宽度、高度、内边距、圆角、图标尺寸、字号/字重/行高、间距、字体、边框、阴影、层级相关颜色；
- 材质：透镜与底座的全部滤镜参数（strength/depth/cab/blur/brightness/saturate）、表面与静止胶囊的底色/内发光/投影；
- 动效：所有弹簧、阻尼曲线、阈值、形变系数、惯性、子步数、帧步长、速度归一化、动画结束判定（`config`）；
- 无障碍策略：`respectReducedMotion`、`ignoreReducedTransparency` 可切换；
- 运行时：`setValue` / `setConfig` / `refresh` / `destroy` / `onChange`。

**真正固定、只应该固定的部分：**

- 滤镜的三通道算法结构（`s+2cab / s+cab / s`，改编自上游）与 SVG 节点组织——这是折射效果的实现本体；
- 原生 `radio` 的键盘 / 读屏语义（方向键切换、Tab 聚焦）；
- 指针事件的安全判定（主指针、左键、垂直滑动取消手势）；
- 无 JS 时的 `:has()` 兜底规则（仅覆盖演示页的 0/1/3/4 槽位）；
- 组件需要 JS 才能精确测量槽位与驱动弹簧。

除了上面这些，参数都在 `config` / CSS 变量里暴露；如果还有想调的，对照 `DEFAULT_CONFIG` 和 `liquid-glass.css` 里的变量加一个即可。

---

## 5. 浏览器支持

- 支持 `backdrop-filter: url(#svg-filter)` 的 Chromium / Edge（Safari 走磨砂降级）；
- 不支持时自动切到 `data-material="frosted-fallback"`（普通 `blur` 毛玻璃）；
- 减少动态效果默认不跳变（动画/尺寸仍保留），可用 `config.respectReducedMotion: true` 恢复系统跳变行为；
- 降低透明度默认回落到磨砂，可用 `config.ignoreReducedTransparency: true` 保留折射。

---

## 6. 目录结构

```
liquid-glass-slider/
├─ dist/                       # 可发布产物
│  ├─ liquid-glass-slider.js       # IIFE，全局 LiquidGlassSlider
│  ├─ liquid-glass-slider.esm.js   # ESM
│  ├─ liquid-glass-slider.css      # 组件样式
│  └─ NOTICE.md                    # 第三方许可
├─ examples/library.html       # create() API 最小示例
├─ examples/showcase.html      # 组件库展示（多实例 + 运行时调参）
├─ examples/playground.html    # 参数实验台（滑块/数字框实时调参）
├─ index.html                  # 完整预览页（引用 dist）
├─ liquid-glass.css            # 组件样式源码
├─ liquid-glass.js             # 组件源码（含 create API）
├─ glass-filter.js             # 位移滤镜生成（部分算法改编自 nikdelvin/liquid-glass，MIT）
├─ glass-material.js           # 滤镜接入与尺寸/降级管理
├─ tools/build.mjs             # 构建 dist
├─ tools/standalone.mjs        # 生成单文件版
├─ tools/states.mjs            # 回归测试
└─ liquid-glass-slider.standalone.html  # 单文件版（内联全部资源）
```

修改源码后重新构建：

```bash
node tools/build.mjs       # 更新 dist
node tools/standalone.mjs  # 更新单文件版
node tools/states.mjs      # 跑回归（需要先启动静态服务器）
```

---

## 7. 许可 / 开源

- 本项目代码以 **MIT** 发布，见根目录 [`LICENSE`](./LICENSE)；
- **部分位移贴图与三通道色散算法改编自** [nikdelvin/liquid-glass](https://github.com/nikdelvin/liquid-glass)（MIT，© 2025 Nikita Stadnik），
  完整声明与许可全文见 [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md)；仓库中不包含上游的组件目录，适配后的实现位于 `glass-filter.js`；
- `dist/LICENSE.txt` 同时包含两份许可，`liquid-glass-slider.standalone.html` 顶部也内嵌了完整声明，
  所以直接分发 `dist/` 或单文件版都满足 MIT 的署名要求；
- “Liquid Glass”“iOS” 仅用于描述视觉风格，本项目与 Apple 无关联，也不包含 Apple 的商标、图标或字体素材。

**发布到 GitHub 前：**

1. `git init && git add . && git commit -m "init"`（`.gitignore` 已排除 `node_modules`、`backups`、临时截图）；
2. 把 `package.json` 里的 `repository.url` 改成你自己的仓库地址；
3. 需要跑回归的话：`npm install`（只有 `puppeteer-core` 一个 devDependency），
   本机已有 Chromium/Edge 即可，`node tools/states.mjs`；
4. 可选：`npm publish`（`files` 只包含 `dist` 与说明文档）。






