/*!
 * Liquid Glass Slider v3.0.0
 * MIT License · https://github.com/<your-name>/liquid-glass-slider
 *
 * 位移贴图/三通道色散算法改编自 nikdelvin/liquid-glass (MIT, © 2025 Nikita Stadnik),
 * 完整许可见 dist/LICENSE.txt 与 THIRD_PARTY_NOTICES.md。
 */
/* ---- glass-filter.js ---- */
/*
 * 位移滤镜生成器（本项目的 SVG 折射底层）
 *
 * 说明：
 * - 本项目实现的是 slider/导航组件本身（布局、手势、弹簧、材质编排等）；
 * - 其中的“位移贴图 + 三通道色散”算法改编自开源项目 nikdelvin/liquid-glass（MIT）。
 * - 上游版权与许可全文见 THIRD_PARTY_NOTICES.md；分发时请保留该声明。
 *
 * API：window.LiquidGlassFilter.getDisplacementFilter({ width, height, radius, depth, strength, chromaticAberration })
 */
(() => {
  const getDisplacementMap = ({
    height,
    width,
    radius,
    depth,
  }) =>
    "data:image/svg+xml;utf8," +
    encodeURIComponent(`<svg height="${height}" width="${width}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
    <style>
        .mix { mix-blend-mode: screen; }
    </style>
    <defs>
        <linearGradient
          id="Y"
          x1="0"
          x2="0"
          y1="${Math.ceil((radius / height) * 15)}%"
          y2="${Math.floor(100 - (radius / height) * 15)}%">
            <stop offset="0%" stop-color="#0F0" />
            <stop offset="100%" stop-color="#000" />
        </linearGradient>
        <linearGradient
          id="X"
          x1="${Math.ceil((radius / width) * 15)}%"
          x2="${Math.floor(100 - (radius / width) * 15)}%"
          y1="0"
          y2="0">
            <stop offset="0%" stop-color="#F00" />
            <stop offset="100%" stop-color="#000" />
        </linearGradient>
    </defs>

    <rect x="0" y="0" height="${height}" width="${width}" fill="#808080" />
    <g filter="blur(2px)">
      <rect x="0" y="0" height="${height}" width="${width}" fill="#000080" />
      <rect
          x="0"
          y="0"
          height="${height}"
          width="${width}"
          fill="url(#Y)"
          class="mix"
      />
      <rect
          x="0"
          y="0"
          height="${height}"
          width="${width}"
          fill="url(#X)"
          class="mix"
      />
      <rect
          x="${depth}"
          y="${depth}"
          height="${height - 2 * depth}"
          width="${width - 2 * depth}"
          fill="#808080"
          rx="${radius}"
          ry="${radius}"
          filter="blur(${depth}px)"
      />
    </g>
</svg>`);

  // 位移贴图经过 2px + depth(6~9px) 高斯模糊，本身不含高频细节；
  // 以 0.5× 分辨率光栅化成 PNG 缓存供 feImage 采样，GPU 纹理像素减少 4× 且彻底消除
  // 每帧重复光栅化内嵌模糊 SVG 的开销（视觉与 1× SVG 几乎无差）。
  const RASTER_CACHE = new Map();
  const RASTER_CACHE_LIMIT = 48;
  let scratchA = null;
  let scratchB = null;

  const drawRoundedRect = (ctx, x, y, w, h, r) => {
    ctx.beginPath();
    if (typeof ctx.roundRect === "function") {
      ctx.roundRect(x, y, w, h, r);
    } else {
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    }
  };

  /**
   * 同步把与 getDisplacementMap 等价的位移贴图光栅化成 PNG data URL。
   * 只在挂载或尺寸/参数变更时执行一次，渲染期间零 CPU、零内嵌 SVG 模糊重绘。
   */
  const getRasterDisplacementMap = ({
    height,
    width,
    radius,
    depth,
    scale = 0.5,
  }) => {
    if (typeof document === "undefined") {
      return getDisplacementMap({ height, width, radius, depth });
    }
    const cw = Math.max(4, Math.round(width * scale));
    const ch = Math.max(4, Math.round(height * scale));
    const sx = cw / width;
    const sy = ch / height;
    const s = Math.min(sx, sy);
    const key = `${cw}|${ch}|${(radius * s).toFixed(1)}|${(depth * s).toFixed(1)}`;
    const hit = RASTER_CACHE.get(key);
    if (hit) return hit;

    if (!scratchA) {
      scratchA = document.createElement("canvas");
      scratchB = document.createElement("canvas");
    }
    scratchA.width = scratchB.width = cw;
    scratchA.height = scratchB.height = ch;
    const gctx = scratchA.getContext("2d");
    const octx = scratchB.getContext("2d");
    if (!gctx || !octx || !("filter" in gctx)) {
      return getDisplacementMap({ height, width, radius, depth });
    }

    const y1 = ch * (Math.ceil((radius / height) * 15) / 100);
    const y2 = ch * (Math.floor(100 - (radius / height) * 15) / 100);
    const x1 = cw * (Math.ceil((radius / width) * 15) / 100);
    const x2 = cw * (Math.floor(100 - (radius / width) * 15) / 100);

    // 1. 复现 <g> 内容：底色 #000080 + screen 混合 Y(绿)/X(红) 渐变 + 模糊内圆角矩形
    gctx.globalCompositeOperation = "source-over";
    gctx.filter = "none";
    gctx.fillStyle = "#000080";
    gctx.fillRect(0, 0, cw, ch);

    gctx.globalCompositeOperation = "screen";
    const gradY = gctx.createLinearGradient(0, y1, 0, y2);
    gradY.addColorStop(0, "#00ff00");
    gradY.addColorStop(1, "#000000");
    gctx.fillStyle = gradY;
    gctx.fillRect(0, 0, cw, ch);

    const gradX = gctx.createLinearGradient(x1, 0, x2, 0);
    gradX.addColorStop(0, "#ff0000");
    gradX.addColorStop(1, "#000000");
    gctx.fillStyle = gradX;
    gctx.fillRect(0, 0, cw, ch);

    gctx.globalCompositeOperation = "source-over";
    const sdX = Math.max(0, depth * sx);
    const sdY = Math.max(0, depth * sy);
    const iw = Math.max(0, cw - 2 * sdX);
    const ih = Math.max(0, ch - 2 * sdY);
    if (iw > 0 && ih > 0) {
      const sr = Math.max(0, Math.min(radius * s, iw / 2, ih / 2));
      const blurPx = Math.max(0, depth * s);
      gctx.filter = blurPx > 0.05 ? `blur(${blurPx.toFixed(2)}px)` : "none";
      gctx.fillStyle = "#808080";
      drawRoundedRect(gctx, sdX, sdY, iw, ih, sr);
      gctx.fill();
      gctx.filter = "none";
    }

    // 2. 复现外层 #808080 底 + blur(2px) 合成
    octx.filter = "none";
    octx.fillStyle = "#808080";
    octx.fillRect(0, 0, cw, ch);
    octx.filter = `blur(${(2 * s).toFixed(2)}px)`;
    octx.drawImage(scratchA, 0, 0);
    octx.filter = "none";

    const url = scratchB.toDataURL("image/png");
    if (RASTER_CACHE.size >= RASTER_CACHE_LIMIT) {
      RASTER_CACHE.delete(RASTER_CACHE.keys().next().value);
    }
    RASTER_CACHE.set(key, url);
    return url;
  };

  /**
   * 生成一段内联 SVG 滤镜（data URL + fragment id）。
   * 三通道位移量：R = strength + 2×cab，G = strength + 1×cab，B = strength。
   * 当 chromaticAberration 接近 0 时自动退化为单通道位移，省掉 2× 位移 + 3× 矩阵 + 2× 混合。
   */
  const getDisplacementFilter = ({
    height,
    width,
    radius,
    depth,
    strength = 100,
    chromaticAberration = 0,
    mapHref,
  }) => {
    const href = mapHref || getRasterDisplacementMap({ height, width, radius, depth });
    const singleChannel = Math.abs(chromaticAberration) < 0.05;
    const body = singleChannel
      ? `<feDisplacementMap
                in="SourceGraphic"
                in2="displacementMap"
                scale="${strength}"
                xChannelSelector="R"
                yChannelSelector="G"
            />`
      : `<feDisplacementMap
                transform-origin="center"
                in="SourceGraphic"
                in2="displacementMap"
                scale="${strength + chromaticAberration * 2}"
                xChannelSelector="R"
                yChannelSelector="G"
            />
            <feColorMatrix
            type="matrix"
            values="1 0 0 0 0
                    0 0 0 0 0
                    0 0 0 0 0
                    0 0 0 1 0"
            result="displacedR"
                    />
            <feDisplacementMap
                in="SourceGraphic"
                in2="displacementMap"
                scale="${strength + chromaticAberration}"
                xChannelSelector="R"
                yChannelSelector="G"
            />
            <feColorMatrix
            type="matrix"
            values="0 0 0 0 0
                    0 1 0 0 0
                    0 0 0 0 0
                    0 0 0 1 0"
            result="displacedG"
                    />
            <feDisplacementMap
                    in="SourceGraphic"
                    in2="displacementMap"
                    scale="${strength}"
                    xChannelSelector="R"
                    yChannelSelector="G"
                />
                <feColorMatrix
                type="matrix"
                values="0 0 0 0 0
                        0 0 0 0 0
                        0 0 1 0 0
                        0 0 0 1 0"
                result="displacedB"
                        />
              <feBlend in="displacedR" in2="displacedG" mode="screen"/>
              <feBlend in2="displacedB" mode="screen"/>`;

    return (
      "data:image/svg+xml;utf8," +
      encodeURIComponent(`<svg height="${height}" width="${width}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
    <defs>
        <filter id="displace" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
            <feImage x="0" y="0" width="${width}" height="${height}" preserveAspectRatio="none" href="${href}" result="displacementMap" />
            ${body}
        </filter>
    </defs>
</svg>`) +
      "#displace"
    );
  };

  /**
   * 直接构造 SVG <filter> DOM 节点（免去 encodeURIComponent + DOMParser 开销）。
   * 过滤区域紧贴 0..100%（所有位移向量均向内采样，无需默认 -10%..120% 扩边，减少 31% 像素填充）。
   * 注意：feImage 处于默认 primitiveUnits="userSpaceOnUse"，宽高必须用元素像素尺寸，不能写 100%
   * （宿主 <svg> 尺寸为 0×0，百分比会解析成 0）。
   */
  const createDisplacementFilterNode = (doc, {
    id,
    height,
    width,
    radius,
    depth,
    strength = 100,
    chromaticAberration = 0,
    mapScale = 0.5,
  }) => {
    const ns = "http://www.w3.org/2000/svg";
    const el = (tag, attrs) => {
      const node = doc.createElementNS(ns, tag);
      for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
      return node;
    };
    const href = getRasterDisplacementMap({ height, width, radius, depth, scale: mapScale });
    const filter = el("filter", {
      id,
      x: "0",
      y: "0",
      width: "100%",
      height: "100%",
      "color-interpolation-filters": "sRGB",
    });
    filter.append(el("feImage", {
      x: "0",
      y: "0",
      width,
      height,
      preserveAspectRatio: "none",
      href,
      result: "displacementMap",
    }));

    if (Math.abs(chromaticAberration) < 0.05) {
      filter.append(el("feDisplacementMap", {
        in: "SourceGraphic",
        in2: "displacementMap",
        scale: strength,
        xChannelSelector: "R",
        yChannelSelector: "G",
      }));
      return filter;
    }

    const channels = [
      { scale: strength + chromaticAberration * 2, matrix: "1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0", result: "displacedR" },
      { scale: strength + chromaticAberration, matrix: "0 0 0 0 0 0 1 0 0 0 0 0 0 0 0 0 0 0 1 0", result: "displacedG" },
      { scale: strength, matrix: "0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0 0 1 0", result: "displacedB" },
    ];
    for (const ch of channels) {
      filter.append(el("feDisplacementMap", {
        in: "SourceGraphic",
        in2: "displacementMap",
        scale: ch.scale,
        xChannelSelector: "R",
        yChannelSelector: "G",
      }));
      filter.append(el("feColorMatrix", {
        type: "matrix",
        values: ch.matrix,
        result: ch.result,
      }));
    }
    filter.append(el("feBlend", { in: "displacedR", in2: "displacedG", mode: "screen" }));
    filter.append(el("feBlend", { in2: "displacedB", mode: "screen" }));
    return filter;
  };

  window.LiquidGlassFilter = Object.freeze({
    getDisplacementMap,
    getRasterDisplacementMap,
    getDisplacementFilter,
    createDisplacementFilterNode,
  });
})();


/* ---- glass-material.js ---- */
/*
 * 把 glass-filter.js 生成的 SVG 位移滤镜接入普通 DOM。
 * 位移贴图/三通道色散算法改编自 nikdelvin/liquid-glass（MIT），许可见 THIRD_PARTY_NOTICES.md。
 * 每个实例用独立 id；静止时复用贴图，透镜尺寸变化时按新尺寸重建。
 *
 * 强度约定（参考 iOS 26 观感实测值折算）：
 * - 底座：弱折射，只让边缘轻微弯折背景；
 * - 透镜：静息 8，按下 +10，速度最多 +6；色散随位移同步增大（≈2px 量级）。
 */
(() => {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("width", "0");
  svg.setAttribute("height", "0");
  svg.style.cssText = "position:absolute;pointer-events:none;overflow:hidden";
  const defs = document.createElementNS(ns, "defs");
  svg.append(defs);
  document.body.append(svg);
  let serial = 0;

  const supportsURL = CSS.supports("backdrop-filter", 'url("#test")');
  // WebKit 部分版本接受语法但不渲染 URL 背景滤镜，保留上游 Safari 降级。
  const webkitOnly = /AppleWebKit/.test(navigator.userAgent) &&
    !/Chrome\/|Chromium\/|Edg\//.test(navigator.userAgent);
  const reducedTransparency = matchMedia("(prefers-reduced-transparency: reduce)");

  window.createLiquidGlassMaterial = (slider, thumb) => {
    const id = ++serial;
    const layers = [
      { element: slider, variable: "--glass-refraction", id: `lg-base-${id}`,
        strength: 18, depth: 9, cab: .5, blur: 3,
        node: null, effect: "", key: "" },
      { element: thumb, variable: "--thumb-refraction", id: `lg-thumb-${id}`,
        strength: 34, depth: 8, cab: 1.5, blur: 0,
        node: null, effect: "", key: "" },
    ];
    let enabled = false;
    let filterValue = "";
    let lensSize = null;

    // 透镜/底座的滤镜参数都可以用 CSS 变量覆盖，便于当成库复用时统一调参。
    const readNum = (computed, name, fallback) => {
      const value = parseFloat(computed.getPropertyValue(name));
      return Number.isFinite(value) ? value : fallback;
    };

    const measureLayer = (index) => {
      if (index === 1 && lensSize) return lensSize;
      const layer = layers[index];
      const width = layer.element.offsetWidth;
      const height = layer.element.offsetHeight;
      const radius = Math.min(
        width / 2,
        height / 2,
        parseFloat(getComputedStyle(layer.element).borderTopLeftRadius) || height / 2
      );
      return { width, height, radius };
    };

    const buildLayer = (index, computed) => {
      const layer = layers[index];
      const size = measureLayer(index);
      if (!Number.isFinite(size.width) || !Number.isFinite(size.height) || size.width < 1 || size.height < 1) return;
      // vendor 结构 + 参考图的观感；所有数值都可以被 CSS 变量覆盖。
      const strength = index === 1
        ? readNum(computed, '--glass-lens-strength', 26)
        : readNum(computed, '--glass-base-strength', layer.strength) * (size.height / 144);
      const depth = index === 1
        ? readNum(computed, '--glass-lens-depth', 6)
        : readNum(computed, '--glass-base-depth', layer.depth) * (size.height / 144);
      const cab = index === 1
        ? readNum(computed, '--glass-lens-cab', 2.2)
        : readNum(computed, '--glass-base-cab', layer.cab) * (size.height / 144);
      const blur = index === 1
        ? readNum(computed, '--glass-lens-blur', layer.blur)
        : readNum(computed, '--glass-base-blur', layer.blur);
      const brightness = index === 1
        ? readNum(computed, '--glass-lens-brightness', 1.1)
        : readNum(computed, '--glass-base-brightness', 1.03);
      const saturate = index === 1
        ? readNum(computed, '--glass-lens-saturate', 1.5)
        : readNum(computed, '--glass-base-saturate', 1.3);

      // 底座默认有 3px 高斯模糊且色散不足 0.5px，三通道色散完全被模糊淹没；
      // 当色散量被模糊淹没时自动走单通道位移，省掉 7 个全尺寸 GPU 滤镜 Pass；
      // 用户调高 --glass-base-cab 或降低 --glass-base-blur 时自动恢复三通道。
      const effectiveCab = index === 0 && blur >= 1.5 && cab <= blur * 0.35 ? 0 : cab;

      const key = [
        size.width.toFixed(1), size.height.toFixed(1), size.radius.toFixed(1),
        strength.toFixed(2), depth.toFixed(2), effectiveCab.toFixed(2),
        blur.toFixed(2), brightness.toFixed(2), saturate.toFixed(2),
      ].join("|");
      if (layer.key === key && layer.node && document.getElementById(layer.id)) {
        layer.element.style.setProperty(layer.variable, layer.effect);
        if (index === 1) filterValue = layer.effect;
        return;
      }
      layer.key = key;

      const filter = window.LiquidGlassFilter.createDisplacementFilterNode(document, {
        id: layer.id,
        ...size,
        depth,
        strength,
        chromaticAberration: effectiveCab,
      });
      const previous = document.getElementById(layer.id);
      if (previous) previous.replaceWith(filter);
      else defs.append(filter);
      layer.node = filter;

      // blur <= 0 时省略无意义的 blur(0px) 节点，避免额外滤镜图元。
      const chain = [];
      if (index === 1 && blur > 0.01) chain.push(`blur(${(blur / 2).toFixed(2)}px)`);
      chain.push(`url("#${layer.id}")`);
      if (blur > 0.01) chain.push(`blur(${blur.toFixed(2)}px)`);
      chain.push(`brightness(${brightness})`, `saturate(${saturate})`);
      layer.effect = chain.join(" ");
      layer.element.style.setProperty(layer.variable, layer.effect);
      if (index === 1) filterValue = layer.effect;
    };

    const apply = (onlyIndex = -1) => {
      enabled = supportsURL && !webkitOnly && (!reducedTransparency.matches || slider.hasAttribute("data-glass-allow-transparency"));
      slider.dataset.material = enabled ? "svg-refraction" : "frosted-fallback";
      if (!enabled) {
        layers.forEach((layer) => layer.element.style.removeProperty(layer.variable));
        filterValue = "";
        return;
      }
      const computed = getComputedStyle(slider);
      if (onlyIndex >= 0) {
        buildLayer(onlyIndex, computed);
      } else {
        buildLayer(0, computed);
        buildLayer(1, computed);
      }
    };

    const resize = (lensWidth, lensHeight) => {
      lensSize = Number.isFinite(lensWidth) && Number.isFinite(lensHeight) && lensWidth >= 1 && lensHeight >= 1
        ? { width: lensWidth, height: lensHeight, radius: lensHeight / 2 }
        : null;
      apply();
    };

    // 按需更新透镜贴图尺寸（只重建透镜层，不触碰底座层）。
    const resizeLens = (width, height) => {
      lensSize = { width, height, radius: height / 2 };
      apply(1);
    };

    const update = () => {};

    const destroy = () => {
      reducedTransparency.removeEventListener("change", onTransparencyChange);
      layers.forEach((layer) => {
        layer.node?.remove();
        layer.node = null;
        layer.element.style.removeProperty(layer.variable);
      });
    };

    const onTransparencyChange = () => apply();
    reducedTransparency.addEventListener("change", onTransparencyChange);
    return {
      resize,
      resizeLens,
      update,
      destroy,
      get filter() { return enabled ? filterValue : ""; },
    };
  };
})();


























/* ---- liquid-glass.js ---- */
/*
 * Liquid Glass 滑动导航 · 标准单元
 *
 * 零配置：引入 liquid-glass.css、glass-filter.js、glass-material.js、liquid-glass.js 后，
 * 所有 .glass-slider 会自动挂载。
 *
 * 显式使用：
 *   const instance = window.LiquidGlassSlider.mount(element);
 *   instance.refresh();   // 容器尺寸/主题变化后重新量测
 *   instance.destroy();   // 移除事件与生成的副本
 *
 * 可调（CSS 变量，单位都是倍数）：
 *   --glass-lens-grow: 拖动时透镜最多放大到基础宽度的 1 + grow × 该值 倍（默认约 1.5 个选项宽）；
 *   --glass-lens-rise: 拖动时透镜最多放大到基础高度的 (1 + grow × 该值)。
 *
 * 动效：
 * - 拖动：透镜跟手（弹簧）、随拖动距离放大（最多盖住相邻两个选项），速度驱动横向拉伸；
 * - 松手：保留速度冲过目标槽位再回弹，同时透镜缩回并吸附到最近选项；
 * - 液态 → 毛玻璃：透镜淡出、较暗的毛玻璃胶囊淡入，只换材质不跳位置；
 * - 被透镜盖住的图标显示为选中色，选中项颜色全程不闪。
 */
(() => {
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

  // 最近一次输入方式：只有键盘聚焦才显示焦点环。
  const html = document.documentElement;
  html.dataset.input = 'keyboard';
  addEventListener('keydown', () => { html.dataset.input = 'keyboard'; }, true);
  addEventListener('pointerdown', () => { html.dataset.input = 'pointer'; }, true);

  // 所有动效/交互常量集中在这里，实例可以通过 data-glass-config 覆盖（create() 的 config 选项）。
  const DEFAULT_CONFIG = {
    lensSlots: 1.38,        // 拖动时透镜宽度（几个槽位）
    coverThreshold: .85,    // 距透镜中心多少槽位内算“被覆盖”
    pressThreshold: .2,     // 按下多少后才显示覆盖色
    magnify: .1,            // 图标最大放大比例
    magnifyLift: 2,         // 放大时的上移 px
    magnifyReach: { width: .9, slot: .75 }, // 放大影响半径（基础宽 / 槽位）
    magnifyEnergy: .9,      // 果冻回弹参与放大的权重
    dragThreshold: 4,       // 判定为拖动的位移 px
    verticalLock: 8,        // 垂直滑动多少 px 后取消手势
    lightLerp: .18,         // 鼠标光斑跟随速度
    substeps: 6,            // 弹簧积分子步
    maxFrameDt: .032,       // 单帧最大步长（秒）
    speedRef: 6.5,          // 速度归一化参考（槽位）
    speedClamp: 1.15,       // 归一化速度上限
    signedRef: 5,           // 方向形变参考（槽位）
    jumpRef: 3,             // 点击跳转形变参考（槽位）
    respectReducedMotion: false, // true 时切到减少动态效果会直接跳变
    ignoreReducedTransparency: false, // true 时即使系统要求降低透明度也保留折射
    settled: {
      position: .3, velocity: 1.5, pressV: .05, growV: .05, expandV: .05,
      bounce: .01, bounceV: .1, grow: .003, expand: .003,
      pressHigh: .995, pressLow: .005,
      restPress: .04, restV: 2, restBounce: .02, restX: .5,
    },
    restSlack: .25,         // 回弹时静止胶囊允许越界（槽位）
    overshoot: .08,         // 透镜允许越出横幅（占轨道宽度比例）
    squashLeft: .17,        // 左移时上下拉伸
    squashRight: .15,       // 右移时上下压缩
    lean: 1.2,              // 速度倾斜角度
    surge: .12,             // 前冲位移比例
    settleSquashRight: .07, // 点击右跳时的压缩
    settleSquashLeft: .09,  // 点击左跳时的拉伸
    inertia: { projectX: .16, projectV: .12, kick: .35, bounce: 3, maxKick: 14 },
    drag: { stiffness: 900, damping: 52 },
    settle: { stiffness: 260, damping: 19, zetaMin: .38, zetaSlope: 3.2, zetaMax: .92 },
    pressDown: { stiffness: 760, damping: 46 },
    pressUp: { stiffness: 260, damping: 24 },
    growOut: { stiffness: 300, damping: 24 },
    growBack: { stiffness: 520, damping: 34 },
    expandOut: { stiffness: 320, damping: 28 },
    expandBack: { stiffness: 480, damping: 32 },
    bounce: { stiffness: 200, damping: 11, impulse: 3 },
  };

  const readConfig = (slider) => {
    let custom = {};
    try {
      custom = JSON.parse(slider.dataset.glassConfig || '{}') || {};
    } catch {
      custom = {};
    }
    const config = { ...DEFAULT_CONFIG, ...custom };
    for (const key of [
      'drag', 'settle', 'pressDown', 'pressUp', 'growOut', 'growBack',
      'expandOut', 'expandBack', 'bounce', 'inertia', 'magnifyReach', 'settled',
    ]) {
      config[key] = { ...DEFAULT_CONFIG[key], ...(custom[key] || {}) };
    }
    return config;
  };

  const instances = new Set();

  function mount(slider) {
    if (slider.dataset.liquidGlass === 'mounted') return null;
    slider.dataset.liquidGlass = 'mounted';

    const inputs = [...slider.querySelectorAll(':scope > .glass-slider__input')];
    const items = [...slider.querySelectorAll(':scope > .glass-slider__item')];
    const rest = slider.querySelector('.glass-slider__rest');
    const thumb = slider.querySelector('.glass-slider__thumb');
    const material = window.createLiquidGlassMaterial?.(slider, thumb);
    const slots = inputs.map((input) => Number(input.value));
    const slotCount = Math.max(...slots) + 1;
    let config = readConfig(slider);
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

    // 选中色副本：只复制选项（不复制“+”按钮），按槽位显式落列，裁到透镜轮廓内。
    const tint = document.createElement('div');
    tint.className = 'glass-slider__tint';
    tint.setAttribute('aria-hidden', 'true');
    tint.inert = true;
    const tinted = new Map();
    items.forEach((item, index) => {
      const copy = document.createElement('div');
      copy.className = item.className;
      copy.innerHTML = item.innerHTML;
      copy.style.gridColumn = String(slots[index] + 1);
      tint.append(copy);
      tinted.set(item, copy);
    });
    slider.append(tint);

    const selectedSlot = () => Number(inputs.find((input) => input.checked)?.value ?? 0);

    let step = 1;
    let trackWidth = 1;
    let trackHeight = 1;
    let barHeight = 1;
    let baseWidth = 1;
    let baseHeight = 1;

    let maxGrow = 1.5;
    let maxRise = .6;
    let padTop = 0;
    let padLeft = 0;

    let x = 0;
    let vx = 0;
    let target = 0;
    let press = 0;
    let vPress = 0;
    let grow = 0;
    let vGrow = 0;
    let expand = 0;
    let vExpand = 0;
    let lensProtrude = 28;

    let bounce = 0;
    let vBounce = 0;
    let lightX = 26;

    let gesture = null;
    let settling = false;
    let suppressClick = false;
    let frame = 0;
    let lastTime = 0;
    let lastFilter = '';
    let lensRadius = 1;
    let jumpSpan = 0;
    let jumpDir = 0;
    let lastTarget = 0;

    // 缓存上一帧写入的样式值，且直接写到 thumb/rest/tint 自身（不每帧改写父容器 slider 的 CSS 变量），
    // 避免触发 .glass-slider 整棵子树（含 ::before 底座滤镜与所有图标 SVG）的 Style Recalc。
    const prev = {
      thumbW: '', thumbH: '', thumbTop: '', thumbR: '',
      thumbTf: '', thumbOp: '', restTf: '', restOp: '', tintOp: '',
      clip: '', restHidden: false, gesture: false, interacting: false, state: '',
    };
    const itemPrev = items.map(() => ({ covered: false, scale: '', lift: '' }));

    // 选中胶囊以槽位中心对齐，两端允许负数/越界（参考图会探出底座）。
    const slotPosition = (slot) => (slot + .5) * step - baseWidth / 2;
    const rubberBand = (value) => {
      const span = step * .28;
      if (value < slotPosition(0)) return slotPosition(0) - span * (1 - Math.exp((value - slotPosition(0)) / span));
      if (value > slotPosition(slots[slots.length - 1])) return slotPosition(slots[slots.length - 1]) + span * (1 - Math.exp((slotPosition(slots[slots.length - 1]) - value) / span));
      return value;
    };

    const paint = () => {
      // 尺寸/速度形变始终保留（不因 prefers-reduced-motion 直接跳变），保证连续过渡。
      const reduced = config.respectReducedMotion && reducedMotion.matches;
      const speed = reduced ? 0 : clamp(vx / (step * config.speedRef), -config.speedClamp, config.speedClamp);

      // 点击：四周等比外扩（上下探出横幅 lensProtrude）；拖动：再向两侧扩到两个图标边缘。
      const margin = Math.max(0, (barHeight + lensProtrude * 2 - baseHeight) / 2);
      const clickWidth = baseWidth + margin * 2;
      const clickHeight = baseHeight + margin * 2;
      // 拖拽横向只扩到相邻图标边缘附近（约 1.6 个槽位），不超过两个图标中心距。
      const dragWidth = Math.min(step * config.lensSlots, baseWidth * (1 + maxGrow), trackWidth * 1.02);
      // 按住时四周等比外扩（横向 = 竖向 margin）；拖动再按 dragWidth 插值。
      const pressWidth = baseWidth + (clickWidth - baseWidth) * expand;
      const layoutWidth = pressWidth + (dragWidth - clickWidth) * grow * expand;
      const layoutHeight = baseHeight + (clickHeight - baseHeight) * expand;

      // 方向性形变：拖动时按速度；点击跳转时按跳转距离（右移压缩、左移拉伸），幅度克制。
      const signed = reduced ? 0 : clamp(vx / (step * config.signedRef), -1, 1);
      const rightSpeed = Math.max(0, signed);
      const leftSpeed = Math.max(0, -signed);
      const jumpFactor = clamp(jumpSpan / (step * config.jumpRef), 0, 1);
      const settleSquash = reduced || gesture || !settling ? 0
        : jumpDir > 0 ? -jumpFactor * config.settleSquashRight : jumpDir < 0 ? jumpFactor * config.settleSquashLeft : 0;
      const stretch = 1;
      const squash = reduced ? 1 : 1 + leftSpeed * config.squashLeft - rightSpeed * config.squashRight - bounce * .02 + settleSquash;
      const lean = reduced ? 0 : signed * config.lean;
      const surge = reduced ? 0 : signed * layoutWidth * config.surge * expand;

      const visualWidth = layoutWidth * stretch;
      const visualHeight = layoutHeight * squash;
      // 按下/拖动时才允许玻璃探出底座；静止/回弹落位时严格收在底座内。
      const overshoot = trackWidth * config.overshoot;
      const grown = !reduced && (expand > .02 || grow > .02 || layoutWidth > baseWidth + 1 || layoutHeight > baseHeight + 1);
      const lensCenter = x + baseWidth / 2;
      const desiredVisualLeft = lensCenter - visualWidth / 2 + surge;
      const visualLeft = grown
        ? clamp(desiredVisualLeft, -overshoot, trackWidth - visualWidth + overshoot)
        : clamp(desiredVisualLeft, 0, Math.max(0, trackWidth - visualWidth));
      const layoutLeft = visualLeft + (visualWidth - layoutWidth) / 2;
      const visualTop = (trackHeight - visualHeight) / 2;
      lensRadius = layoutHeight / 2;

      // 宽度通过 layout 变化（texture 不会被拉伸），只在数值变化时写入避免每帧触发布局。
      const wStr = `${layoutWidth.toFixed(2)}px`;
      const hStr = `${layoutHeight.toFixed(2)}px`;
      const topStr = `${(padTop + (trackHeight - layoutHeight) / 2).toFixed(2)}px`;
      const rStr = `${lensRadius.toFixed(2)}px`;
      if (prev.thumbW !== wStr) { prev.thumbW = wStr; thumb.style.width = wStr; }
      if (prev.thumbH !== hStr) { prev.thumbH = hStr; thumb.style.height = hStr; }
      if (prev.thumbTop !== topStr) { prev.thumbTop = topStr; thumb.style.top = topStr; }
      if (prev.thumbR !== rStr) { prev.thumbR = rStr; thumb.style.borderRadius = rStr; }

      const clampedPress = clamp(press, 0, 1);
      const restHidden = clampedPress >= .995;
      if (prev.restHidden !== restHidden) {
        prev.restHidden = restHidden;
        slider.toggleAttribute('data-rest-hidden', restHidden);
      }

      const pressStr = clampedPress.toFixed(4);
      const squashStr = squash.toFixed(4);
      const leanStr = `${lean.toFixed(2)}deg`;
      const thumbTf = `translate3d(${layoutLeft.toFixed(2)}px,0,0) scale(1,${squashStr}) skewX(${leanStr})`;
      if (prev.thumbTf !== thumbTf) { prev.thumbTf = thumbTf; thumb.style.transform = thumbTf; }
      if (prev.thumbOp !== pressStr) { prev.thumbOp = pressStr; thumb.style.opacity = pressStr; }
      if (prev.tintOp !== pressStr) { prev.tintOp = pressStr; tint.style.opacity = pressStr; }

      // 静止胶囊用独立坐标；完全隐藏期间跳过更新。
      if (rest && !restHidden) {
        const restSettled = !gesture && press < config.settled.restPress && Math.abs(vx) < config.settled.restV && Math.abs(bounce) < config.settled.restBounce && Math.abs(x - target) < config.settled.restX;
        const restSlack = restSettled ? 0 : step * config.restSlack;
        const restX = clamp(x, -restSlack, Math.max(0, trackWidth - baseWidth) + restSlack);
        const restTf = `translate3d(${restX.toFixed(2)}px,0,0) scale(1,${squashStr}) skewX(${leanStr})`;
        const restOp = (1 - clampedPress).toFixed(4);
        if (prev.restTf !== restTf) { prev.restTf = restTf; rest.style.transform = restTf; }
        if (prev.restOp !== restOp) { prev.restOp = restOp; rest.style.opacity = restOp; }
      }

      // 位移贴图已在 measure() 按展开态尺寸预光栅化，通过 feImage preserveAspectRatio="none"
      // 在 GPU 侧平滑缩放，拖动/放大期间不再反复 DOMParser 重建滤镜。
      const refraction = material?.filter || `brightness(var(--glass-lens-brightness, 1.1)) saturate(var(--glass-lens-saturate, 1.5))`;
      if (refraction !== lastFilter) {
        thumb.style.setProperty('--thumb-refraction', refraction);
        lastFilter = refraction;
      }
      material?.update(press, speed);

      // 透镜实际外接框（缩放以中心为原点），用于裁剪选中色副本；静止隐藏时跳过写入。
      if (clampedPress > .001) {
        const clip =
          `inset(${visualTop.toFixed(2)}px ${(trackWidth - visualLeft - visualWidth).toFixed(2)}px ${visualTop.toFixed(2)}px ${visualLeft.toFixed(2)}px ` +
          `round ${(lensRadius * squash).toFixed(2)}px / ${(lensRadius * squash).toFixed(2)}px)`;
        if (prev.clip !== clip) {
          prev.clip = clip;
          tint.style.clipPath = clip;
        }
      }

      // 被透镜中心附近盖住的图标放大并切成选中色；即使玻璃铺满横幅，也只亮相邻两个。
      const reach = Math.max(baseWidth * config.magnifyReach.width, step * config.magnifyReach.slot);
      const energy = Math.max(press, Math.min(1, Math.abs(bounce) * config.magnifyEnergy));
      items.forEach((item, index) => {
        const center = (slots[index] + .5) * step;
        const distance = Math.abs(center - lensCenter);
        const proximity = clamp(1 - distance / reach, 0, 1);
        const magnify = reduced ? 0 : proximity * energy;
        // 只在指针按住时预览选中色；点击跳转经过的图标不应亮起。
        const covered = Boolean(gesture) && press > config.pressThreshold && distance <= step * config.coverThreshold;
        const state = itemPrev[index];
        const copy = tinted.get(item);
        if (state.covered !== covered) {
          state.covered = covered;
          item.toggleAttribute('data-covered', covered);
          copy.toggleAttribute('data-covered', covered);
        }
        const scaleStr = (1 + magnify * config.magnify).toFixed(4);
        const liftStr = `${(magnify * -config.magnifyLift).toFixed(2)}px`;
        if (state.scale !== scaleStr) {
          state.scale = scaleStr;
          item.style.setProperty('--item-scale', scaleStr);
          copy.style.setProperty('--item-scale', scaleStr);
        }
        if (state.lift !== liftStr) {
          state.lift = liftStr;
          item.style.setProperty('--item-lift', liftStr);
          copy.style.setProperty('--item-lift', liftStr);
        }
      });

      const hasGesture = Boolean(gesture);
      const interacting = Boolean(gesture || settling || press > .004 || grow > .004 || Math.abs(bounce) > .004);
      const nextState = gesture ? (gesture.dragging ? 'dragging' : 'pressed')
        : interacting ? 'settling' : 'idle';
      if (prev.gesture !== hasGesture) { prev.gesture = hasGesture; slider.toggleAttribute('data-gesture', hasGesture); }
      if (prev.interacting !== interacting) { prev.interacting = interacting; slider.toggleAttribute('data-interacting', interacting); }
      if (prev.state !== nextState) { prev.state = nextState; slider.dataset.state = nextState; }
    };

    const tick = (time) => {
      const dt = Math.min((time - (lastTime || time - 16.67)) / 1000, config.maxFrameDt);
      lastTime = time;
      const pressGoal = gesture ? 1 : 0;
      // 按下就放大到探出横幅的尺寸；拖动时在此基础上随距离小幅增减。
      // 按住即等比放大；拖动时再横向扩到两个图标边缘。
      const expandGoal = gesture ? 1 : 0;
      const growGoal = gesture && gesture.dragging ? 1 : 0;
      if (target !== lastTarget) {
        jumpSpan = Math.abs(target - x);
        jumpDir = Math.sign(target - x);
        lastTarget = target;
      }

      {
        const moving = Boolean(gesture && gesture.dragging);
        const stiffness = moving ? config.drag.stiffness : config.settle.stiffness;
        // 点击跳转距离越远，阻尼越大，避免远距离冲过目标后在边缘被夹住回弹。
        let damping = moving ? config.drag.damping : config.settle.damping;
        if (!moving) {
          const distance = Math.abs(target - x);
          // 近距离保留明显的欠阻尼 overshoot；远距离再逐步加大阻尼，避免冲出横幅太多。
          const zeta = clamp(config.settle.zetaMin + distance / (step * config.settle.zetaSlope), config.settle.zetaMin, config.settle.zetaMax);
          damping = 2 * Math.sqrt(stiffness) * zeta;
        }
        const pressSpring = gesture ? config.pressDown : config.pressUp;
        const growSpring = gesture ? config.growOut : config.growBack;
        const expandSpring = gesture ? config.expandOut : config.expandBack;
        const steps = config.substeps;
        const h = dt / steps;
        if (settling && Math.abs(target - x) < step * .02 && Math.abs(vx) < step * .12) settling = false;
        for (let i = 0; i < steps; i++) {
          vx += ((target - x) * stiffness - vx * damping) * h;
          x += vx * h;
          vPress += ((pressGoal - press) * pressSpring.stiffness - vPress * pressSpring.damping) * h;
          press += vPress * h;
          vGrow += ((growGoal - grow) * growSpring.stiffness - vGrow * growSpring.damping) * h;
          grow += vGrow * h;
          vExpand += ((expandGoal - expand) * expandSpring.stiffness - vExpand * expandSpring.damping) * h;
          expand += vExpand * h;

          vBounce += ((0 - bounce) * config.bounce.stiffness - vBounce * config.bounce.damping) * h;
          bounce += vBounce * h;
        }
      }

      paint();

      const settled = Math.abs(target - x) < config.settled.position && Math.abs(vx) < config.settled.velocity &&
        Math.abs(vPress) < config.settled.pressV && Math.abs(vGrow) < config.settled.growV && Math.abs(vExpand) < config.settled.expandV &&
        Math.abs(bounce) < config.settled.bounce && Math.abs(vBounce) < config.settled.bounceV && grow < config.settled.grow && expand < config.settled.expand &&
        (gesture ? (!gesture.dragging && press > config.settled.pressHigh) : press < config.settled.pressLow);
      if (settled) {
        frame = 0;
        lastTime = 0;
        x = target;
        vx = 0;
        // 减少动态效果时仍要保持按下/拖动的放大尺寸，只有松开后才缩回。
        grow = gesture ? growGoal : 0;
        vGrow = 0;
        expand = gesture ? expandGoal : 0;
        vExpand = 0;
        bounce = 0;
        vBounce = 0;
        if (!gesture) {
          press = pressGoal;
          vPress = 0;
          settling = false;
        }
        paint();
      } else {
        frame = requestAnimationFrame(tick);
      }
    };
    const animate = () => {
      if (!frame) {
        lastTime = 0;
        frame = requestAnimationFrame(tick);
      }
    };

    const syncSelection = () => {
      target = slotPosition(selectedSlot());
      if (gesture) gesture.origin = target;
      if (!gesture) settling = true;
      animate();
    };

    const nearestSlot = (center, direction = 0) => slots.reduce((best, slot) => {
      const distance = Math.abs((slot + .5) * step - center) - Math.abs((best + .5) * step - center);
      if (distance < 0) return slot;
      if (distance === 0 && (slot - best) * direction > 0) return slot;
      return best;
    });

    const commitSelection = (slot) => {
      const input = inputs.find((item) => Number(item.value) === slot);
      if (!input || input.checked) return;
      input.checked = true;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    };

    const endGesture = () => {
      const id = gesture?.id;
      const wasDragging = Boolean(gesture?.dragging);
      const fingerVelocity = gesture?.velocity ?? 0;
      gesture = null;
      slider.removeAttribute('data-dragging');
      if (id !== undefined && slider.hasPointerCapture(id)) slider.releasePointerCapture(id);

      if (wasDragging) {
        // 惯性：按松手瞬间的速度外推落点，再让弹簧带着速度冲过落点回弹。
        const projected = x + vx * config.inertia.projectX + fingerVelocity * config.inertia.projectV;
        const slot = nearestSlot(projected + baseWidth / 2, Math.sign(fingerVelocity));
        commitSelection(slot);
        target = slotPosition(slot);
        vx = clamp(vx + fingerVelocity * config.inertia.kick, -step * config.inertia.maxKick, step * config.inertia.maxKick);
        vBounce += clamp(Math.abs(fingerVelocity) / (step * config.inertia.bounce), 0, 1.8);
        inputs.find((input) => Number(input.value) === slot)?.focus({ preventScroll: true });
      } else {
        target = slotPosition(selectedSlot());
        inputs.find((input) => Number(input.value) === selectedSlot())?.focus({ preventScroll: true });
      }
      settling = true;
      animate();
    };

    const measure = () => {
      if (gesture) endGesture();
      const style = getComputedStyle(slider);
      padLeft = parseFloat(style.paddingLeft);
      padTop = parseFloat(style.paddingTop);
      barHeight = slider.clientHeight;
      trackWidth = slider.clientWidth - padLeft - parseFloat(style.paddingRight);
      trackHeight = barHeight - padTop - parseFloat(style.paddingBottom);

      step = trackWidth / slotCount;
      // 量测前先回到基准尺寸，避免把放大后的内联尺寸当成基准。
      thumb.style.width = '';
      thumb.style.height = '';
      thumb.style.top = '';
      thumb.style.borderRadius = '';
      prev.thumbW = prev.thumbH = prev.thumbTop = prev.thumbR = '';
      prev.thumbTf = prev.thumbOp = prev.restTf = prev.restOp = prev.tintOp = '';
      prev.clip = prev.state = '';
      // 静态基准变量只在 measure() 写入一次（兼容外部读取 --stretch/--squash/--press 的测试脚本）。
      slider.style.setProperty('--stretch', '1');
      slider.style.setProperty('--squash', '1');
      slider.style.setProperty('--press', '0');
      baseWidth = thumb.offsetWidth;
      baseHeight = thumb.offsetHeight;
      lensRadius = baseHeight / 2;
      const readNumber = (name, fallback) => {
        const value = parseFloat(style.getPropertyValue(name));
        return Number.isFinite(value) ? value : fallback;
      };
      maxGrow = readNumber('--glass-lens-grow', 1.5);
      maxRise = readNumber('--glass-lens-rise', .6);
      lensProtrude = readNumber('--glass-lens-protrude', 28);
      x = target = slotPosition(selectedSlot());
      vx = 0;
      press = 0;
      vPress = 0;
      grow = 0;
      vGrow = 0;
      expand = 0;
      vExpand = 0;
      bounce = 0;
      vBounce = 0;
      lastFilter = '';
      // 按展开态尺寸预先生成透镜位移贴图（按住/拖动稳态与贴图 1:1 匹配，过渡帧由 GPU 缩放）。
      const margin = Math.max(0, (barHeight + lensProtrude * 2 - baseHeight) / 2);
      const lensHeight = baseHeight + margin * 2;
      const lensWidth = Math.min(step * config.lensSlots, baseWidth * (1 + maxGrow), trackWidth * 1.02);
      material?.resize(Math.max(baseWidth, lensWidth), Math.max(baseHeight, lensHeight));
      paint();
    };

    slider.setAttribute('data-enhanced', '');
    slider.toggleAttribute('data-glass-allow-transparency', Boolean(config.ignoreReducedTransparency));
    measure();
    const resizeObserver = new ResizeObserver(measure);
    resizeObserver.observe(slider);
    slider.addEventListener('change', syncSelection);
    reducedMotion.addEventListener('change', () => {
      if (reducedMotion.matches && config.respectReducedMotion) {
        x = target = slotPosition(selectedSlot());
        vx = 0;
        press = 0;
        vPress = 0;
        grow = 0;
        vGrow = 0;
        expand = 0;
        vExpand = 0;
        bounce = 0;
        vBounce = 0;
        settling = false;
        paint();
      }
      animate();
    });

    slider.addEventListener('pointerdown', (event) => {
      if (!event.isPrimary || event.button !== 0 || gesture) return;
      const item = event.target.closest('.glass-slider__item');
      if (!item || !items.includes(item)) return;
      const slot = slots[items.indexOf(item)];
      gesture = {
        id: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        lastX: event.clientX,
        lastTime: performance.now(),
        velocity: 0,
        origin: slotPosition(slot),
        grow: 0,
        dragging: false,
      };
      settling = false;
      target = gesture.origin;
      animate();
    });

    slider.addEventListener('pointermove', (event) => {
      if (!gesture || event.pointerId !== gesture.id) return;
      const dx = event.clientX - gesture.startX;
      const dy = event.clientY - gesture.startY;
      if (!gesture.dragging) {
        if (Math.abs(dy) > config.verticalLock && Math.abs(dy) > Math.abs(dx)) { endGesture(); return; }
        if (Math.abs(dx) < config.dragThreshold) return;
        gesture.dragging = true;
        slider.setPointerCapture(event.pointerId);
        slider.setAttribute('data-dragging', '');
      }
      const now = performance.now();
      const elapsed = Math.max(now - gesture.lastTime, 1);
      const instant = (event.clientX - gesture.lastX) / elapsed * 1000;
      gesture.velocity = gesture.velocity * .68 + instant * .32;
      gesture.lastX = event.clientX;
      gesture.lastTime = now;
      // 放大幅度固定为最大，按下即到位。
      target = rubberBand(gesture.origin + dx);
      animate();
    });

    slider.addEventListener('pointerup', (event) => {
      if (!gesture || event.pointerId !== gesture.id) return;
      if (gesture.dragging) {
        suppressClick = true;
        setTimeout(() => { suppressClick = false; }, 0);
      }
      endGesture();
    });

    slider.addEventListener('click', (event) => {
      if (suppressClick) {
        event.preventDefault();
        event.stopPropagation();
      }
    }, true);
    slider.addEventListener('pointercancel', endGesture);
    slider.addEventListener('lostpointercapture', (event) => {
      // 忽略触屏从子元素向 slider 转移隐式捕获时冒泡的事件。
      if (event.target === slider && gesture?.id === event.pointerId) endGesture();
    });
    slider.addEventListener('pointerleave', () => { if (gesture && !gesture.dragging) endGesture(); });
    window.addEventListener('blur', endGesture);

    const mergeConfig = (patch = {}) => {
      const next = { ...config };
      for (const [key, value] of Object.entries(patch)) {
        next[key] = value && typeof value === 'object' && !Array.isArray(value)
          ? { ...(config[key] || {}), ...value }
          : value;
      }
      return next;
    };

    const api = {
      element: slider,
      refresh: measure,
      getConfig: () => JSON.parse(JSON.stringify(config)),
      setConfig(patch) {
        config = mergeConfig(patch);
        slider.dataset.glassConfig = JSON.stringify(config);
        measure();
      },
      destroy() {
        if (frame) cancelAnimationFrame(frame);
        resizeObserver.disconnect();
        window.removeEventListener('blur', endGesture);
        material?.destroy?.();
        tint.remove();
        thumb.style.transform = '';
        thumb.style.opacity = '';
        if (rest) { rest.style.transform = ''; rest.style.opacity = ''; }
        slider.removeAttribute('data-enhanced');
        slider.removeAttribute('data-rest-hidden');
        slider.dataset.liquidGlass = 'removed';
        instances.delete(api);
      },
    };
    instances.add(api);
    return api;
  }

  let createSerial = 0;

  const iconMarkup = (icon) => {
    if (!icon) return null;
    const markup = typeof icon === 'string' && icon.trim().startsWith('<svg')
      ? icon
      : `<svg viewBox="0 0 32 32" aria-hidden="true">${icon || ''}</svg>`;
    const holder = document.createElement('template');
    holder.innerHTML = markup.trim();
    return holder.content.firstElementChild;
  };

  const buildAction = (action) => {
    const button = document.createElement('button');
    button.className = 'glass-slider__action';
    button.type = 'button';
    button.setAttribute('aria-label', action.label || '操作');
    const icon = iconMarkup(action.icon);
    if (icon) button.append(icon);
    if (typeof action.onClick === 'function') button.addEventListener('click', action.onClick);
    return button;
  };

  /**
   * 用配置创建并挂载一个标准单元。
   *
   * create('#nav', {
   *   theme: 'dark',
   *   accent: '#0d995c',
   *   value: 0,
   *   items: [{ label: '首页', icon: '<svg .../>' }, ...],
   *   action: { icon: '<svg .../>', label: '发布', onClick() {} },
   *   onChange(value, item, instance) {},
   * });
   */
  function create(target, options = {}) {
    const host = typeof target === 'string' ? document.querySelector(target) : target;
    if (!host) return null;
    const items = Array.isArray(options.items) ? options.items : [];
    if (!items.length) return null;

    const serial = ++createSerial;
    const name = options.name || `liquid-glass-${serial}`;
    const withAction = Boolean(options.action);
    const actionAt = withAction
      ? clamp(options.actionAt ?? Math.floor(items.length / 2), 0, items.length)
      : -1;
    const slotCount = items.length + (withAction ? 1 : 0);

    const fieldset = document.createElement('fieldset');
    fieldset.className = `glass-slider${options.className ? ` ${options.className}` : ''}`;
    if (options.id) fieldset.id = options.id;
    fieldset.dataset.theme = options.theme || 'light';
    fieldset.style.setProperty('--glass-slots', String(slotCount));
    if (options.accent) fieldset.style.setProperty('--glass-accent', options.accent);
    if (options.protrude != null) fieldset.style.setProperty('--glass-lens-protrude', `${options.protrude}px`);
    if (options.lensGrow != null) fieldset.style.setProperty('--glass-lens-grow', String(options.lensGrow));
    if (options.config) fieldset.dataset.glassConfig = JSON.stringify(options.config);

    const legend = document.createElement('legend');
    legend.className = 'glass-slider__legend';
    legend.textContent = options.legend || '导航';
    const rest = document.createElement('span');
    rest.className = 'glass-slider__rest';
    rest.setAttribute('aria-hidden', 'true');
    const thumb = document.createElement('span');
    thumb.className = 'glass-slider__thumb';
    thumb.setAttribute('aria-hidden', 'true');
    fieldset.append(legend, rest, thumb);

    const inputs = [];
    items.forEach((item, index) => {
      if (withAction && index === actionAt) fieldset.append(buildAction(options.action));
      const slot = index + (withAction && index >= actionAt ? 1 : 0);
      const input = document.createElement('input');
      input.className = 'glass-slider__input';
      input.type = 'radio';
      input.name = name;
      input.id = `${name}-${index}`;
      input.value = String(slot);
      input.checked = index === (options.value ?? 0);
      if (item.disabled) input.disabled = true;

      const label = document.createElement('label');
      label.className = 'glass-slider__item';
      label.htmlFor = input.id;
      const icon = iconMarkup(item.icon);
      if (icon) label.append(icon);
      const caption = document.createElement('span');
      caption.textContent = item.label ?? '';
      label.append(caption);
      fieldset.append(input, label);
      inputs.push(input);
    });
    if (withAction && actionAt === items.length) fieldset.append(buildAction(options.action));

    host.append(fieldset);
    const base = mount(fieldset);
    if (!base) {
      fieldset.remove();
      return null;
    }

    const selectedInput = () => fieldset.querySelector(':scope > .glass-slider__input:checked');
    const api = {
      element: fieldset,
      items,
      version: '3.0.0',
      getValue() {
        return inputs.indexOf(selectedInput());
      },
      setValue(index) {
        const input = inputs[index];
        if (!input || input.checked) return;
        input.checked = true;
        input.dispatchEvent(new Event('change', { bubbles: true }));
      },
      refresh: base.refresh,
      getConfig: base.getConfig,
      setConfig: base.setConfig,
      destroy() {
        base.destroy();
        fieldset.remove();
      },
    };
    if (typeof options.onChange === 'function') {
      fieldset.addEventListener('change', () => {
        const value = api.getValue();
        options.onChange(value, items[value], api);
      });
    }
    return api;
  }

  window.LiquidGlassSlider = {
    version: '3.0.0',
    instances,
    mount,
    create,
    refresh: () => instances.forEach((instance) => instance.refresh()),
  };

  document.querySelectorAll('.glass-slider').forEach(mount);
})();





















































export default window.LiquidGlassSlider;
export const { version, instances, mount, create, refresh } = window.LiquidGlassSlider;
